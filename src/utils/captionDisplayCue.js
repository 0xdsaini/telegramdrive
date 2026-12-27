/**
 * Picks the auto-caption cue to show at `time`.
 *
 * Recognizer cues end at the last spoken word, so they can be a fraction of a
 * second long. Holding the most recent cue for `linger` seconds after it ends
 * keeps short phrases readable instead of flickering off.
 *
 * Cues need not be sorted. Returns null when nothing should be shown.
 */
export const CAPTION_LINGER_SECONDS = 1.2;

export function findCaptionCueForTime(cues, time, linger = CAPTION_LINGER_SECONDS) {
  if (!cues?.length || !Number.isFinite(time)) return null;

  let latest = null;
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (!(cue.startTime <= time)) continue;
    if (!latest || cue.startTime >= latest.startTime) latest = cue;
  }
  if (!latest) return null;
  if (time < latest.endTime) return latest;
  return time - latest.endTime < linger ? latest : null;
}
