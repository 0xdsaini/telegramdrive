/**
 * Persistent cache of generated auto-captions, one record per video.
 * Stored in its own IndexedDB database (browser-only, never uploaded).
 *
 * Record: { cues: [{start,end,text}], complete: boolean, updatedAt: number }
 *   complete=true  -> the whole video was transcribed; serve from cache, no recognizer.
 *   complete=false -> partial; cached cues are shown and recognition resumes.
 */

const DB_NAME = 'telegramdrive-auto-captions';
const DB_VERSION = 1;
const STORE = 'captions';

/** @type {Promise<IDBDatabase>|null} */
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
      req.onsuccess = () => resolve(req.result);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE);
        }
      };
    });
  }
  return dbPromise;
}

function run(mode, fn) {
  return openDb().then(
    (db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }),
  );
}

/** @returns {Promise<{cues: Array, complete: boolean}|null>} */
export function loadCachedCaptions(key) {
  if (!key || typeof indexedDB === 'undefined') return Promise.resolve(null);
  return run('readonly', (store) => store.get(key))
    .then((record) => (record && Array.isArray(record.cues) ? record : null))
    .catch(() => null);
}

/** Writes the full cue list for a video. Failures are ignored (cache is best-effort). */
export function saveCachedCaptions(key, cues, complete) {
  if (!key || typeof indexedDB === 'undefined') return Promise.resolve();
  const record = { cues, complete: !!complete, updatedAt: Date.now() };
  return run('readwrite', (store) => store.put(record, key)).catch(() => {});
}
