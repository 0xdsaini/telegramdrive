import { isVideoFileName } from './mimeTypes';
import { generateVideoPosterJpeg } from './generateVideoPosterJpeg';
import { setCachedPoster } from './thumbnailCache';
import {
  createUploadBatchSession,
  closeUploadBatchSession,
} from '../mtproto/uploadBatchSession';
import { prefetchFileBuffer } from '../mtproto/uploadFileMtproto';
import { sendDocumentMtproto } from '../mtproto/sendDocumentMtproto';
import { isTransferAbortError, throwIfAborted } from './transferAbort';

/** @typedef {{ file: File, key: string, displayName?: string, meta?: unknown }} BatchUploadItem */

export const DEFAULT_BATCH_CONCURRENCY = 2;
/** 0 = flush metadata only at end of batch */
export const DEFAULT_METADATA_FLUSH_EVERY = 0;

/**
 * @param {File} file
 * @returns {Promise<{ thumb: File | null, posterBlob?: Blob }>}
 */
export async function prepareUploadThumb(file) {
  if (!isVideoFileName(file.name)) {
    return { thumb: null };
  }
  try {
    const uploadPoster = await generateVideoPosterJpeg(file);
    if (!uploadPoster?.blob) {
      return { thumb: null };
    }
    const thumb = new File([uploadPoster.blob], 'thumb.jpg', {
      type: 'image/jpeg',
    });
    return { thumb, posterBlob: uploadPoster.blob };
  } catch (posterErr) {
    console.warn(`Poster generation skipped for ${file.name}:`, posterErr);
    return { thumb: null };
  }
}

/**
 * Pipelined upload queue: shared MTProto session, optional concurrency, prefetch, deferred metadata.
 * Call `enqueue()` as new files are dropped; call `close()` when no more items will be added.
 * Optional `onIdle` fires when the queue briefly has nothing pending/in flight; use it to call `close()`.
 *
 * @param {object} params
 * @param {*} params.telegramClient TDLib compat shim (`_gram` = GramJS)
 * @param {number} params.chatId
 * @param {number} [params.concurrency]
 * @param {(progress: object) => void} [params.onProgress]
 * @param {(structure: object, opts: object) => Promise<boolean>} [params.saveMetadata]
 * @param {() => object} [params.getStructure]
 * @param {(structure: object, item: BatchUploadItem, messageId: number) => object} [params.onUploadSuccess]
 * @param {number} [params.metadataFlushEvery] 0 = end only
 * @param {(count: number, total: number) => void} [params.onCount]
 * @param {AbortSignal} [params.signal]
 * @param {() => void} [params.onIdle]
 */
export function createDocumentUploadQueue({
  telegramClient,
  chatId,
  concurrency = DEFAULT_BATCH_CONCURRENCY,
  onProgress,
  saveMetadata,
  getStructure,
  onUploadSuccess,
  metadataFlushEvery = DEFAULT_METADATA_FLUSH_EVERY,
  onCount,
  signal,
  onIdle,
}) {
  const gram = telegramClient?._gram;
  if (!gram) {
    throw new Error('Telegram MTProto client is not available');
  }

  let closed = false;
  let aborted = false;
  let idleNotified = false;
  let totalEnqueued = 0;
  let uploaded = 0;
  let activeCount = 0;
  const errors = [];
  /** @type {{ item: BatchUploadItem, ordinal: number }[]} */
  const pending = [];
  /** @type {((entry: { item: BatchUploadItem, ordinal: number } | null) => void)[]} */
  const waiters = [];
  /** @type {Map<BatchUploadItem, Promise<any>>} */
  const prefetchByItem = new Map();

  const prefetchHorizon = Math.max(concurrency, 2) + 1;

  const makePrefetch = (item) => (async () => {
    const [thumbPack, buffer, thumbBuffer] = await Promise.all([
      prepareUploadThumb(item.file),
      prefetchFileBuffer(item.file),
      null,
    ]);
    let resolvedThumbBuffer = thumbBuffer;
    if (thumbPack.thumb) {
      resolvedThumbBuffer = await prefetchFileBuffer(thumbPack.thumb);
    }
    return {
      ...thumbPack,
      buffer,
      thumbBuffer: resolvedThumbBuffer,
    };
  })();

  const schedulePrefetch = () => {
    let scheduled = 0;
    for (const entry of pending) {
      if (scheduled >= prefetchHorizon) {
        break;
      }
      if (!prefetchByItem.has(entry.item)) {
        prefetchByItem.set(entry.item, makePrefetch(entry.item));
      }
      scheduled += 1;
    }
  };

  const wakeWaiters = () => {
    while (waiters.length > 0 && pending.length > 0) {
      const waiter = waiters.shift();
      waiter(pending.shift());
    }
  };

  const takeItem = () => {
    if (pending.length > 0) {
      const entry = pending.shift();
      schedulePrefetch();
      return Promise.resolve(entry);
    }
    if (closed || aborted) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      waiters.push(resolve);
    });
  };

  const onAbort = () => {
    aborted = true;
    pending.length = 0;
    prefetchByItem.clear();
    while (waiters.length > 0) {
      waiters.shift()(null);
    }
  };
  if (signal?.aborted) {
    aborted = true;
  } else {
    signal?.addEventListener('abort', onAbort);
  }

  const sessionPromise = createUploadBatchSession(gram);

  let metadataTail = Promise.resolve();
  let structureChain = Promise.resolve();
  let completedSinceFlush = 0;

  const maybeFlushMetadata = (force = false) => {
    if (!saveMetadata || !getStructure) {
      return;
    }
    const shouldFlush =
      force
      || (metadataFlushEvery > 0 && completedSinceFlush >= metadataFlushEvery);
    if (!shouldFlush) {
      return;
    }
    completedSinceFlush = 0;
    const snapshot = getStructure();
    metadataTail = metadataTail.then(() =>
      saveMetadata(snapshot, {
        skipRemoteFetch: true,
        skipEditReturnDelay: true,
        uploadSession: session,
        bulk: true,
      }),
    );
  };

  let session = null;

  const uploadOne = async (entry) => {
    const { item, ordinal } = entry;
    throwIfAborted(signal);

    const prepared = await (prefetchByItem.get(item) || Promise.resolve({
      thumb: null,
      buffer: null,
      thumbBuffer: null,
    }));
    prefetchByItem.delete(item);
    schedulePrefetch();

    try {
      const message = await sendDocumentMtproto(gram, chatId, item.file, {
        uploadSession: session,
        prefetchBuffer: prepared.buffer,
        thumbPrefetchBuffer: prepared.thumbBuffer,
        thumb: prepared.thumb,
        signal,
        onProgress: (p) => {
          onProgress?.({
            ...p,
            batchIndex: ordinal,
            batchTotal: totalEnqueued,
            displayName: item.displayName || item.key,
          });
        },
      });

      if (!message?.id) {
        throw new Error('No message ID returned');
      }
      const numericId =
        typeof message.id === 'bigint' ? Number(message.id) : Number(message.id);
      if (!Number.isFinite(numericId)) {
        throw new Error(`Invalid message id after upload: ${String(message.id)}`);
      }

      if (prepared.posterBlob) {
        try {
          await setCachedPoster(chatId, numericId, prepared.posterBlob, {
            durationSec: null,
            source: 'upload-jpeg',
          });
        } catch (cacheErr) {
          console.warn('Failed to cache upload poster:', cacheErr);
        }
      }

      if (onUploadSuccess && getStructure) {
        structureChain = structureChain.then(() => {
          onUploadSuccess(getStructure(), item, numericId);
        });
        await structureChain;
      }

      uploaded += 1;
      completedSinceFlush += 1;
      onCount?.(uploaded, totalEnqueued);
      maybeFlushMetadata(false);

      return { ok: true, ordinal, messageId: numericId, item };
    } catch (err) {
      if (isTransferAbortError(err)) {
        aborted = true;
        throw err;
      }
      console.error(`Batch upload failed for ${item.key}:`, err);
      errors.push({ ordinal, item, error: err });
      return { ok: false, ordinal, error: err, item };
    }
  };

  const checkIdle = () => {
    if (closed || aborted || idleNotified) {
      return;
    }
    if (pending.length === 0 && activeCount === 0) {
      idleNotified = true;
      onIdle?.();
    }
  };

  const worker = async () => {
    while (!aborted) {
      let entry;
      try {
        throwIfAborted(signal);
        entry = await takeItem();
      } catch (err) {
        if (isTransferAbortError(err)) {
          aborted = true;
          return;
        }
        throw err;
      }
      if (!entry || aborted) {
        return;
      }
      activeCount += 1;
      idleNotified = false;
      try {
        await uploadOne(entry);
      } catch (err) {
        if (isTransferAbortError(err)) {
          aborted = true;
          return;
        }
        throw err;
      } finally {
        activeCount -= 1;
      }
      checkIdle();
    }
  };

  const done = (async () => {
    try {
      session = await sessionPromise;
      await Promise.all(
        Array.from({ length: Math.max(1, concurrency) }, () => worker()),
      );
      await metadataTail;
      await structureChain;

      if (aborted) {
        return {
          uploaded,
          total: totalEnqueued,
          errors,
          aborted: true,
        };
      }

      if (saveMetadata && getStructure) {
        const finalStructure = getStructure();
        await saveMetadata(finalStructure, {
          skipRemoteFetch: false,
          skipEditReturnDelay: true,
          uploadSession: session,
          bulk: true,
        });
      }

      return { uploaded, total: totalEnqueued, errors, aborted };
    } catch (err) {
      if (isTransferAbortError(err)) {
        aborted = true;
        return {
          uploaded,
          total: totalEnqueued,
          errors,
          aborted: true,
        };
      }
      throw err;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      await closeUploadBatchSession(session);
    }
  })();

  const enqueue = (items) => {
    if (closed) {
      throw new Error('Upload queue is closed');
    }
    if (!items?.length) {
      return;
    }
    idleNotified = false;
    for (const item of items) {
      totalEnqueued += 1;
      pending.push({ item, ordinal: totalEnqueued });
    }
    schedulePrefetch();
    wakeWaiters();
  };

  const close = () => {
    if (closed) {
      return;
    }
    closed = true;
    while (waiters.length > 0) {
      waiters.shift()(null);
    }
  };

  return {
    enqueue,
    close,
    done,
    isClosed: () => closed,
  };
}

/**
 * Pipelined batch upload: shared MTProto session, optional concurrency, prefetch, deferred metadata.
 *
 * @param {object} params
 * @param {*} params.telegramClient TDLib compat shim (`_gram` = GramJS)
 * @param {number} params.chatId
 * @param {BatchUploadItem[]} params.items
 * @param {number} [params.concurrency]
 * @param {(progress: object) => void} [params.onProgress]
 * @param {(structure: object, opts: object) => Promise<boolean>} [params.saveMetadata]
 * @param {() => object} [params.getStructure]
 * @param {(structure: object, item: BatchUploadItem, messageId: number) => object} [params.onUploadSuccess]
 * @param {number} [params.metadataFlushEvery] 0 = end only
 * @param {(count: number, total: number) => void} [params.onCount]
 * @param {AbortSignal} [params.signal]
 */
export async function runBatchDocumentUpload(params) {
  const { items, telegramClient, signal } = params;
  const gram = telegramClient?._gram;
  if (!gram) {
    throw new Error('Telegram MTProto client is not available');
  }
  if (!items?.length) {
    return { uploaded: 0, total: 0, errors: [], aborted: false };
  }

  throwIfAborted(signal);
  const queue = createDocumentUploadQueue(params);
  queue.enqueue(items);
  queue.close();
  return queue.done;
}