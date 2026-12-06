const GRID_AUTOPLAY_STORAGE_KEY = 'td-grid-autoplay-next';

export function readGridAutoplayEnabled() {
  try {
    const raw = localStorage.getItem(GRID_AUTOPLAY_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
  } catch {
    // ignore
  }
  return true;
}

export function writeGridAutoplayEnabled(enabled) {
  try {
    localStorage.setItem(GRID_AUTOPLAY_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}