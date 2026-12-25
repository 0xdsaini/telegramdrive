import { createFile, DataStream } from 'mp4box';
import { getHoverClipWindows } from './hoverClipSchedule';

const PARSE_CHUNK = 256 * 1024;
const PLAYABLE_VIDEO_TYPES = ['avc1', 'avc3'];

export class ClipPackAbortedError extends Error {
  constructor() {
    super('clip pack aborted');
    this.name = 'ClipPackAbortedError';
  }
}

function toArrayBufferWithFileStart(bytes, fileStart) {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  ab.fileStart = fileStart;
  return ab;
}

/**
 * Reads the progressive MP4 index. mdat payloads are skipped (not requested),
 * so only the header/moov bytes are fetched, even when moov sits at the end.
 * @returns {Promise<{ file: object, info: object }|null>}
 */
async function parseIndex(readRange, size, { shouldAbort }) {
  const file = createFile(true);
  let info = null;
  let error = null;
  file.onReady = (movie) => {
    info = movie;
  };
  file.onError = (module, message) => {
    error = new Error(`${module}: ${message}`);
  };

  let pos = 0;
  while (!info && !error && pos < size) {
    if (shouldAbort?.()) throw new ClipPackAbortedError();
    const len = Math.min(PARSE_CHUNK, size - pos);
    const bytes = await readRange(pos, len);
    if (!bytes?.byteLength) break;
    const next = file.appendBuffer(toArrayBufferWithFileStart(bytes, pos));
    pos = typeof next === 'number' && next > pos ? next : pos + bytes.byteLength;
  }

  if (error || !info) return null;
  return { file, info };
}

function serializeAvcRecord(avcCBox) {
  const stream = new DataStream();
  stream.endianness = DataStream.BIG_ENDIAN;
  avcCBox.write(stream);
  // Box header is 8 bytes; the decoder config record is the body.
  return stream.buffer.slice(8, stream.position);
}

/** Sample window [from, to) covering a clip starting at a keyframe. */
function planWindow(samples, timescale, { start, end }) {
  const firstAtOrAfter = samples.findIndex((s) => s.dts / timescale >= start);
  if (firstAtOrAfter === -1) return null;
  let from = firstAtOrAfter;
  while (from > 0 && !samples[from].is_sync) from -= 1;
  let to = samples.findIndex((s, i) => i > firstAtOrAfter && s.dts / timescale >= end);
  if (to === -1) to = samples.length;
  return { from, to };
}

function spanOf(samples, from, to) {
  let start = Infinity;
  let end = 0;
  for (let i = from; i < to; i += 1) {
    const s = samples[i];
    if (s.offset < start) start = s.offset;
    if (s.offset + s.size > end) end = s.offset + s.size;
  }
  return { start, length: end - start };
}

/**
 * Builds one playable MP4 (video only, muted previews) containing the clip windows
 * back to back. Each window starts on a keyframe; timestamps are rebased so the
 * output plays continuously.
 *
 * @param {object} opts
 * @param {number} opts.size total file size in bytes
 * @param {(offset:number, length:number) => Promise<Uint8Array>} opts.readRange
 *        must read sequentially and return up to `length` bytes
 * @param {() => boolean} [opts.shouldAbort]
 * @returns {Promise<Uint8Array|null>} null when the file has no supported video track
 */
export async function buildMp4ClipPack({ size, readRange, shouldAbort }) {
  const parsed = await parseIndex(readRange, size, { shouldAbort });
  if (!parsed || parsed.info.isFragmented) return null;

  const { file, info } = parsed;
  const track = info.videoTracks?.[0];
  if (!track) return null;

  const trak = file.getTrackById(track.id);
  const entry = trak?.mdia?.minf?.stbl?.stsd?.entries?.[0];
  if (!entry || !PLAYABLE_VIDEO_TYPES.includes(entry.type) || !entry.avcC) return null;

  const samples = file.getTrackSamplesInfo(track.id);
  if (!samples?.length) return null;
  const timescale = track.timescale;
  const last = samples[samples.length - 1];
  const durationSec = (last.dts + last.duration) / timescale;
  const windows = getHoverClipWindows(durationSec);
  if (!windows.length) return null;

  const out = createFile();
  const outTrackId = out.addTrack({
    timescale,
    width: track.track_width,
    height: track.track_height,
    type: 'avc1',
    avcDecoderConfigRecord: serializeAvcRecord(entry.avcC),
  });

  let outDts = 0;
  for (const window of windows) {
    if (shouldAbort?.()) throw new ClipPackAbortedError();
    const plan = planWindow(samples, timescale, window);
    if (!plan) continue;
    const { start, length } = spanOf(samples, plan.from, plan.to);
    const bytes = await readRange(start, length);

    for (let i = plan.from; i < plan.to; i += 1) {
      const s = samples[i];
      const local = s.offset - start;
      const data = bytes.slice(local, local + s.size);
      if (data.byteLength !== s.size) {
        throw new Error(`short read for sample ${i}`);
      }
      out.addSample(outTrackId, data, {
        duration: s.duration,
        dts: outDts,
        cts: outDts + (s.cts - s.dts),
        is_sync: s.is_sync,
      });
      outDts += s.duration;
    }
  }

  const stream = new DataStream();
  stream.endianness = DataStream.BIG_ENDIAN;
  out.write(stream);
  return new Uint8Array(stream.buffer.slice(0, stream.position));
}
