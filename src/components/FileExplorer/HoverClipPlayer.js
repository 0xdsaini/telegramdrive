import React, { useEffect, useRef, useState } from 'react';
import { getHoverClipPackUrl, ClipPackAbortedError } from '../../utils/hoverClipPack';
import { streamDebugError } from '../../utils/streamDebug';

const HOVER_INTENT_MS = 300;
// Only one preview may load at a time; starting a new one aborts the previous.
let stopActivePreview = null;

/**
 * Loops a 4-clip pack (20%/40%/60%/80% windows, 3 s each) over a grid tile while
 * hovered. The pack is one continuous MP4, so clips play back to back with no seeks.
 * Mounted only while hovered; unmounting aborts any load and stops playback.
 */
const HoverClipPlayer = ({ telegramClient, chatId, messageId, fileName }) => {
  const videoRef = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!telegramClient || !chatId || !messageId || !fileName) {
      return undefined;
    }
    const video = videoRef.current;
    if (!video) return undefined;

    const controller = new AbortController();
    let objectUrl = null;

    const onPlaying = () => setReady(true);
    video.addEventListener('playing', onPlaying);

    const startTimer = setTimeout(async () => {
      try {
        const url = await getHoverClipPackUrl({
          telegramClient,
          chatId,
          messageId,
          fileName,
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (!url) return;
        objectUrl = url;
        video.muted = true;
        video.loop = true;
        video.src = url;
        video.play().catch(() => {});
      } catch (error) {
        // Preview is best-effort; the poster stays visible. Aborts are expected on mouse-leave.
        if (!(error instanceof ClipPackAbortedError)) {
          streamDebugError('hover-clip', 'preview failed', error);
        }
      }
    }, HOVER_INTENT_MS);

    const stop = () => {
      controller.abort();
      video.pause();
      video.removeAttribute('src');
      video.load();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    };
    if (stopActivePreview) stopActivePreview();
    stopActivePreview = stop;

    return () => {
      clearTimeout(startTimer);
      video.removeEventListener('playing', onPlaying);
      if (stopActivePreview === stop) stopActivePreview = null;
      stop();
    };
  }, [telegramClient, chatId, messageId, fileName]);

  return (
    <video
      ref={videoRef}
      className={`video-hover-clip ${ready ? 'video-hover-clip--ready' : ''}`}
      muted
      playsInline
      preload="auto"
      aria-hidden
    />
  );
};

export default HoverClipPlayer;
