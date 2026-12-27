import React, { useEffect, useMemo, useState } from 'react';
import {
  getActiveSubtitleCueLines,
  subtitleTextToLines,
} from '../../utils/activeSubtitleCue';
import { findCaptionCueForTime } from '../../utils/captionDisplayCue';
import { findParsedVttCueAtTime, parseWebVttCues } from '../../utils/parseWebVttCues';

function sameLines(a, b) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((line, i) => line === b[i]);
}

/**
 * timedCues: optional [{start,end,text}] in video seconds (auto-generated captions).
 * When non-null it replaces sidecar/native subtitle cues.
 * statusText: shown instead of cues (e.g. model loading / error).
 */
function VideoSubtitleOverlay({
  videoRef,
  stageRef,
  enabled,
  subtitleVttText,
  open,
  timedCues = null,
  statusText = '',
}) {
  const [parsedCues, setParsedCues] = useState([]);
  const [lines, setLines] = useState([]);
  const [videoLiftPx, setVideoLiftPx] = useState(0);
  const timedParsed = useMemo(
    () => (timedCues === null
      ? null
      : timedCues.map((c) => ({ startTime: c.start, endTime: c.end, text: c.text }))),
    [timedCues],
  );

  useEffect(() => {
    if (!open || !subtitleVttText) {
      setParsedCues([]);
      return undefined;
    }
    setParsedCues(parseWebVttCues(subtitleVttText));
    return undefined;
  }, [open, subtitleVttText]);

  useEffect(() => {
    if (!enabled || !open) {
      setLines([]);
      return undefined;
    }

    const video = videoRef.current;
    if (!video) return undefined;

    const useTimed = timedParsed !== null;
    const useSidecar = !useTimed && parsedCues.length > 0;
    let frameId = 0;

    const applyLines = (next) => {
      setLines((prev) => (sameLines(prev, next) ? prev : next));
    };

    const sync = () => {
      if (useTimed) {
        const cue = findCaptionCueForTime(timedParsed, video.currentTime);
        applyLines(cue ? subtitleTextToLines(cue.text) : []);
        return;
      }
      if (useSidecar) {
        const cue = findParsedVttCueAtTime(parsedCues, video.currentTime);
        applyLines(cue ? subtitleTextToLines(cue.text) : []);
        return;
      }
      applyLines(getActiveSubtitleCueLines(video));
    };

    // timeupdate fires only ~4x/s, which misses short recognizer cues.
    // While playing, sample every frame (cheap: no state change unless text changes).
    const stopFrames = () => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
    };
    const runFrames = () => {
      stopFrames();
      const tick = () => {
        sync();
        frameId = video.paused || video.ended ? 0 : requestAnimationFrame(tick);
      };
      tick();
    };

    const bindTrack = (track) => {
      if (track.kind !== 'subtitles' && track.kind !== 'captions') return;
      track.addEventListener('cuechange', sync);
    };

    const unbindTrack = (track) => {
      if (track.kind !== 'subtitles' && track.kind !== 'captions') return;
      track.removeEventListener('cuechange', sync);
    };

    const onAddTrack = (event) => {
      bindTrack(event.track);
      sync();
    };

    const textTracks = video.textTracks;
    for (let i = 0; i < textTracks.length; i += 1) {
      bindTrack(textTracks[i]);
    }
    textTracks.addEventListener('addtrack', onAddTrack);
    textTracks.addEventListener('change', sync);
    video.addEventListener('timeupdate', sync);
    video.addEventListener('seeked', sync);
    video.addEventListener('loadeddata', sync);
    video.addEventListener('playing', sync);
    if (useTimed) {
      video.addEventListener('play', runFrames);
      video.addEventListener('pause', stopFrames);
      video.addEventListener('ended', stopFrames);
    }

    sync();
    if (useTimed && !video.paused) runFrames();

    return () => {
      stopFrames();
      for (let i = 0; i < textTracks.length; i += 1) {
        unbindTrack(textTracks[i]);
      }
      textTracks.removeEventListener('addtrack', onAddTrack);
      textTracks.removeEventListener('change', sync);
      video.removeEventListener('timeupdate', sync);
      video.removeEventListener('seeked', sync);
      video.removeEventListener('loadeddata', sync);
      video.removeEventListener('playing', sync);
      if (useTimed) {
        video.removeEventListener('play', runFrames);
        video.removeEventListener('pause', stopFrames);
        video.removeEventListener('ended', stopFrames);
      }
    };
  }, [videoRef, enabled, open, parsedCues, subtitleVttText, timedParsed]);

  useEffect(() => {
    if (!open) {
      setVideoLiftPx(0);
      return undefined;
    }

    const video = videoRef.current;
    const stage = stageRef?.current;
    if (!video || !stage) return undefined;

    const measureVideoLift = () => {
      const videoRect = video.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      setVideoLiftPx(Math.max(0, Math.round(stageRect.bottom - videoRect.bottom)));
    };

    measureVideoLift();

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(measureVideoLift)
      : null;
    resizeObserver?.observe(video);
    resizeObserver?.observe(stage);

    video.addEventListener('loadedmetadata', measureVideoLift);
    window.addEventListener('resize', measureVideoLift);

    return () => {
      resizeObserver?.disconnect();
      video.removeEventListener('loadedmetadata', measureVideoLift);
      window.removeEventListener('resize', measureVideoLift);
    };
  }, [videoRef, stageRef, open]);

  // Captions must clear the control bar when it is shown. Its height varies
  // (progress bar, wrapping buttons, safe areas), so measure it instead of guessing.
  useEffect(() => {
    if (!open) return undefined;
    const stage = stageRef?.current;
    const controls = stage?.querySelector('.yt-player-controls');
    if (!stage || !controls) return undefined;

    const publish = () => {
      stage.style.setProperty(
        '--yt-controls-h',
        `${Math.round(controls.getBoundingClientRect().height)}px`,
      );
    };

    publish();
    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(publish)
      : null;
    resizeObserver?.observe(controls);

    return () => {
      resizeObserver?.disconnect();
      stage.style.removeProperty('--yt-controls-h');
    };
  }, [stageRef, open]);

  if (enabled && lines.length === 0 && statusText) {
    return (
      <div className="yt-player-subtitle-overlay" aria-live="polite" role="status">
        <div className="yt-player-subtitle-box yt-player-subtitle-box--status">
          <p className="yt-player-subtitle-line">{statusText}</p>
        </div>
      </div>
    );
  }

  if (!enabled || lines.length === 0) return null;

  return (
    <div
      className="yt-player-subtitle-overlay"
      style={{ '--yt-subtitle-video-lift': `${videoLiftPx}px` }}
      aria-live="off"
      role="doc-subtitle"
    >
      <div className="yt-player-subtitle-box">
        {lines.map((line, index) => (
          <p key={`${index}-${line}`} className="yt-player-subtitle-line">
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

export default VideoSubtitleOverlay;
