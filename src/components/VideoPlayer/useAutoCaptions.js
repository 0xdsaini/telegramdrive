import { useEffect, useState } from 'react';
import { appendAutoCaptionCue, loadAutoCaptionsModel } from '../../utils/autoCaptions';
import { prepareCaptionAudioGraph, startCaptionRecognition } from '../../utils/autoCaptionEngine';

const IDLE_STATE = { status: 'idle', cues: [], error: '', partial: '' };

/**
 * Runs Vosk on the video's audio while `enabled` is true.
 * status: 'idle' | 'loading' | 'running' | 'error'
 */
export default function useAutoCaptions({ enabled, videoRef, streamUrl }) {
  const [state, setState] = useState(IDLE_STATE);

  useEffect(() => {
    if (!enabled) {
      setState(IDLE_STATE);
      return undefined;
    }
    const video = videoRef.current;
    if (!video) return undefined;

    let cancelled = false;
    let session = null;
    setState({ status: 'loading', cues: [], error: '', partial: '' });

    try {
      // Create/resume the audio graph while still inside the user gesture.
      prepareCaptionAudioGraph(video);
    } catch (error) {
      setState({ status: 'error', cues: [], error: error.message, partial: '' });
      return undefined;
    }

    loadAutoCaptionsModel()
      .then((model) => {
        if (cancelled) return;
        session = startCaptionRecognition({
          video,
          model,
          onPartial: (partial) => {
            if (cancelled) return;
            setState((prev) => (prev.partial === partial ? prev : { ...prev, partial }));
          },
          onCue: (cue) => {
            if (cancelled) return;
            setState((prev) => ({
              ...prev,
              status: 'running',
              cues: appendAutoCaptionCue(prev.cues, cue),
            }));
          },
        });
        setState((prev) => ({ ...prev, status: 'running' }));
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Auto captions unavailable', error);
        setState({
          status: 'error',
          cues: [],
          error: 'Auto-generated captions are unavailable (model not found or failed to load).',
          partial: '',
        });
      });

    return () => {
      cancelled = true;
      session?.stop();
    };
  }, [enabled, videoRef, streamUrl]);

  return state;
}
