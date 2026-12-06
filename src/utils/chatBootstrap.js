/**
 * Chat boot: block on metadata.json only; thumbs.db loads in the background (#80).
 */

import { loadSqlModule } from './thumbsDbSql';
import { ensureTelegramThumbsStore } from './telegramThumbsStore';
import { createThumbsBootTimer, thumbsBootLog } from './thumbsBootstrapDebug';

/**
 * @param {object} params
 * @param {() => Promise<void>} params.loadMetadata — must finish before UI leaves syncing
 * @param {object} params.client — TDLib client
 * @param {number} params.chatId
 */
export async function runChatStorageBootstrap({ loadMetadata, client, chatId }) {
  if (!client || !chatId || typeof loadMetadata !== 'function') {
    return { posterCount: 0 };
  }

  loadSqlModule().catch((error) => {
    console.warn('sql.js preload failed (will retry with thumbs load):', error);
  });

  const metadataDone = createThumbsBootTimer('chatBootstrap-metadata');
  await loadMetadata();
  metadataDone({ chatId });

  // Per-folder poster warm happens in FileExplorer; avoid reading all 851 blobs before drive paint.
  thumbsBootLog('chatBootstrap-thumbs-start', {
    chatId,
    background: true,
    deferredAfterMetadata: true,
  });
  const thumbsDone = createThumbsBootTimer('chatBootstrap-thumbs');
  const startThumbs = () => {
    ensureTelegramThumbsStore(client, chatId)
      .then((result) => {
        thumbsDone({ posterCount: result.posterCount, chatId, background: true });
      })
      .catch((error) => {
        thumbsDone({ chatId, error: error?.message || String(error), background: true });
        console.warn('Background thumbs bootstrap failed:', error);
      });
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(startThumbs, { timeout: 4000 });
  } else {
    setTimeout(startThumbs, 250);
  }

  return { posterCount: 0, background: true };
}