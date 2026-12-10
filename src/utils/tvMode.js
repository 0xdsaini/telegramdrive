/**
 * Android TV / leanback WebView: browse + stream only (QR login, D-pad nav).
 */

const TV_STORAGE_KEY = 'tg-drive-tv';

export function isTvMode() {
  if (typeof window === 'undefined') {
    return false;
  }
  if (window.TelegramDriveTV === true) {
    return true;
  }
  try {
    if (localStorage.getItem(TV_STORAGE_KEY) === '1') {
      return true;
    }
  } catch {
    // ignore
  }
  try {
    if (new URLSearchParams(window.location.search).get('tv') === '1') {
      return true;
    }
  } catch {
    // ignore
  }
  const ua = navigator.userAgent || '';
  if (/Android TV|GoogleTV|AFTB|AFTM|AFTT|AFTS|BRAVIA|Tizen.*SMART-TV|HbbTV/i.test(ua)) {
    return true;
  }
  return false;
}

/** Call once on boot when ?tv=1 or native shell sets TelegramDriveTV. */
export function persistTvMode() {
  if (!isTvMode()) {
    return;
  }
  try {
    localStorage.setItem(TV_STORAGE_KEY, '1');
  } catch {
    // ignore
  }
}

/** Explorer: show D-pad selection chrome (not only fine-pointer desktop). */
export function useExplorerKeyboardChrome() {
  return isTvMode();
}

const TV_SHELL_ALLOWED = new Set(['/assets/', '/assets/index.html']);

/**
 * WebView treats path changes like real navigations. Reset fake file URLs
 * (e.g. /assets/Folder/video.mkv) back to the stable TV shell entry.
 * @returns {boolean} true if a redirect was applied
 */
export function stabilizeTvShellUrl() {
  if (!isTvMode() || typeof window === 'undefined') {
    return false;
  }
  const { pathname, search, hash } = window.location;
  if (!pathname.startsWith('/assets')) {
    return false;
  }
  if (TV_SHELL_ALLOWED.has(pathname)) {
    return false;
  }
  const nextSearch = search && search.includes('tv=1') ? search : '?tv=1';
  try {
    window.history.replaceState(
      { tgExplorer: true },
      '',
      `/assets/index.html${nextSearch}${hash}`,
    );
    return true;
  } catch {
    return false;
  }
}