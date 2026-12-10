import { isTvMode, persistTvMode } from './tvMode';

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
});