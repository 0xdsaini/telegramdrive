import { getHoverClipWindows, nextHoverClipIndex } from './hoverClipSchedule';

describe('getHoverClipWindows', () => {
  test('plays 2.3%, 16%, 2.3%+3s, 32%, 2.3%+6s, ... in order with 3 s clips', () => {
    expect(getHoverClipWindows(100)).toEqual([
      { start: 2.3, end: 5.3 },
      { start: 16, end: 19 },
      { start: 5.3, end: 8.3 },
      { start: 32, end: 35 },
      { start: 8.3, end: 11.3 },
      { start: 64, end: 67 },
      { start: 11.3, end: 14.3 },
      { start: 80, end: 83 },
      { start: 14.3, end: 17.3 },
      { start: 99, end: 100 },
      { start: 17.3, end: 20.3 },
      { start: 20.3, end: 23.3 },
    ]);
  });

  test('drops clips that start past the end and clamps the last kept clip', () => {
    const windows = getHoverClipWindows(10);
    const last = windows[windows.length - 1];
    expect(last.start).toBeCloseTo(9.9);
    expect(last.end).toBe(10);
    expect(windows.every((w) => w.start < 10)).toBe(true);
  });

  test('returns nothing for unknown or zero duration', () => {
    expect(getHoverClipWindows(null)).toEqual([]);
    expect(getHoverClipWindows(0)).toEqual([]);
    expect(getHoverClipWindows(NaN)).toEqual([]);
  });
});

describe('nextHoverClipIndex', () => {
  test('cycles through clips and wraps', () => {
    expect(nextHoverClipIndex(0, 4)).toBe(1);
    expect(nextHoverClipIndex(3, 4)).toBe(0);
  });

  test('is safe with no clips', () => {
    expect(nextHoverClipIndex(0, 0)).toBe(0);
  });
});
