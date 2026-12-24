import {
  getResumeStartTime,
  readResumePosition,
  saveResumePosition,
} from './videoResumePosition';

describe('videoResumePosition', () => {
  beforeEach(() => localStorage.clear());

  it('saves and reads back a position per chat+message', () => {
    saveResumePosition(-100, 42, 123.4, 3600);
    expect(readResumePosition(-100, 42)).toBe(123.4);
    expect(readResumePosition(-100, 43)).toBeNull();
  });

  it('does not save very early positions', () => {
    saveResumePosition(-100, 42, 2, 3600);
    expect(readResumePosition(-100, 42)).toBeNull();
  });

  it('clears the entry when the video is finished', () => {
    saveResumePosition(-100, 42, 500, 600);
    saveResumePosition(-100, 42, 595, 600);
    expect(readResumePosition(-100, 42)).toBeNull();
  });

  it('expires after 3 days', () => {
    saveResumePosition(-100, 42, 300, 3600);
    const raw = JSON.parse(localStorage.getItem('td-video-resume:-100:42'));
    raw.savedAt -= 4 * 24 * 60 * 60 * 1000;
    localStorage.setItem('td-video-resume:-100:42', JSON.stringify(raw));
    expect(readResumePosition(-100, 42)).toBeNull();
  });

  it('rewinds 2 seconds and never goes negative', () => {
    expect(getResumeStartTime(100)).toBe(98);
    expect(getResumeStartTime(1)).toBe(0);
    expect(getResumeStartTime(null)).toBe(0);
  });
});
