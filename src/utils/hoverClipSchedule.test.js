import {
  HOVER_END_PCTS,
  HOVER_START_PCTS,
  getHoverClipWindows,
  nextHoverClipIndex,
  nextHoverEndPct,
  nextHoverStartPct,
} from './hoverClipSchedule';

describe('HOVER_START_PCTS', () => {
  test('uses 7 equidistant anchors from 1.3% to 4.3% inclusive', () => {
    expect(HOVER_START_PCTS).toEqual([
      0.013,
      0.018,
      0.023,
      0.028,
      0.033,
      0.038,
      0.043,
    ]);
  });
});

describe('nextHoverStartPct', () => {
  test('moves up through the discrete anchors and wraps', () => {
    expect(nextHoverStartPct(0.013)).toBe(0.018);
    expect(nextHoverStartPct(0.038)).toBe(0.043);
    expect(nextHoverStartPct(0.043)).toBe(0.013);
  });
});

describe('HOVER_END_PCTS', () => {
  test('walks 99% down to 86% in the configured order', () => {
    expect(HOVER_END_PCTS).toEqual([
      0.995,
      0.99,
      0.98,
      0.975,
      0.97,
      0.965,
      0.96,
      0.95,
      0.9,
      0.88,
      0.86,
    ]);
  });
});

describe('nextHoverEndPct', () => {
  test('moves down through the discrete anchors and wraps', () => {
    expect(nextHoverEndPct(0.995)).toBe(0.99);
    expect(nextHoverEndPct(0.99)).toBe(0.98);
    expect(nextHoverEndPct(0.98)).toBe(0.975);
    expect(nextHoverEndPct(0.96)).toBe(0.95);
    expect(nextHoverEndPct(0.9)).toBe(0.88);
    expect(nextHoverEndPct(0.86)).toBe(0.995);
  });
});

describe('getHoverClipWindows', () => {
  test('defaults to the fixed 1.3% start and plays configured anchors', () => {
    expect(getHoverClipWindows(100)).toEqual([
      { start: 1.3, end: 4.3 },
      { start: 16, end: 19 },
      { start: 4.3, end: 7.3 },
      { start: 32, end: 35 },
      { start: 7.3, end: 10.3 },
      { start: 64, end: 67 },
      { start: 10.3, end: 13.3 },
      { start: 80, end: 83 },
      { start: 13.3, end: 16.3 },
      { start: 99.5, end: 100 },
      { start: 16.3, end: 19.3 },
      { start: 19.3, end: 22.3 },
    ]);
    expect(getHoverClipWindows(100, { anchorPct: 0.013 })).toEqual([
      { start: 1.3, end: 4.3 },
      { start: 16, end: 19 },
      { start: 4.3, end: 7.3 },
      { start: 32, end: 35 },
      { start: 7.3, end: 10.3 },
      { start: 64, end: 67 },
      { start: 10.3, end: 13.3 },
      { start: 80, end: 83 },
      { start: 13.3, end: 16.3 },
      { start: 99.5, end: 100 },
      { start: 16.3, end: 19.3 },
      { start: 19.3, end: 22.3 },
    ]);
  });

  test('shifts every 1.3%-base clip to the passed start anchor', () => {
    const windows = getHoverClipWindows(100, { anchorPct: 0.043 });
    expect(windows[0]).toEqual({ start: 4.3, end: 7.3 });
    expect(windows[2]).toEqual({ start: 7.3, end: 10.3 });
    expect(windows[4]).toEqual({ start: 10.3, end: 13.3 });
    expect(windows[8]).toEqual({ start: 16.3, end: 19.3 });
  });

  test('keeps 3s increments on the 99% end clips for long videos', () => {
    const starts = getHoverClipWindows(1000, { anchorPct: 0.013 })
      .map((w) => w.start)
      .filter((s) => s >= 950);
    expect(starts).toEqual([995, 998]);
  });

  test('shifts the 99%-base clips to the passed end anchor', () => {
    const windows = getHoverClipWindows(1000, { endPct: 0.98 });
    const endStarts = windows.map((w) => w.start).filter((s) => s >= 900);
    expect(endStarts).toEqual([980, 983, 986]);
  });

  test('drops clips that start past the end and clamps the last kept clip', () => {
    const windows = getHoverClipWindows(10, { anchorPct: 0.013 });
    const last = windows[windows.length - 1];
    expect(last.start).toBeCloseTo(9.95);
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
