/**
 * Local (Cache Storage) store for hover clip packs. One entry per video message.
 * A cached pack is served with zero Telegram requests.
 */
const CACHE_NAME = 'tg-drive-hover-clips-v1';
const ORIGIN = 'https://hover-clips.local';

export function hoverClipCacheKey(chatId, messageId, fileName) {
  return `${ORIGIN}/${encodeURIComponent(String(chatId))}/${encodeURIComponent(
    String(messageId),
  )}/${encodeURIComponent(fileName || '')}`;
}

function openCache() {
  if (typeof caches === 'undefined') return Promise.resolve(null);
  return caches.open(CACHE_NAME).catch(() => null);
}

/**
 * @returns {Promise<{ kind: 'pack', blob: Blob } | { kind: 'unsupported' } | null>}
 */
export async function readHoverClipEntry(key) {
  const cache = await openCache();
  if (!cache) return null;
  const hit = await cache.match(key).catch(() => null);
  if (!hit) return null;
  if (hit.headers.get('x-clip-kind') === 'unsupported') {
    return { kind: 'unsupported' };
  }
  return { kind: 'pack', blob: await hit.blob() };
}

export async function writeHoverClipPack(key, bytes) {
  const cache = await openCache();
  if (!cache) return;
  await cache.put(
    key,
    new Response(bytes, {
      headers: { 'content-type': 'video/mp4', 'x-clip-kind': 'pack' },
    }),
  );
}

/** Remembers that a file has no previewable video track, so hovers stop re-fetching it. */
export async function writeHoverClipUnsupported(key) {
  const cache = await openCache();
  if (!cache) return;
  await cache.put(
    key,
    new Response('', { headers: { 'x-clip-kind': 'unsupported' } }),
  );
}
