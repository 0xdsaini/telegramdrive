const DB_NAME = 'gramsafe-thumbnails';
const DB_VERSION = 1;
const STORE = 'posters';

/** @type {Promise<IDBDatabase>|null} */
let dbPromise = null;

/** @type {Map<string, { blob: Blob, durationSec: number|null, source: string }>} */
const sessionPosterCache = new Map();

function cacheKey(chatId, messageId) {
  return `${chatId}:${messageId}`;
}

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
      req.onsuccess = () => resolve(req.result);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'key' });
          store.createIndex('accessedAt', 'accessedAt', { unique: false });
        }
      };
    });
  }
  return dbPromise;
}

function withStore(mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const store = tx.objectStore(STORE);
        let innerResult;
        tx.oncomplete = () => resolve(innerResult);
        tx.onerror = () => reject(tx.error);
        Promise.resolve(fn(store, tx))
          .then((r) => {
            innerResult = r;
          })
          .catch(reject);
      }),
  );
}

/**
 * Prime session cache for visible folder videos only (one IDB transaction).
 */
export async function warmPosterSessionCacheForMessageIds(chatId, messageIds) {
  const ids = [
    ...new Set(
      (messageIds ?? [])
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id) && id > 0),
    ),
  ];
  if (!ids.length) {
    return { loaded: 0, requested: 0 };
  }

  let loaded = 0;
  await withStore('readonly', async (store) => {
    for (const messageId of ids) {
      const key = cacheKey(chatId, messageId);
      if (sessionPosterCache.has(key)) {
        loaded += 1;
        continue;
      }
      const record = await new Promise((resolve, reject) => {
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      if (record?.blob) {
        sessionPosterCache.set(key, {
          blob: record.blob,
          durationSec: record.durationSec ?? null,
          source: record.source || 'cache',
        });
        loaded += 1;
      }
    }
  });
  return { loaded, requested: ids.length };
}

export async function countIndexedDbPostersForChat(chatId) {
  const prefix = `${chatId}:`;
  return withStore('readonly', (store) =>
    new Promise((resolve, reject) => {
      let count = 0;
      const req = store.openCursor();
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (!cursor) {
          resolve(count);
          return;
        }
        if (cursor.value?.key?.startsWith(prefix) && cursor.value.blob) {
          count += 1;
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    }),
  );
}

/**
 * @returns {Promise<{ blob: Blob, durationSec: number|null, source: string }|null>}
 */
export async function getCachedPoster(chatId, messageId) {
  const key = cacheKey(chatId, messageId);

  const mem = sessionPosterCache.get(key);
  if (mem?.blob) {
    return mem;
  }

  const record = await withStore('readonly', (store) =>
    new Promise((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    }),
  );

  if (record?.blob) {
    const hit = {
      blob: record.blob,
      durationSec: record.durationSec ?? null,
      source: record.source || 'cache',
    };
    sessionPosterCache.set(key, hit);
    return hit;
  }

  const client = typeof window !== 'undefined' ? window.tdClient : null;
  if (client) {
    const { ensureTelegramThumbsStore, getPosterFromThumbsDb, isThumbsStoreReady } =
      await import('./telegramThumbsStore');
    if (!isThumbsStoreReady(chatId)) {
      await ensureTelegramThumbsStore(client, chatId);
    }
    const fromThumbsDb = await getPosterFromThumbsDb(client, chatId, messageId);
    if (fromThumbsDb?.blob) {
      await setCachedPoster(chatId, messageId, fromThumbsDb.blob, {
        durationSec: fromThumbsDb.durationSec,
        source: fromThumbsDb.source,
        skipTelegram: true,
        overwrite: true,
      });
      return {
        blob: fromThumbsDb.blob,
        durationSec: fromThumbsDb.durationSec ?? null,
        source: fromThumbsDb.source || 'thumbs-db',
      };
    }
  }

  return null;
}

export async function listIndexedDbPostersForChat(chatId) {
  const prefix = `${chatId}:`;
  return withStore('readonly', (store) =>
    new Promise((resolve, reject) => {
      const out = [];
      const req = store.openCursor();
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (!cursor) {
          resolve(out);
          return;
        }
        const row = cursor.value;
        if (row?.key?.startsWith(prefix) && row.blob) {
          const messageId = parseInt(row.key.slice(prefix.length), 10);
          if (!Number.isNaN(messageId)) {
            out.push({
              messageId,
              blob: row.blob,
              durationSec: row.durationSec ?? null,
              source: row.source || 'cache',
            });
          }
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    }),
  );
}

/**
 * When Telegram thumbs.db wins (newer), copy all posters into browser IndexedDB.
 */
const HYDRATE_BATCH_SIZE = 24;

export async function hydrateIndexedDbFromSqliteThumbs(
  chatId,
  sqliteDb,
  { overwrite = true } = {},
) {
  const { getPosterRow, listPosterKeys } = await import('./thumbsDbSql');
  const keys = listPosterKeys(sqliteDb).filter((k) => k.chatId === chatId);
  for (let i = 0; i < keys.length; i += HYDRATE_BATCH_SIZE) {
    const batch = keys.slice(i, i + HYDRATE_BATCH_SIZE);
    await Promise.all(
      batch.map(async ({ chatId: cId, messageId }) => {
        const row = getPosterRow(sqliteDb, cId, messageId);
        if (!row?.blob) {
          return;
        }
        await setCachedPoster(cId, messageId, row.blob, {
          durationSec: row.durationSec,
          source: row.source,
          skipTelegram: true,
          overwrite,
        });
        sessionPosterCache.set(cacheKey(cId, messageId), {
          blob: row.blob,
          durationSec: row.durationSec ?? null,
          source: row.source || 'thumbs-db',
        });
      }),
    );
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
}

export async function deleteCachedPoster(chatId, messageId) {
  const key = cacheKey(chatId, messageId);
  sessionPosterCache.delete(key);
  await withStore('readwrite', (store) => {
    store.delete(key);
  });
}

export async function setCachedPoster(
  chatId,
  messageId,
  blob,
  {
    durationSec = null,
    source = 'tdlib',
    skipTelegram = false,
    overwrite = false,
  } = {},
) {
  const key = cacheKey(chatId, messageId);
  const now = Date.now();

  let wrote = false;

  await withStore('readwrite', async (store) => {
    const existing = await new Promise((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    if (existing?.blob && !overwrite) {
      return;
    }

    store.put({
      key,
      blob,
      durationSec,
      source,
      accessedAt: now,
      createdAt: existing?.createdAt ?? now,
    });
    wrote = true;
  });

  if (wrote) {
    sessionPosterCache.set(key, {
      blob,
      durationSec,
      source: source || 'cache',
    });
  }

  if (!skipTelegram && wrote) {
    const client = typeof window !== 'undefined' ? window.tdClient : null;
    if (client) {
      try {
        const { setPosterInThumbsDb } = await import('./telegramThumbsStore');
        await setPosterInThumbsDb(client, chatId, messageId, blob, {
          durationSec,
          source,
        });
      } catch (error) {
        console.warn('Failed to persist poster to thumbs.db:', error);
      }
    }
  }
}