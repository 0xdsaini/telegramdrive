import { useEffect, useState } from 'react';
import { appendAutoCaptionCue, loadAutoCaptionsModel } from '../../utils/autoCaptions';
import { loadCachedCaptions, saveCachedCaptions } from '../../utils/autoCaptionCache';
import { prepareCaptionAudioGraph, startCaptionRecognition } from '../../utils/autoCaptionEngine';

const IDLE_STATE = { status: 'idle', cues: [], error: '', partial: '' };
const SAVE_DEBOUNCE_MS = 1500;
const MODEL_ERROR_MESSAGE = 'Auto-generated captions are unavailable (model not found or failed to load).';

/** Cues are de-duplicated by start time (0.1 s resolution) against the cache. */
const cueKey = (start) => Math.round(start * 10);

/**
 * Auto captions for the current video.
 *
 * - If the video was fully transcribed before (cache complete), the cached cues
 *   are served and the recognizer never runs.
 * - Otherwise cached cues are shown and recognition runs while the video plays;
 *   every new cue is saved to the browser cache as it is generated.
 *
 * cacheKey: stable per-video id (e.g. "chatId:messageId"); null disables caching.
 * status: 'idle' | 'loading' | 'running' | 'ready' | 'error'
 */
export default function useAutoCaptions({ enabled, videoRef, streamUrl, cacheKey = null }) {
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
    let cues = [];
    let complete = false;
    let saveTimer = 0;
    const seen = new Set();

    const flush = () => {
      clearTimeout(saveTimer);
      saveTimer = 0;
      if (cacheKey) saveCachedCaptions(cacheKey, cues, complete);
    };
    const scheduleSave = () => {
      if (!cacheKey) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flush, SAVE_DEBOUNCE_MS);
    };
    const onEnded = () => {
      if (cancelled || !session) return;
      session.finish();
      complete = true;
      flush();
    };

    setState({ status: 'loading', cues: [], error: '', partial: '' });

    // Create/resume the audio graph while still inside the user gesture.
    let graphError = null;
    try {
      prepareCaptionAudioGraph(video);
    } catch (error) {
      graphError = error;
    }

    loadCachedCaptions(cacheKey)
      .then((cached) => {
        if (cancelled) return null;
        if (cached?.complete) {
          cues = cached.cues;
          complete = true;
          setState({ status: 'ready', cues, error: '', partial: '' });
          return null;
        }
        if (graphError) throw graphError;

        cues = cached?.cues ?? [];
        cues.forEach((cue) => seen.add(cueKey(cue.start)));
        setState({ status: 'loading', cues, error: '', partial: '' });

        return loadAutoCaptionsModel().then((model) => {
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
              const key = cueKey(cue.start);
              if (seen.has(key)) return;
              seen.add(key);
              cues = appendAutoCaptionCue(cues, cue);
              setState((prev) => ({ ...prev, status: 'running', cues }));
              scheduleSave();
            },
          });
          video.addEventListener('ended', onEnded);
          setState((prev) => ({ ...prev, status: 'running' }));
        });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Auto captions unavailable', error);
        setState({
          status: 'error',
          cues: [],
          error: graphError ? error.message : MODEL_ERROR_MESSAGE,
          partial: '',
        });
      });

    return () => {
      cancelled = true;
      video.removeEventListener('ended', onEnded);
      if (session) {
        session.stop();
        flush();
      }
    };
  }, [enabled, videoRef, streamUrl, cacheKey]);

  return state;
}
