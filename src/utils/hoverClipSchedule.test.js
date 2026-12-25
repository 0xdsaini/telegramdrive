import { getHoverClipWindows, nextHoverClipIndex } from './hoverClipSchedule';

describe('getHoverClipWindows', () => {
  test('uses 20/40/60/80% starts with 3 s clips on a long video', () => {
    expect(getHoverClipWindows(100)).toEqual([
      { start: 20, end: 23 },
      { start: 40, end: 43 },
      { start: 60, end: 63 },
      { start: 80, end: 83 },
    ]);
  });

  test('clamps the clip end to the duration', () => {
    const windows = getHoverClipWindows(10);
    expect(windows[windows.length - 1]).toEqual({ start: 8, end: 10 });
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
