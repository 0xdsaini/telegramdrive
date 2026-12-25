import { getAppOriginPathPrefix } from './appBasePath';

const PLAY_MEDIA_PARAM = 'playmedia';
const MESSAGE_ID_PARAM = 'message_id';
const CHAT_PARAM = 'chat';
const CHAT_ID_PARAM = 'chat_id';
const TITLE_PARAM = 'title';
const START_PARAM = 't';

/**
 * Parse `t` (seconds, e.g. `90` or `90.5`). Returns null if absent or invalid.
 * @returns {number | null}
 */
function parseStartSeconds(raw) {
  if (raw == null || raw === '') return null;
  if (!/^\d+(\.\d+)?$/.test(raw.trim())) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/**
 * @param {Location | { search?: string }} loc
 * @returns {{ chatId: number, messageId: number, title?: string, startAt?: number } | null}
 */
export function parsePlayMediaFromLocation(loc = window.location) {
  const search = loc?.search ?? '';
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawMessage = params.get(PLAY_MEDIA_PARAM) ?? params.get(MESSAGE_ID_PARAM);
  const rawChat = params.get(CHAT_PARAM) ?? params.get(CHAT_ID_PARAM);
  if (!rawMessage || !rawChat) {
    return null;
  }
  const messageId = parseInt(String(rawMessage), 10);
  const chatId = parseInt(String(rawChat), 10);
  if (!Number.isFinite(messageId) || !Number.isFinite(chatId)) {
    return null;
  }
  const title = params.get(TITLE_PARAM) || undefined;
  const startAt = parseStartSeconds(params.get(START_PARAM));
  return { chatId, messageId, title, startAt: startAt ?? undefined };
}

/**
 * @param {{ chatId: number, messageId: number, title?: string }} spec
 */
export function buildPlayMediaPageUrl({ chatId, messageId, title }) {
  const prefix = getAppOriginPathPrefix();
  const path = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const url = new URL(path, window.location.origin);
  url.searchParams.set(PLAY_MEDIA_PARAM, String(messageId));
  url.searchParams.set(CHAT_PARAM, String(chatId));
  if (title) {
    url.searchParams.set(TITLE_PARAM, title);
  }
  return `${url.pathname}${url.search}`;
}

export function getAbsolutePlayMediaUrl(spec) {
  const relative = buildPlayMediaPageUrl(spec);
  return new URL(relative, window.location.origin).href;
}

export function openPlayMediaInNewTab(spec) {
  const href = getAbsolutePlayMediaUrl(spec);
  window.open(href, '_blank', 'noopener,noreferrer');
}