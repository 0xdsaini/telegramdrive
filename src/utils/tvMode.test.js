import { isTvMode, persistTvMode, stabilizeTvShellUrl } from './tvMode';

describe('tvMode', () => {
  const original = window.TelegramDriveTV;

  afterEach(() => {
    window.TelegramDriveTV = original;
    localStorage.removeItem('tg-drive-tv');
    window.history.replaceState({}, '', '/');
  });

  it('detects native shell flag', () => {
    window.TelegramDriveTV = true;
    expect(isTvMode()).toBe(true);
  });

  it('detects ?tv=1 query', () => {
    window.history.replaceState({}, '', '/?tv=1');
    expect(isTvMode()).toBe(true);
    persistTvMode();
    expect(localStorage.getItem('tg-drive-tv')).toBe('1');
  });

  it('stabilizeTvShellUrl resets fake file paths under /assets', () => {
    window.TelegramDriveTV = true;
    window.history.replaceState({}, '', '/assets/Movies/clip.mkv?tv=1');
    expect(stabilizeTvShellUrl()).toBe(true);
    expect(window.location.pathname).toBe('/assets/index.html');
    expect(window.location.search).toBe('?tv=1');
  });
});