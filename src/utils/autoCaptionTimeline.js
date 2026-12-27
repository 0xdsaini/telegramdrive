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
/** Longest caption line, in characters. Keeps each line readable on phones. */
export const CAPTION_LINE_MAX_CHARS = 38;
/** A silence longer than this ends the current phrase (Vosk gives no punctuation). */
export const CAPTION_PHRASE_PAUSE_SECONDS = 0.6;
/** A phrase never stays on screen longer than this while speech continues. */
export const CAPTION_CUE_MAX_SECONDS = 4;

/**
 * Breaks text into at most two lines at the space that keeps the longer line
 * shortest. Returns null when no split keeps both lines within `lineMaxChars`.
 */
export function wrapCaptionText(text, lineMaxChars = CAPTION_LINE_MAX_CHARS) {
  if (text.length <= lineMaxChars) return text;
  let best = -1;
  let bestLongest = Infinity;
  for (let i = text.indexOf(' '); i !== -1; i = text.indexOf(' ', i + 1)) {
    const longest = Math.max(i, text.length - i - 1);
    if (longest < bestLongest) {
      best = i;
      bestLongest = longest;
    }
  }
  if (best === -1 || bestLongest > lineMaxChars) return null;
  return `${text.slice(0, best)}\n${text.slice(best + 1)}`;
}

/**
 * Turns a Vosk final result into timed phrase cues.
 *
 * A final result can be a long run of speech with no punctuation. Words are
 * split into phrases at pauses, at a max on-screen duration, and at a max
 * length (two lines). Each phrase is timed from its own first and last word.
 *
 * @returns {Array<{start:number,end:number,text:string}>}
 */
export function resultToCaptionCues(
  result,
  clock,
  {
    lineMaxChars = CAPTION_LINE_MAX_CHARS,
    pauseSeconds = CAPTION_PHRASE_PAUSE_SECONDS,
    maxSeconds = CAPTION_CUE_MAX_SECONDS,
  } = {},
) {
  const words = Array.isArray(result?.result) ? result.result : [];
  const groups = [];
  let current = null;

  for (const word of words) {
    const text = typeof word?.word === 'string' ? word.word.trim() : '';
    if (!text) continue;
    if (current) {
      const gap = word.start - current.last.end;
      const span = word.end - current.first.start;
      const candidate = wrapCaptionText(`${current.text} ${text}`, lineMaxChars);
      const breaks = (Number.isFinite(gap) && gap > pauseSeconds)
        || (Number.isFinite(span) && span > maxSeconds)
        || candidate === null;
      if (breaks) {
        groups.push(current);
        current = null;
      }
    }
    if (!current) {
      current = { text, first: word, last: word };
    } else {
      current.text = `${current.text} ${text}`;
      current.last = word;
    }
  }
  if (current) groups.push(current);

  const cues = [];
  for (const group of groups) {
    const start = fedTimeToVideoTime(clock, group.first.start);
    const end = fedTimeToVideoTime(clock, group.last.end);
    if (start == null || end == null) continue;
    cues.push({
      start,
      end: Math.max(end, start + 0.2),
      text: wrapCaptionText(group.text, lineMaxChars),
    });
  }
  return cues;
}
