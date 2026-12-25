import { resolveTelegramFile } from './telegramFileResolver';
import { streamDebug, streamDebugError } from './streamDebug';
import { requestMtprotoFilePart } from '../mtproto/requestFilePartMtproto';
import { buildMp4ClipPack, ClipPackAbortedError } from './mp4ClipPack';
import {
  hoverClipCacheKey,
  readHoverClipEntry,
  writeHoverClipPack,
  writeHoverClipUnsupported,
} from './hoverClipCache';

const ALIGN = 4096;
// Requests never cross a 512 KB boundary, so each one is a single GetFile call.
const PIECE = 512 * 1024;

/**
 * Sequential byte reader over one warm client. Each piece is awaited before the
 * next is sent, so a preview never fans out into parallel GetFile calls.
 */
function makeSequentialReader(client, { fileId, size, chatId, messageId }, isAborted) {
  return async (offset, length) => {
    const start = Math.floor(offset / ALIGN) * ALIGN;
    const end = offset + length;
    const chunks = [];
    let pos = start;
    while (pos < end) {
      if (isAborted()) throw new ClipPackAbortedError();
      const pieceEnd = Math.min(end, Math.floor(pos / PIECE) * PIECE + PIECE);
      const want = Math.ceil((pieceEnd - pos) / ALIGN) * ALIGN;
      const bytes = await requestMtprotoFilePart(client, fileId, size, pos, want, {
        chatId,
        messageId,
      });
      if (!bytes?.byteLength) break;
      chunks.push(bytes);
      pos += bytes.byteLength;
      if (bytes.byteLength < want) break;
    }
    const joined = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
    let at = 0;
    for (const c of chunks) {
      joined.set(c, at);
      at += c.byteLength;
    }
    const skip = offset - start;
    return joined.subarray(skip, Math.min(joined.byteLength, skip + length));
  };
}

/**
 * Returns an object URL for a looping clip pack (4 x 3 s windows, back to back),
 * or null when the file has no previewable video. Cache hits make no Telegram calls.
 * Throws ClipPackAbortedError when `signal` is aborted.
 */
export async function getHoverClipPackUrl({ telegramClient, chatId, messageId, fileName, signal }) {
  const key = hoverClipCacheKey(chatId, messageId, fileName);
  const isAborted = () => signal?.aborted === true;

  const cached = await readHoverClipEntry(key);
  if (cached?.kind === 'pack') return URL.createObjectURL(cached.blob);
  if (cached?.kind === 'unsupported') return null;

  // Byte reads need the raw GramJS client; the TDLib-style shim only exposes send().
  const gram = telegramClient?._gram;
  if (!gram) {
    throw new Error('Telegram MTProto client is not ready for hover previews.');
  }

  const resolved = await resolveTelegramFile(telegramClient, chatId, fileName, messageId);
  if (isAborted()) throw new ClipPackAbortedError();
  streamDebug('hover-clip', 'building pack', { chatId, messageId, size: resolved.size });

  const readRange = makeSequentialReader(
    gram,
    { fileId: resolved.fileId, size: resolved.size, chatId, messageId },
    isAborted,
  );
  let pack;
  try {
    pack = await buildMp4ClipPack({ size: resolved.size, readRange, shouldAbort: isAborted });
  } catch (error) {
    if (!(error instanceof ClipPackAbortedError)) streamDebugError('hover-clip', 'build failed', error);
    throw error;
  }
  if (!pack) {
    streamDebug('hover-clip', 'no previewable video track', { messageId });
    await writeHoverClipUnsupported(key);
    return null;
  }
  streamDebug('hover-clip', 'pack ready', { messageId, bytes: pack.byteLength });
  await writeHoverClipPack(key, pack);
  return URL.createObjectURL(new Blob([pack], { type: 'video/mp4' }));
}

export { ClipPackAbortedError };
