/** Hover preview: play a 3 s clip at each of these positions of the video, then repeat. */
export const HOVER_CLIP_FRACTIONS = [0.2, 0.4, 0.6, 0.8];
export const HOVER_CLIP_LENGTH_SEC = 3;

/**
 * Build the clip windows for a video of the given duration.
 * Clips that would start past the end are dropped; the last clip is clamped to the end.
 * @returns {{ start: number, end: number }[]}
 */
export function getHoverClipWindows(durationSec, {
  fractions = HOVER_CLIP_FRACTIONS,
  clipLength = HOVER_CLIP_LENGTH_SEC,
} = {}) {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return [];
  }
  return fractions
    .map((f) => durationSec * f)
    .filter((start) => start < durationSec)
    .map((start) => ({
      start,
      end: Math.min(start + clipLength, durationSec),
    }));
}

/** Index of the next clip in the cycle (wraps around). */
export function nextHoverClipIndex(current, count) {
  if (count <= 0) return 0;
  return (current + 1) % count;
}
