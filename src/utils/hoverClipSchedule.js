import hoverClipConfig from '../config/hoverClipConfig.json';

/**
 * Hover preview clip pattern, loaded from src/config/hoverClipConfig.json.
 * Each point starts at `pct` of the video's duration, plus an optional `plusSec`.
 */
export const HOVER_CLIP_POINTS = hoverClipConfig.points;
export const HOVER_CLIP_LENGTH_SEC = hoverClipConfig.clipLengthSec;
/** Base pct in config that is shifted to a fresh random start for each preview. */
const BASE_ANCHOR_PCT = 0.013;
/** Seven equidistant start anchors from 1.3% to 4.3% inclusive (0.5% steps). */
export const HOVER_START_PCTS = [
  0.013,
  0.018,
  0.023,
  0.028,
  0.033,
  0.038,
  0.043,
];

/** Round to milliseconds so float noise doesn't leak into clip times. */
const roundSec = (sec) => Math.round(sec * 1000) / 1000;

/** Move up to the next discrete start anchor, wrapping back to 1.3%. */
export function nextHoverStartPct(currentPct) {
  const index = HOVER_START_PCTS.findIndex(
    (pct) => Math.abs(pct - currentPct) < 1e-6,
  );
  if (index === -1) {
    return HOVER_START_PCTS.find((pct) => pct > currentPct) ?? HOVER_START_PCTS[0];
  }
  return HOVER_START_PCTS[(index + 1) % HOVER_START_PCTS.length];
}

/**
 * Build the clip windows for a video of the given duration.
 * The 1.3% base anchor uses the fixed/default start unless `anchorPct` is passed.
 * Clips that would start past the end are dropped; the last kept clip is clamped to the end.
 * @returns {{ start: number, end: number }[]}
 */
export function getHoverClipWindows(durationSec, {
  points = HOVER_CLIP_POINTS,
  clipLength = HOVER_CLIP_LENGTH_SEC,
  anchorPct = HOVER_START_PCTS[0],
} = {}) {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return [];
  }
  const baseAnchorPct = Number.isFinite(anchorPct)
    ? anchorPct
    : HOVER_START_PCTS[0];
  return points
    .map(({ pct, plusSec = 0 }) => {
      const effectivePct = pct === BASE_ANCHOR_PCT ? baseAnchorPct : pct;
      return roundSec(roundSec(durationSec * effectivePct) + plusSec);
    })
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
