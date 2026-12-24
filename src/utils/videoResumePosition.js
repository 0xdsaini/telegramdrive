const STORAGE_PREFIX = 'td-video-resume:';
const EXPIRY_MS = 3 * 24 * 60 * 60 * 1000;
/** Start this many seconds before the saved point so the viewer keeps some context. */
export const RESUME_REWIND_SEC = 2;
/** Don't bother remembering positions this close to the start. */
const MIN_SAVE_SEC = 5;
/** Treat the video as finished (forget position) when this close to the end. */
const FINISHED_TAIL_SEC = 10;

/** Fired on window whenever a saved position is written or cleared. detail: { chatId, messageId } */
export const RESUME_UPDATED_EVENT = 'td-video-resume-updated';

function storageKey(chatId, messageId) {
  return `${STORAGE_PREFIX}${chatId}:${messageId}`;
}

function notifyResumeUpdated(chatId, messageId) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(RESUME_UPDATED_EVENT, { detail: { chatId, messageId } }));
}

/** Drop expired entries so localStorage doesn't grow forever. */
function pruneExpired() {
  try {
    const now = Date.now();
    const stale = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(STORAGE_PREFIX)) continue;
      try {
        const entry = JSON.parse(localStorage.getItem(key));
        if (!entry || now - entry.savedAt > EXPIRY_MS) stale.push(key);
      } catch {
        stale.push(key);
      }
    }
    stale.forEach((key) => localStorage.removeItem(key));
  } catch {
    // ignore
  }
}

/**
 * Remember where playback was for a message. Positions near the start or
 * near the end are cleared instead.
 */
export function saveResumePosition(chatId, messageId, seconds, duration) {
  if (chatId == null || messageId == null || !Number.isFinite(seconds)) return;
  try {
    const finished =
      Number.isFinite(duration) && duration > 0 && seconds >= duration - FINISHED_TAIL_SEC;
    if (seconds < MIN_SAVE_SEC || finished) {
      localStorage.removeItem(storageKey(chatId, messageId));
    } else {
      localStorage.setItem(
        storageKey(chatId, messageId),
        JSON.stringify({
          t: seconds,
          d: Number.isFinite(duration) && duration > 0 ? duration : null,
          savedAt: Date.now(),
        }),
      );
      pruneExpired();
    }
  } catch {
    // ignore (quota / private mode)
  }
  notifyResumeUpdated(chatId, messageId);
}

/** @returns {{ t: number, d: number | null } | null} saved position and duration, or null */
export function readResumeEntry(chatId, messageId) {
  if (chatId == null || messageId == null) return null;
  try {
    const key = storageKey(chatId, messageId);
    const entry = JSON.parse(localStorage.getItem(key));
    if (!entry || !Number.isFinite(entry.t) || Date.now() - entry.savedAt > EXPIRY_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return { t: entry.t, d: Number.isFinite(entry.d) ? entry.d : null };
  } catch {
    return null;
  }
}

/** @returns {number | null} saved position in seconds, or null if none / expired */
export function readResumePosition(chatId, messageId) {
  return readResumeEntry(chatId, messageId)?.t ?? null;
}

/** Position to actually seek to, with a small rewind buffer. */
export function getResumeStartTime(savedSeconds) {
  if (savedSeconds == null) return 0;
  return Math.max(0, savedSeconds - RESUME_REWIND_SEC);
}
