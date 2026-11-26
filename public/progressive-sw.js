/* eslint-disable no-restricted-globals */
/**
 * Telegram Web K–style media streaming (service worker + HTTP Range).
 * File bytes are fetched from the page via TDLib (downloadFile + readFilePart).
 * STREAM_SW_REV=6 — TDLib: sequential 1 MiB parts (no single 2 MiB downloadFile).
 */
const STREAM_SW_REV = 27;

const STREAM_CHUNK_MIDDLE_LIMIT = 512 * 1024;
const STREAM_CHUNK_UPPER_LIMIT = 1024 * 1024;
const SMALLEST_CHUNK_LIMIT = 4 * 1024;
const PRELOAD_SIZE = 20 * 1024 * 1024;
/** Cap parallel part fetches for a single HTTP Range response (high-bitrate players request multi-MiB ranges). */
const RANGE_FETCH_CONCURRENCY = 8;
/** Must match page bridge STREAM_PART_MAX_CONCURRENT — avoids slot-wait piling on top of part latency. */
const PLAYBACK_PART_FETCH_CONCURRENCY = 8;
/** Open-ended `bytes=N-` per Range while playing (larger = fewer buffer dry-outs before next browser fetch). */
const PLAYBACK_RANGE_BYTES = 8 * 1024 * 1024;
const PLAYBACK_RANGE_BYTES_LARGE = 16 * 1024 * 1024;
/** Max single Range body during playback (high-bitrate HQ). */
const PLAYBACK_RANGE_BYTES_CAP = 24 * 1024 * 1024;
/** Background chunk warming immediately after each playback Range (fills SW/cache ahead of playhead). */
const PLAYBACK_READAHEAD_BYTES = 12 * 1024 * 1024;
const PLAYBACK_READAHEAD_MAX_PARTS = 10;
const PRELOAD_SIZE_TDLIB = 0;
const CACHE_NAME = 'cachedStreamChunks-v1';
const CACHE_URL_PREFIX = 'https://stream-cache.local/';

const STREAMABLE_MIME_TYPE = /^(?:video|audio|image)\/[\w.+-]+$/;

const deferredPromises = new Map();
const streams = new Map();

/** Set from the page via STREAM_DEBUG_FLAG (?debug=1). Off by default for mobile perf. */
let swDebugEnabled = false;

function swDebug(stage, msg, extra) {
  if (!swDebugEnabled) {
    return;
  }
  console.log('[STREAM_DEBUG_SW]', stage, msg, extra || '');
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    clients.forEach((client) => {
      client.postMessage({ type: 'STREAM_DEBUG_RELAY', stage, msg, extra });
    });
  });
}

function safeContentType(mimeType) {
  return STREAMABLE_MIME_TYPE.test(mimeType) ? mimeType : 'application/octet-stream';
}

function parseRange(header) {
  if (!header) return [0, 0];
  const [, chunks] = header.split('=');
  const ranges = chunks.split(', ');
  const [offset, end] = ranges[0].split('-');
  return [+offset, +end || 0];
}

function alignOffset(offset, base = SMALLEST_CHUNK_LIMIT) {
  return offset - (offset % base);
}

function alignLimit(limit) {
  return limit <= 1 ? 1 : 2 ** (32 - Math.clz32(limit - 1));
}

function bufferConcats(...parts) {
  const filtered = parts.filter(Boolean);
  const total = filtered.reduce((acc, p) => acc + p.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of filtered) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  return out;
}

function parseInfo(params) {
  return JSON.parse(decodeURIComponent(params));
}

function getStreamId(info) {
  const size = Number(info.size) || 0;
  const name = info.fileName || '';
  return `${String(info.fileId)}:${size}:${name}`;
}

function responseForSafariFirstRange(range, mimeType, size) {
  if (range[0] === 0 && range[1] === 1) {
    return new Response(new Uint8Array(2).buffer, {
      status: 206,
      statusText: 'Partial Content',
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes 0-1/${size || '*'}`,
        'Content-Length': '2',
        'Content-Type': mimeType || 'video/mp4',
      },
    });
  }
  return null;
}

async function openCache() {
  try {
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

function pickPageClient(clients, preferredClientId) {
  if (!clients?.length) return null;
  if (preferredClientId) {
    const match = clients.find((c) => c.id === preferredClientId);
    if (match) return match;
  }
  return clients.find((c) => c.focused) ?? clients[clients.length - 1];
}

async function requestFilePartFromPage(
  info,
  alignedOffset,
  limit,
  fromPreload = false,
  preferredClientId,
  priorityOverride,
) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  swDebug('page-part', 'clients', {
    count: clients.length,
    ids: clients.map((c) => c.id),
    preferredClientId,
  });
  const client = pickPageClient(clients, preferredClientId);
  if (!client) {
    swDebug('page-part', 'FAIL no window client', { alignedOffset, limit });
    throw new Error('No active window client for streaming');
  }

  const priority = priorityOverride || (fromPreload ? 'preload' : 'foreground');
  const payload = {
    fileId: info.fileId,
    size: info.size,
    offset: alignedOffset,
    limit,
    messageId: info.messageId,
    chatId: info.chatId,
    fromPreload: !!fromPreload || priority === 'readahead',
    priority,
  };
  const taskId = JSON.stringify(payload);

  let promises = deferredPromises.get(client.id);
  if (!promises) {
    deferredPromises.set(client.id, (promises = {}));
  }

  let existing = promises[taskId];
  if (existing) {
    return existing;
  }

  let deferredResolve;
  let deferredReject;
  const deferred = new Promise((resolve, reject) => {
    deferredResolve = resolve;
    deferredReject = reject;
  });
  promises[taskId] = deferred;

  const channel = new MessageChannel();
    const timeoutMs = Math.min(300_000, 60_000 + Math.floor((limit / (512 * 1024)) * 30_000));
  const timer = setTimeout(() => deferredReject(new Error('STREAM_REQUEST_PART timeout')), timeoutMs);
  channel.port1.onmessage = (event) => {
    clearTimeout(timer);
    if (event.data?.cancelled) {
      deferredReject(new Error('cancelled'));
      return;
    }
    if (event.data?.error) {
      swDebug('page-part', 'page returned error', event.data.error);
      deferredReject(new Error(event.data.error));
      return;
    }
    const len = event.data?.bytes?.byteLength ?? 0;
    swDebug('page-part', 'page returned bytes', { alignedOffset, limit, byteLength: len });
    deferredResolve(new Uint8Array(event.data.bytes));
  };
  swDebug('page-part', 'postMessage STREAM_REQUEST_PART', payload);
  client.postMessage({ type: 'STREAM_REQUEST_PART', payload }, [channel.port2]);

  deferred.finally(() => {
    if (promises[taskId] === deferred) {
      delete promises[taskId];
      if (!Object.keys(promises).length) {
        deferredPromises.delete(client.id);
      }
    }
  });

  return deferred;
}

class Stream {
  constructor(info, preferredClientId) {
    this.info = info;
    this.preferredClientId = preferredClientId || null;
    this.id = getStreamId(info);
    const tdlib = info.backend === 'tdlib';
    // GramJS / Web A: upload.GetFile max 512 KiB per request (telegram-tt DEFAULT_PART_SIZE).
    const mtproto = info.backend === 'mtproto';
    this.limitPart = tdlib
      ? STREAM_CHUNK_MIDDLE_LIMIT
      : mtproto
        ? STREAM_CHUNK_MIDDLE_LIMIT
        : info.size > 75 * 1024 * 1024
          ? STREAM_CHUNK_UPPER_LIMIT
          : STREAM_CHUNK_MIDDLE_LIMIT;
    this.loadedOffsets = new Set();
    this.inUse = 0;
    this.playbackRate = 1;
    this.destroyTimer = null;
    /** Bumped on user seek — invalidates all open HTTP range responses for this file. */
    this.playbackCancelGeneration = 0;
    this.rangeResponseSerial = 0;
    /** Coalesce duplicate part reads from overlapping HTTP Range responses. */
    this.partInflight = new Map();
    streams.set(this.id, this);
  }

  createRangeHandle() {
    return {
      cancelEpochAtStart: this.playbackCancelGeneration,
      aborted: false,
      id: ++this.rangeResponseSerial,
    };
  }

  isRangeHandleActive(handle) {
    if (!handle) {
      return false;
    }
    if (handle.aborted) {
      return false;
    }
    return this.playbackCancelGeneration === handle.cancelEpochAtStart;
  }

  bumpPlaybackCancel(reason) {
    const prev = this.playbackCancelGeneration;
    this.playbackCancelGeneration += 1;
    swDebug('range', 'bumpPlaybackCancel', {
      fileId: this.info.fileId,
      generation: this.playbackCancelGeneration,
      prev,
      reason,
      inUse: this.inUse,
    });
    return this.playbackCancelGeneration;
  }

  scheduleDestroy() {
    clearTimeout(this.destroyTimer);
    this.destroyTimer = setTimeout(() => this.destroy(), 150_000);
  }

  destroy() {
    if (this.inUse > 0) {
      this.scheduleDestroy();
      return;
    }
    clearTimeout(this.destroyTimer);
    streams.delete(this.id);
    const clients = self.clients.matchAll({ type: 'window' });
    clients.then((list) => {
      list.forEach((client) => {
        client.postMessage({ type: 'STREAM_CANCEL_PARTS', fileId: this.info.fileId });
      });
    });
  }

  toggleInUse(inUse) {
    this.inUse = Math.max(0, this.inUse + (inUse ? 1 : -1));
    if (!this.inUse) {
      this.playbackRate = 1;
      this.destroy();
    }
  }

  setPlaybackRate(rate) {
    const r = Number(rate);
    if (!Number.isFinite(r) || r <= 0) {
      this.playbackRate = 1;
      return;
    }
    this.playbackRate = Math.min(4, Math.max(0.25, r));
  }

  getChunkKey(alignedOffset, limit) {
    return `${this.id}?offset=${alignedOffset}&limit=${limit}`;
  }

  cacheRequestForKey(key) {
    return new Request(CACHE_URL_PREFIX + key);
  }

  async requestFilePartFromCache(alignedOffset, limit) {
    const cache = await openCache();
    if (!cache) return null;
    const key = this.getChunkKey(alignedOffset, limit);
    const match = await cache.match(this.cacheRequestForKey(key));
    if (!match) return null;
    swDebug('cache', 'HIT', { fileId: this.info.fileId, alignedOffset, limit });
    return new Uint8Array(await match.arrayBuffer());
  }

  async saveChunkToCache(bytesPromise, alignedOffset, limit) {
    const cache = await openCache();
    if (!cache) return;
    try {
      const bytes = await bytesPromise;
      if (!bytes?.byteLength) {
        return;
      }
      const key = this.getChunkKey(alignedOffset, limit);
      await cache.put(
        this.cacheRequestForKey(key),
        new Response(bytes, {
          headers: { 'Content-Type': 'application/octet-stream' },
        })
      );
    } catch {
      /* best-effort */
    }
  }

  usesTdlib() {
    return this.info.backend !== 'mtproto';
  }

  preloadSize() {
    if (this.inUse > 0) {
      return 0;
    }
    if (this.usesTdlib()) {
      return PRELOAD_SIZE_TDLIB;
    }
    const size = Number(this.info.size) || 0;
    if (size > 200 * 1024 * 1024) {
      return 4 * 1024 * 1024;
    }
    if (size > 50 * 1024 * 1024) {
      return 8 * 1024 * 1024;
    }
    return PRELOAD_SIZE;
  }

  /** Fetch consecutive limit-sized parts starting at alignedOffset, up through responseEnd inclusive. */
  async fetchPartSpan(alignedOffset, limit, responseEnd) {
    const positions = [];
    for (let pos = alignedOffset; pos <= responseEnd; pos += limit) {
      positions.push(pos);
    }
    swDebug('range', 'fetchPartSpan', {
      fileId: this.info.fileId,
      alignedOffset,
      limit,
      responseEnd,
      partCount: positions.length,
    });

    const parts = new Array(positions.length);
    let cursor = 0;
    const pool = Math.min(
      this.inUse > 0 ? PLAYBACK_PART_FETCH_CONCURRENCY : RANGE_FETCH_CONCURRENCY,
      positions.length,
    );

    const workers = Array.from({ length: pool }, async () => {
      while (cursor < positions.length) {
        const index = cursor++;
        const pos = positions[index];
        const t0 = performance.now();
        try {
          parts[index] = await this.requestFilePart(pos, limit, false);
          swDebug('range', 'fetchPartSpan part OK', {
            index,
            pos,
            byteLength: parts[index]?.byteLength ?? 0,
            ms: Math.round(performance.now() - t0),
          });
        } catch (err) {
          swDebug('range', 'fetchPartSpan part FAIL', { index, pos, error: String(err) });
          throw err;
        }
      }
    });

    await Promise.all(workers);
    return bufferConcats(...parts);
  }

  /**
   * Stream each part to the element as it arrives (first bytes in ~1 part latency, not whole span).
   */
  buildStreamedRangeResponse(
    offset,
    responseEnd,
    alignedOffset,
    limit,
    requestedBytes,
    rangeT0,
    partCount,
    rangeHandle,
  ) {
    const self = this;
    let firstChunkLogged = false;
    let enqueuedTotal = 0;

    const headers = {
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${offset}-${responseEnd}/${this.info.size || '*'}`,
      'Content-Length': `${requestedBytes}`,
    };
    if (this.info.mimeType) {
      headers['Content-Type'] = safeContentType(this.info.mimeType);
      headers['X-Content-Type-Options'] = 'nosniff';
    }

    swDebug('range', '206 stream start', {
      offset,
      responseEnd,
      requestedBytes,
      partCount,
      alignedOffset,
      inUse: this.inUse,
      rev: STREAM_SW_REV,
    });

    const body = new ReadableStream({
      start(controller) {
        const positions = [];
        for (let pos = alignedOffset; pos <= responseEnd; pos += limit) {
          positions.push(pos);
        }

        const slices = new Array(positions.length);
        let nextEmit = 0;
        let streamClosed = false;
        let workersDone = 0;

        const chunkForIndex = (index, part) => {
          const pos = positions[index];
          const absStart = Math.max(offset, pos);
          const absEnd = Math.min(responseEnd, pos + limit - 1);
          if (absStart > absEnd) {
            return new Uint8Array(0);
          }
          const sliceStart = absStart - pos;
          const sliceEnd = absEnd - pos + 1;
          return part.subarray(sliceStart, Math.min(sliceEnd, part.byteLength));
        };

        const flushOrdered = () => {
          while (
            nextEmit < positions.length
            && slices[nextEmit] != null
            && enqueuedTotal < requestedBytes
          ) {
            let chunk = slices[nextEmit];
            const room = requestedBytes - enqueuedTotal;
            if (chunk.byteLength > room) {
              chunk = chunk.subarray(0, room);
            }
            if (chunk.byteLength > 0) {
              controller.enqueue(chunk);
              enqueuedTotal += chunk.byteLength;
              if (!firstChunkLogged) {
                firstChunkLogged = true;
                swDebug('range', 'stream firstChunk', {
                  offset,
                  bytes: chunk.byteLength,
                  ttfbMs: Math.round(performance.now() - rangeT0),
                  index: nextEmit,
                  pos: positions[nextEmit],
                });
              }
            }
            nextEmit += 1;
          }
          if (
            !streamClosed
            && (nextEmit >= positions.length || enqueuedTotal >= requestedBytes)
          ) {
            streamClosed = true;
            controller.close();
            swDebug('range', '206 stream end', {
              offset,
              responseEnd,
              enqueuedTotal,
              requestedBytes,
              rangeMs: Math.round(performance.now() - rangeT0),
              partCount,
              parallel: true,
            });
          }
        };

        const fetchPartIndex = async (index) => {
          if (!self.isRangeHandleActive(rangeHandle)) {
            return false;
          }
          const pos = positions[index];
          const tPart = performance.now();
          let part;
          try {
            part = await self.requestFilePart(pos, limit, false);
          } catch (err) {
            if (!self.isRangeHandleActive(rangeHandle) || String(err?.message || err) === 'cancelled') {
              return false;
            }
            throw err;
          }
          if (!self.isRangeHandleActive(rangeHandle)) {
            return false;
          }
          slices[index] = chunkForIndex(index, part);
          swDebug('range', 'streamPartReady', {
            index,
            pos,
            partMs: Math.round(performance.now() - tPart),
            lead: index === 0,
          });
          flushOrdered();
          return true;
        };

        const workerCount = Math.min(
          self.inUse > 0 ? PLAYBACK_PART_FETCH_CONCURRENCY : RANGE_FETCH_CONCURRENCY,
          Math.max(0, positions.length - 1),
        );

        const tryCloseStale = () => {
          workersDone += 1;
          const expected = workerCount + (positions.length > 0 ? 1 : 0);
          if (
            !streamClosed
            && workersDone >= expected
            && !self.isRangeHandleActive(rangeHandle)
          ) {
            streamClosed = true;
            try {
              controller.close();
            } catch {
              /* consumer may have aborted */
            }
            swDebug('range', '206 stream stale-closed', { rangeId: rangeHandle?.id, offset });
          }
        };

        let cursor = 1;
        const runPipeline = async () => {
          try {
            if (positions.length > 0) {
              await fetchPartIndex(0);
            }
            const workers = Array.from({ length: workerCount }, () =>
              (async () => {
                try {
                  while (cursor < positions.length) {
                    const index = cursor;
                    cursor += 1;
                    await fetchPartIndex(index);
                  }
                } finally {
                  tryCloseStale();
                }
              })(),
            );
            await Promise.all(workers);
          } catch (err) {
            if (!self.isRangeHandleActive(rangeHandle) || String(err?.message || err) === 'cancelled') {
              tryCloseStale();
              return;
            }
            swDebug('range', '206 stream error', String(err));
            if (!streamClosed) {
              streamClosed = true;
              controller.error(err);
            }
          } finally {
            if (positions.length > 0) {
              tryCloseStale();
            }
          }
        };

        runPipeline();
      },
      cancel(reason) {
        swDebug('range', 'ReadableStream cancel', {
          reason,
          fileId: self.info.fileId,
          rangeId: rangeHandle?.id,
        });
        rangeHandle.aborted = true;
      },
    });

    return new Response(body, {
      status: 206,
      statusText: 'Partial Content',
      headers,
    });
  }

  async requestFilePart(alignedOffset, limit, fromPreload = false) {
    const partKey = `${alignedOffset}:${limit}:${fromPreload ? 'p' : 'f'}`;
    const inflight = this.partInflight.get(partKey);
    if (inflight) {
      return inflight;
    }

    const run = (async () => {
      const cached = await this.requestFilePartFromCache(alignedOffset, limit);
      if (cached) {
        return cached;
      }

      if (this.usesTdlib() && fromPreload) {
        return new Uint8Array(0);
      }

      if (this.loadedOffsets.has(alignedOffset) && fromPreload) {
        return new Uint8Array(0);
      }
      if (!fromPreload) {
        this.loadedOffsets.delete(alignedOffset);
      }
      this.loadedOffsets.add(alignedOffset);

      const bytesPromise = requestFilePartFromPage(
        this.info,
        alignedOffset,
        limit,
        fromPreload,
        this.preferredClientId
      );
      this.saveChunkToCache(bytesPromise, alignedOffset, limit);

      if (!fromPreload && this.inUse <= 0 && this.preloadSize() > 0) {
        this.preloadChunks(alignedOffset, this.preloadSize());
      }

      return bytesPromise;
    })();

    this.partInflight.set(partKey, run);
    try {
      return await run;
    } finally {
      if (this.partInflight.get(partKey) === run) {
        this.partInflight.delete(partKey);
      }
    }
  }

  preloadChunk(offset) {
    if (this.inUse > 0 || this.preloadSize() <= 0) return;
    if (this.loadedOffsets.has(offset)) return;
    this.loadedOffsets.add(offset);
    this.requestFilePart(offset, this.limitPart, true).catch(() => {});
  }

  preloadChunks(from, size) {
    if (size <= 0) return;
    if (from === 0 && this.info.size) {
      this.preloadChunk(alignOffset(this.info.size - 1, this.limitPart));
    }

    let offset = alignOffset(from, this.limitPart);
    let end = offset + size;
    if (end > this.info.size) {
      end = this.info.size;
    }
    for (; offset < end; offset += this.limitPart) {
      this.preloadChunk(offset);
    }
  }

  playbackRangeBytes() {
    const size = Number(this.info.size) || 0;
    let span = this.limitPart;
    if (this.inUse > 0) {
      span =
        size > 100 * 1024 * 1024 ? PLAYBACK_RANGE_BYTES_LARGE : PLAYBACK_RANGE_BYTES;
      const rate = Math.max(1, this.playbackRate || 1);
      span = Math.ceil(span * rate * 1.25);
      span = Math.min(span, PLAYBACK_RANGE_BYTES_CAP);
      if (size > 0) {
        span = Math.min(span, size);
      }
    }
    return span;
  }

  playbackReadaheadBytes() {
    const size = Number(this.info.size) || 0;
    let bytes = PLAYBACK_READAHEAD_BYTES;
    const rate = Math.max(1, this.playbackRate || 1);
    bytes = Math.ceil(bytes * rate);
    if (size > 100 * 1024 * 1024) {
      bytes = Math.ceil(bytes * 1.25);
    }
    if (size > 0) {
      bytes = Math.min(bytes, size);
    }
    return bytes;
  }

  /** Warm SW/cache beyond the current 206 body so the next browser Range is often instant. */
  schedulePlaybackReadahead(fromByteOffset) {
    if (this.inUse <= 0) {
      return;
    }
    const size = Number(this.info.size) || 0;
    if (size && fromByteOffset >= size) {
      return;
    }
    const ahead = this.playbackReadaheadBytes();
    let offset = alignOffset(fromByteOffset, this.limitPart);
    const end = size ? Math.min(offset + ahead, size) : offset + ahead;
    let scheduled = 0;
    swDebug('range', 'schedulePlaybackReadahead', {
      fileId: this.info.fileId,
      fromByteOffset,
      offset,
      end,
      ahead,
    });
    for (; offset < end && scheduled < PLAYBACK_READAHEAD_MAX_PARTS; offset += this.limitPart) {
      if (this.loadedOffsets.has(offset)) {
        continue;
      }
      scheduled += 1;
      const limit = this.limitPart;
      this.loadedOffsets.add(offset);
      const bytesPromise = requestFilePartFromPage(
        this.info,
        offset,
        limit,
        true,
        this.preferredClientId,
        'readahead',
      );
      this.saveChunkToCache(bytesPromise, offset, limit);
      bytesPromise.catch(() => {});
    }
  }

  async requestRange(range, clientSignal) {
    this.scheduleDestroy();
    const rangeHandle = this.createRangeHandle();
    if (clientSignal) {
      clientSignal.addEventListener(
        'abort',
        () => {
          rangeHandle.aborted = true;
          swDebug('range', 'fetch-aborted', {
            fileId: this.info.fileId,
            rangeId: rangeHandle.id,
            range,
          });
        },
        { once: true },
      );
    }
    const rangeT0 = performance.now();
    swDebug('range', 'requestRange', {
      fileId: this.info.fileId,
      range,
      size: this.info.size,
      mimeType: this.info.mimeType,
      inUse: this.inUse,
    });

    const safari = responseForSafariFirstRange(range, this.info.mimeType, this.info.size);
    if (safari) {
      swDebug('range', 'safari first range stub', range);
      return safari;
    }

    let [offset, end] = range;

    const limit =
      end && end < this.limitPart
        ? Math.max(SMALLEST_CHUNK_LIMIT, alignLimit(end - offset + 1))
        : this.limitPart;
    const alignedOffset = alignOffset(offset, limit);

    if (!end) {
      const span = this.playbackRangeBytes();
      let openEnd = offset + span - 1;
      if (this.info.size) {
        openEnd = Math.min(openEnd, this.info.size - 1);
      }
      end = openEnd;
      swDebug('range', 'openEndedExpanded', {
        fileId: this.info.fileId,
        offset,
        end,
        span,
        inUse: this.inUse,
      });
    } else if (this.info.size) {
      end = Math.min(end, this.info.size - 1);
    }

    const responseEnd = end;
    if (this.inUse > 0) {
      this.schedulePlaybackReadahead(responseEnd + 1);
    }
    const spanCoversRequest =
      offset >= alignedOffset && responseEnd <= alignedOffset + limit - 1;
    const needsSpan = !spanCoversRequest;

    const requestedBytes = responseEnd - offset + 1;
    const spanBytes = responseEnd - alignedOffset + 1;
    const partCount = needsSpan ? Math.ceil(spanBytes / limit) : 1;

    swDebug('range', 'fetchPlan', {
      fileId: this.info.fileId,
      offset,
      responseEnd,
      alignedOffset,
      limit,
      needsSpan,
      partCount,
      requestedBytes,
      spanBytes,
      tdlib: this.usesTdlib(),
      rev: STREAM_SW_REV,
    });

    if (needsSpan) {
      return this.buildStreamedRangeResponse(
        offset,
        responseEnd,
        alignedOffset,
        limit,
        requestedBytes,
        rangeT0,
        partCount,
        rangeHandle,
      );
    }

    let ab = await this.requestFilePart(alignedOffset, limit, false);
    if (!this.isRangeHandleActive(rangeHandle)) {
      return new Response(new Uint8Array(0), { status: 499, statusText: 'Client Closed Request' });
    }
    if (offset !== alignedOffset || responseEnd !== alignedOffset + limit - 1) {
      const sliceStart = offset - alignedOffset;
      const sliceEnd = responseEnd - alignedOffset + 1;
      ab = ab.subarray(sliceStart, Math.min(sliceEnd, ab.byteLength));
    }

    const headers = {
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${offset}-${offset + ab.byteLength - 1}/${this.info.size || '*'}`,
      'Content-Length': `${ab.byteLength}`,
    };

    if (this.info.mimeType) {
      headers['Content-Type'] = safeContentType(this.info.mimeType);
      headers['X-Content-Type-Options'] = 'nosniff';
    }

    if (ab.byteLength < requestedBytes && (!this.info.size || offset + ab.byteLength < this.info.size)) {
      swDebug('range', 'WARN body shorter than requested range', {
        requestedBytes,
        bodyBytes: ab.byteLength,
        offset,
        responseEnd,
      });
    }

    const rangeMs = Math.round(performance.now() - rangeT0);
    swDebug('range', '206 response', {
      offset,
      responseEnd,
      requestedBytes,
      bodyBytes: ab.byteLength,
      contentRange: headers['Content-Range'],
      rangeMs,
      partCount,
      inUse: this.inUse,
      rev: STREAM_SW_REV,
    });

    return new Response(ab, {
      status: 206,
      statusText: 'Partial Content',
      headers,
    });
  }

  static get(info, preferredClientId) {
    const id = getStreamId(info);
    const existing = streams.get(id);
    if (existing) {
      existing.info = { ...existing.info, ...info };
      if (preferredClientId) {
        existing.preferredClientId = preferredClientId;
      }
      return existing;
    }
    return new Stream(info, preferredClientId);
  }

  static getExisting(info) {
    return streams.get(getStreamId(info));
  }
}

function onStreamFetch(event, params) {
  if (event.request.mode === 'navigate') {
    event.respondWith(new Response('', { status: 403, statusText: 'Forbidden' }));
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const rangeHeader = event.request.headers.get('Range');
        const range = parseRange(rangeHeader);
        swDebug('fetch', 'stream intercept', {
          url: event.request.url.slice(0, 200),
          rangeHeader,
          range,
          clientId: event.clientId,
          mode: event.request.mode,
        });
        const info = parseInfo(params);
        const stream = Stream.get(info, event.clientId);
        return await stream.requestRange(range, event.request.signal);
      } catch (err) {
        swDebug('fetch', 'stream intercept ERROR', String(err));
        return new Response(String(err), { status: 500 });
      }
    })()
  );
}

function parseInfoFromStreamUrl(url) {
  const needle = '/stream/';
  const index = url.indexOf(needle);
  if (index === -1) return null;
  const params = url.slice(index + needle.length).split('?')[0];
  return parseInfo(params);
}

function toggleStreamInUse({ url, inUse }) {
  const info = parseInfoFromStreamUrl(url);
  if (!info) return;
  const stream = inUse ? Stream.get(info) : Stream.getExisting(info);
  stream?.toggleInUse(inUse);
}

function setStreamPlaybackRate({ url, playbackRate }) {
  const info = parseInfoFromStreamUrl(url);
  if (!info) return;
  const stream = Stream.getExisting(info) || Stream.get(info);
  stream?.setPlaybackRate(playbackRate);
  swDebug('range', 'setPlaybackRate', {
    fileId: stream?.info?.fileId,
    playbackRate: stream?.playbackRate,
    inUse: stream?.inUse,
  });
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'STREAM_DEBUG_FLAG') {
    swDebugEnabled = Boolean(event.data.enabled);
    return;
  }
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data?.type === 'FORCE_CLAIM') {
    event.waitUntil(
      self.clients
        .claim()
        .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
        .then((clients) => {
          swDebug('lifecycle', 'FORCE_CLAIM', { clientCount: clients.length });
        })
    );
    return;
  }
  if (event.data?.type === 'toggleStreamInUse') {
    toggleStreamInUse(event.data);
  }
  if (event.data?.type === 'setStreamPlaybackRate') {
    setStreamPlaybackRate(event.data);
  }
  if (event.data?.type === 'STREAM_CANCEL_PARTS') {
    const fileId = event.data.fileId;
    if (fileId != null) {
      for (const stream of streams.values()) {
        if (String(stream.info.fileId) === String(fileId)) {
          stream.bumpPlaybackCancel('stream-cancel-parts');
        }
      }
    }
  }
});

self.addEventListener('install', () => {
  swDebug('lifecycle', 'install', { STREAM_SW_REV });
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  swDebug('lifecycle', 'activate', {});
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const idx = url.pathname.indexOf('/stream/');
  if (idx === -1) return;
  const params = url.pathname.slice(idx + '/stream/'.length);
  onStreamFetch(event, params);
});