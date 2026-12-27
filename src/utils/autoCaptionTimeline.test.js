import { downsampleTo } from './autoCaptionEngine';
import {
  advanceFedClock,
  createCaptionClock,
  fedTimeToVideoTime,
  recordFedChunk,
  resultToCaptionCues,
  wrapCaptionText,
} from './autoCaptionTimeline';

describe('autoCaptionTimeline', () => {
  it('maps fed time to video time using anchors', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 10);
    advanceFedClock(clock, 16000, 16000); // 1s fed
    recordFedChunk(clock, 10.5); // video jumped (pause/seek) at fed=1
    advanceFedClock(clock, 8000, 16000);

    expect(fedTimeToVideoTime(clock, 0.5)).toBeCloseTo(10.5);
    expect(fedTimeToVideoTime(clock, 1.25)).toBeCloseTo(10.75);
  });

  it('returns null before the first anchor', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 5);
    expect(fedTimeToVideoTime(clock, -1)).toBeNull();
  });

  it('builds a phrase cue from word timestamps', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 3);
    const cues = resultToCaptionCues(
      {
        result: [
          { word: 'hello', start: 0.2, end: 0.6 },
          { word: 'world', start: 0.7, end: 1.1 },
        ],
      },
      clock,
    );
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('hello world');
    expect(cues[0].start).toBeCloseTo(3.2);
    expect(cues[0].end).toBeCloseTo(4.1);
  });

  it('splits continuous speech into phrases at pauses', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 0);
    const cues = resultToCaptionCues(
      {
        result: [
          { word: 'one', start: 0, end: 0.3 },
          { word: 'two', start: 0.35, end: 0.6 },
          { word: 'three', start: 2.0, end: 2.4 }, // 1.4s pause
        ],
      },
      clock,
    );
    expect(cues.map((c) => c.text)).toEqual(['one two', 'three']);
  });

  it('caps phrase duration while speech continues', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 0);
    const words = Array.from({ length: 20 }, (_, i) => ({
      word: 'w',
      start: i * 0.5,
      end: i * 0.5 + 0.4,
    }));
    const cues = resultToCaptionCues({ result: words }, clock);
    expect(cues.length).toBeGreaterThan(1);
    cues.forEach((c) => expect(c.end - c.start).toBeLessThanOrEqual(4.2));
  });

  it('keeps each cue within two lines', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 0);
    const words = Array.from({ length: 30 }, (_, i) => ({
      word: 'abcdefg',
      start: i * 0.2,
      end: i * 0.2 + 0.15,
    }));
    const cues = resultToCaptionCues({ result: words }, clock);
    cues.forEach((c) => {
      const lines = c.text.split('\n');
      expect(lines.length).toBeLessThanOrEqual(2);
      lines.forEach((l) => expect(l.length).toBeLessThanOrEqual(38));
    });
  });

  it('wraps long text into two balanced lines', () => {
    expect(wrapCaptionText('short line')).toBe('short line');
    expect(wrapCaptionText('aaaa bbbb cccc dddd eeee ffff gggg hhhh iiii jjjj kkkk llll mmmm nnnn oooo pppp qqqq', 40)).toBeNull();
    expect(wrapCaptionText('aaaa bbbb cccc dddd eeee ffff gggg hhhh iiii jjjj kkkk llll mmmm nnnn oooo pppp', 40))
      .toMatch(/^[^\n]+\n[^\n]+$/);
  });

  it('ignores empty results', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 0);
    expect(resultToCaptionCues({ result: [] }, clock)).toEqual([]);
    expect(resultToCaptionCues(undefined, clock)).toEqual([]);
  });
});

describe('downsampleTo', () => {
  it('reduces 48k to 16k by averaging groups of three', () => {
    const input = Float32Array.from([1, 1, 1, 0, 0, 0, -1, -1, -1]);
    expect(Array.from(downsampleTo(input, 48000, 16000))).toEqual([1, 0, -1]);
  });

  it('passes through when rates match', () => {
    const input = Float32Array.from([0.5, 0.25]);
    expect(downsampleTo(input, 16000, 16000)).toBe(input);
  });
});
