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