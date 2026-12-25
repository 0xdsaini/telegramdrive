/**
 * Local-only "where you left off" frames for videos.
 * Stored in their own IndexedDB database so thumbs.db and the default
 * poster cache (thumbnailCache.js) are never touched.
 */

const DB_NAME = 'telegramdrive-resume-frames';
const DB_VERSION = 1;
const STORE = 'frames';

/** Fired on window after a frame is saved or removed. detail: { chatId, messageId } */
export const RESUME_FRAME_UPDATED_EVENT = 'td-resume-frame-updated';

/** @type {Promise<IDBDatabase>|null} */
let dbPromise = null;

function frameKey(chatId, messageId) {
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
          db.createObjectStore(STORE, { keyPath: 'key' });
        }
      };
    });
  }
  return dbPromise;
}

function notifyFrameUpdated(chatId, messageId) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(RESUME_FRAME_UPDATED_EVENT, { detail: { chatId, messageId } }),
  );
}

async function runTx(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    result = fn(store);
  });
}

/** @returns {Promise<Blob|null>} */
export async function getResumeFrame(chatId, messageId) {
  if (chatId == null || messageId == null) return null;
  try {
    let blob = null;
    await runTx('readonly', (store) => {
      const req = store.get(frameKey(chatId, messageId));
      req.onsuccess = () => {
        blob = req.result?.blob ?? null;
      };
    });
    return blob;
  } catch {
    return null;
  }
}

export async function saveResumeFrame(chatId, messageId, blob, seconds) {
  if (chatId == null || messageId == null || !blob) return;
  try {
    await runTx('readwrite', (store) => {
      store.put({ key: frameKey(chatId, messageId), blob, t: seconds, savedAt: Date.now() });
    });
    notifyFrameUpdated(chatId, messageId);
  } catch {
    // ignore (quota / private mode)
  }
}

export async function deleteResumeFrame(chatId, messageId) {
  if (chatId == null || messageId == null) return;
  try {
    await runTx('readwrite', (store) => {
      store.delete(frameKey(chatId, messageId));
    });
    notifyFrameUpdated(chatId, messageId);
  } catch {
    // ignore
  }
}
