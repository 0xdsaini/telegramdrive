import {
  advanceFedClock,
  createCaptionClock,
  recordFedChunk,
  resultToCaptionCues,
} from './autoCaptionTimeline';

const RECOGNIZER_SAMPLE_RATE = 16000;
const PROCESSOR_BUFFER_SIZE = 4096;

/**
 * Box-average downsample to the recognizer rate. Vosk's worker recreates the
 * recognizer whenever a chunk's sampleRate differs, so audio must already be 16 kHz.
 */
export function downsampleTo(input, inputRate, outputRate = RECOGNIZER_SAMPLE_RATE) {
  if (inputRate === outputRate) return input;
  const ratio = inputRate / outputRate;
  const outLength = Math.floor(input.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const from = Math.floor(i * ratio);
    const to = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j += 1) sum += input[j];
    out[i] = to > from ? sum / (to - from) : 0;
  }
  return out;
}

// One AudioContext per <video>: createMediaElementSource can only be called
// once per element, and the graph must stay alive so playback stays audible.
const audioGraphByVideo = new WeakMap();

/**
 * Routes the video's audio through a Web Audio graph (transparent to the user).
 * Must run inside a user gesture the first time, or the context may stay suspended.
 */
export function prepareCaptionAudioGraph(video) {
  let graph = audioGraphByVideo.get(video);
  if (!graph) {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) throw new Error('Web Audio is not supported in this browser');
    const ctx = new AudioContextCtor();
    const source = ctx.createMediaElementSource(video);
    source.connect(ctx.destination);
    graph = { ctx, source };
    audioGraphByVideo.set(video, graph);
  }
  if (graph.ctx.state === 'suspended') {
    graph.ctx.resume().catch(() => {});
  }
  return graph;
}

/**
 * Feeds the video's audio to a Vosk recognizer while the video plays.
 * Calls onCue({start,end,text}) with times in video time.
 * @returns {{stop: () => void}}
 */
export function startCaptionRecognition({ video, model, onCue, onPartial = () => {} }) {
  const { ctx, source } = prepareCaptionAudioGraph(video);
  const recognizer = new model.KaldiRecognizer(RECOGNIZER_SAMPLE_RATE);
  recognizer.setWords(true);

  const clock = createCaptionClock();
  let stopped = false;

  recognizer.on('result', (message) => {
    if (stopped) return;
    for (const cue of resultToCaptionCues(message?.result, clock)) onCue(cue);
  });
  recognizer.on('partialresult', (message) => {
    if (stopped) return;
    onPartial(typeof message?.result?.partial === 'string' ? message.result.partial : '');
  });

  const processor = ctx.createScriptProcessor(PROCESSOR_BUFFER_SIZE, 1, 1);
  processor.onaudioprocess = (event) => {
    if (stopped || video.paused || video.ended) return;
    const pcm = downsampleTo(event.inputBuffer.getChannelData(0), ctx.sampleRate);
    if (!pcm.length) return;
    recordFedChunk(clock, video.currentTime);
    try {
      recognizer.acceptWaveformFloat(pcm, RECOGNIZER_SAMPLE_RATE);
    } catch (error) {
      console.error('Caption audio feed failed', error);
      return;
    }
    advanceFedClock(clock, pcm.length, RECOGNIZER_SAMPLE_RATE);
  };
  // Some browsers only fire onaudioprocess when the node is connected onward.
  // Output stays silent because the callback never writes to outputBuffer.
  source.connect(processor);
  processor.connect(ctx.destination);

  return {
    /** Emits any phrase still buffered in the recognizer (call at end of video). */
    finish() {
      if (stopped) return;
      try {
        recognizer.retrieveFinalResult();
      } catch {
        // model may have been terminated
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      processor.onaudioprocess = null;
      try {
        source.disconnect(processor);
        processor.disconnect();
      } catch {
        // already disconnected
      }
      try {
        recognizer.remove();
      } catch {
        // model may have been terminated
      }
    },
  };
}
