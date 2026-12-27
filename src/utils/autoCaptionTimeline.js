/**
 * Maps Vosk word timestamps (seconds of audio fed to the recognizer)
 * onto video playback time.
 *
 * Audio is only fed while the video plays, so "fed time" skips pauses.
 * Each fed chunk records the video time it started at; a word's fed-time
 * is then looked up against those anchors. Seeks show up as new anchors.
 */

export const CLOCK_MAX_ANCHORS = 512;

export function createCaptionClock() {
  return { fedSeconds: 0, anchors: [] };
}

/** Call before feeding a chunk, with the video time it corresponds to. */
export function recordFedChunk(clock, videoTime) {
  clock.anchors.push({ fed: clock.fedSeconds, video: videoTime });
  if (clock.anchors.length > CLOCK_MAX_ANCHORS) {
    clock.anchors.splice(0, clock.anchors.length - CLOCK_MAX_ANCHORS);
  }
}

/** Call after feeding a chunk of `sampleCount` samples at `sampleRate`. */
export function advanceFedClock(clock, sampleCount, sampleRate) {
  if (sampleRate > 0) clock.fedSeconds += sampleCount / sampleRate;
}

/** @returns {number|null} video time for a fed-time offset, or null if unknown */
export function fedTimeToVideoTime(clock, fedTime) {
  const anchors = clock.anchors;
  if (!anchors.length || !Number.isFinite(fedTime)) return null;
  let lo = 0;
  let hi = anchors.length - 1;
  if (fedTime < anchors[0].fed) return null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (anchors[mid].fed <= fedTime) lo = mid;
    else hi = mid - 1;
  }
  const anchor = anchors[lo];
  return anchor.video + (fedTime - anchor.fed);
}

/**
 * Turns a Vosk final result into a timed cue.
 * @returns {{start:number,end:number,text:string}|null}
 */
export function resultToCaptionCue(result, clock) {
  const text = typeof result?.text === 'string' ? result.text.trim() : '';
  const words = Array.isArray(result?.result) ? result.result : [];
  if (!text || !words.length) return null;

  const start = fedTimeToVideoTime(clock, words[0].start);
  const end = fedTimeToVideoTime(clock, words[words.length - 1].end);
  if (start == null || end == null) return null;

  const safeEnd = Math.max(end, start + 0.2);
  return { start, end: safeEnd, text };
}
