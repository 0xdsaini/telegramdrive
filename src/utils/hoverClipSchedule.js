import hoverClipConfig from '../config/hoverClipConfig.json';

/**
 * Hover preview clip pattern, loaded from src/config/hoverClipConfig.json.
 * Each point starts at `pct` of the video's duration, plus an optional `plusSec`.
 */
export const HOVER_CLIP_POINTS = hoverClipConfig.points;
export const HOVER_CLIP_LENGTH_SEC = hoverClipConfig.clipLengthSec;

/** Round to milliseconds so float noise doesn't leak into clip times. */
const roundSec = (sec) => Math.round(sec * 1000) / 1000;

/**
 * Build the clip windows for a video of the given duration.
 * Clips that would start past the end are dropped; the last kept clip is clamped to the end.
 * @returns {{ start: number, end: number }[]}
 */
export function getHoverClipWindows(durationSec, {
  points = HOVER_CLIP_POINTS,
  clipLength = HOVER_CLIP_LENGTH_SEC,
} = {}) {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return [];
  }
  return points
    .map(({ pct, plusSec = 0 }) => roundSec(roundSec(durationSec * pct) + plusSec))
    .filter((start) => start < durationSec)
    .map((start) => ({
      start,
      end: roundSec(Math.min(start + clipLength, durationSec)),
    }));
}

/** Index of the next clip in the cycle (wraps around). */
export function nextHoverClipIndex(current, count) {
  if (count <= 0) return 0;
  return (current + 1) % count;
}
