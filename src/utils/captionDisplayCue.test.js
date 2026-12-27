import { CAPTION_LINGER_SECONDS, findCaptionCueForTime } from './captionDisplayCue';

const cues = [
  { startTime: 1, endTime: 1.3, text: 'short' },
  { startTime: 5, endTime: 7, text: 'long' },
];

describe('findCaptionCueForTime', () => {
  it('returns null with no cues or invalid time', () => {
    expect(findCaptionCueForTime([], 2)).toBeNull();
    expect(findCaptionCueForTime(cues, NaN)).toBeNull();
  });

  it('returns the active cue', () => {
    expect(findCaptionCueForTime(cues, 6).text).toBe('long');
  });

  it('holds a just-ended cue for the linger window', () => {
    expect(findCaptionCueForTime(cues, 1.3 + CAPTION_LINGER_SECONDS - 0.1).text).toBe('short');
  });

  it('hides the cue after the linger window', () => {
    expect(findCaptionCueForTime(cues, 1.3 + CAPTION_LINGER_SECONDS + 0.1)).toBeNull();
  });

  it('does not depend on cue order', () => {
    const reversed = [...cues].reverse();
    expect(findCaptionCueForTime(reversed, 6).text).toBe('long');
    expect(findCaptionCueForTime(reversed, 2).text).toBe('short');
  });
});
