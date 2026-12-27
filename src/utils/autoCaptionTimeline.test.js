import { downsampleTo } from './autoCaptionEngine';
import {
  advanceFedClock,
  createCaptionClock,
  fedTimeToVideoTime,
  recordFedChunk,
  resultToCaptionCue,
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

  it('builds a cue from word timestamps', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 3);
    const cue = resultToCaptionCue(
      {
        text: ' hello world ',
        result: [
          { word: 'hello', start: 0.2, end: 0.6 },
          { word: 'world', start: 0.7, end: 1.1 },
        ],
      },
      clock,
    );
    expect(cue.text).toBe('hello world');
    expect(cue.start).toBeCloseTo(3.2);
    expect(cue.end).toBeCloseTo(4.1);
  });

  it('ignores empty results', () => {
    const clock = createCaptionClock();
    recordFedChunk(clock, 0);
    expect(resultToCaptionCue({ text: '', result: [] }, clock)).toBeNull();
    expect(resultToCaptionCue(undefined, clock)).toBeNull();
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
