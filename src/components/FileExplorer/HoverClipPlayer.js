import React, { useEffect, useRef, useState } from 'react';
import { FaSyncAlt } from 'react-icons/fa';
import { resolveTelegramFile } from '../../utils/telegramFileResolver';
import { getStreamUrl } from '../../utils/streamUrl';
import { mimeTypeFromFileName } from '../../utils/mimeTypes';
import { prepareForStreaming, toggleStreamInUse } from '../../utils/streamBridge';
import { streamDebug, streamDebugError } from '../../utils/streamDebug';
import {
  HOVER_END_PCTS,
  HOVER_START_PCTS,
  getHoverClipWindows,
  nextHoverClipIndex,
  nextHoverEndPct,
  nextHoverStartPct,
} from '../../utils/hoverClipSchedule';

const HOVER_INTENT_MS = 300;
const HAVE_FUTURE_DATA = 3;
const END_TOLERANCE_SEC = 0.05;
const END_POLL_MS = 50;
// Hold the last frame this long after the final clip before the cycle repeats.
const CYCLE_END_PAUSE_MS = 1000;

// Only one preview may run at a time; starting a new one stops the previous.
let stopActivePreview = null;
// Selected starting anchor; changed only by the refresh button.
let selectedStartPct = HOVER_START_PCTS[0];
// Selected ending anchor; changed only by the bottom-right refresh button.
let selectedEndPct = HOVER_END_PCTS[0];

/**
 * Hover preview: plays 3 s clips of the video, one after another, at the positions set in src/utils/hoverClipSchedule.js.
 *
 * Two stacked <video> layers share one stream URL:
 *  - the front layer plays clip N (visible);
 *  - the back layer is seeked to clip N+1 and paused behind it (hidden, ready).
 * When clip N ends the layers swap: the back layer starts at once, and the finished
 * layer is re-seeked to clip N+2 behind it. No container is built and no pack is
 * cached. Byte reads go through the stream service worker (warm client, chunk cache).
 * Mounted only while hovered; unmounting stops everything.
 */
const HoverClipPlayer = ({ telegramClient, chatId, messageId, fileName, withAudio = false }) => {
  const layerRefA = useRef(null);
  const layerRefB = useRef(null);
  const [front, setFront] = useState(0);
  const [anchorPct, setAnchorPct] = useState(selectedStartPct);
  const [endPct, setEndPct] = useState(selectedEndPct);
  const [refreshVisible, setRefreshVisible] = useState(true);
  const [endRefreshAvailable, setEndRefreshAvailable] = useState(false);
  const [endRefreshRevealed, setEndRefreshRevealed] = useState(false);
  const skipIntentRef = useRef(false);
  const endSequenceRef = useRef(false);

  // Hide the revealed end button once the pointer leaves the video box.
  useEffect(() => {
    const parent = layerRefA.current?.parentElement;
    if (!parent) return undefined;
    const onLeave = () => setEndRefreshRevealed(false);
    parent.addEventListener('mouseleave', onLeave);
    return () => parent.removeEventListener('mouseleave', onLeave);
  }, []);
  // A layer is shown only after it has actually played a frame; until then the thumbnail stays.
  const [visible, setVisible] = useState([false, false]);

  useEffect(() => {
    if (!telegramClient || !chatId || !messageId || !fileName) {
      return undefined;
    }
    const layers = [layerRefA.current, layerRefB.current];
    if (!layers[0] || !layers[1]) return undefined;

    let disposed = false;
    let streamUrl = null;
    let windows = [];
    let frontIndex = 0; // layer currently visible
    let clipIndex = 0; // clip currently playing on the front layer
    let pendingPlay = null; // layer index to start as soon as its clip is buffered
    const layerReady = [false, false];
    let endTimer = null;
    let startTimer = null;
    let cyclePauseTimer = null;

    const readyCheck = (i) => {
      const layer = layers[i];
      if (disposed || !layer || layer.seeking || layer.readyState < HAVE_FUTURE_DATA) return;
      layerReady[i] = true;
      if (pendingPlay === i) {
        pendingPlay = null;
        playClip(i);
      }
    };
    const onReady = [() => readyCheck(0), () => readyCheck(1)];
    const onPlaying = [0, 1].map((i) => () => {
      if (disposed) return;
      setVisible((v) => (v[i] ? v : v.map((x, j) => (j === i ? true : x))));
    });

    const onMetadata = () => {
      if (disposed || windows.length) return;
      windows = getHoverClipWindows(layers[0].duration, { anchorPct, endPct });
      if (endSequenceRef.current) {
        // End-refresh restarts only the stored end sequence: 99%, start, 99%+3s, ...
        const endStart = Math.round(layers[0].duration * endPct * 1000) / 1000;
        const endIndex = windows.findIndex(
          (w) => Math.abs(w.start - endStart) < 0.002,
        );
        if (endIndex >= 0) windows = windows.slice(endIndex);
      }
      if (windows.length === 0) return;
      pendingPlay = 0;
      prepareLayer(0, 0);
    };

    /** Seek a hidden layer to a clip start. Same URL, so no new stream is opened. */
    const prepareLayer = (i, clip) => {
      const layer = layers[i];
      layerReady[i] = false;
      if (layer.getAttribute('src') !== streamUrl) {
        layer.src = streamUrl;
        layer.preload = 'auto';
      }
      layer.currentTime = windows[clip].start;
    };

    /** Start the front layer (its clip is buffered) and warm the clip after it behind. */
    const playClip = (i) => {
      if (disposed) return;
      frontIndex = i;
      setFront(i);
      layers[i].play().catch(() => {});
      streamDebug('hover-clip', 'playing clip', { messageId, clip: clipIndex });
      prepareLayer(1 - i, nextHoverClipIndex(clipIndex, windows.length));
    };

    /** Swap the visible layer to the (already prepared) back layer and start its clip. */
    const startNextClip = () => {
      const nextLayer = 1 - frontIndex;
      frontIndex = nextLayer;
      setFront(nextLayer);
      if (layerReady[nextLayer]) {
        playClip(nextLayer);
      } else {
        // Not buffered yet: wait on it, then start.
        pendingPlay = nextLayer;
      }
    };

    /** Front layer reached its clip end: swap to the back layer (with a pause after the last clip). */
    const advance = () => {
      const finished = frontIndex;
      layers[finished].pause();
      const wasLastClip = clipIndex === windows.length - 1;
      clipIndex = nextHoverClipIndex(clipIndex, windows.length);
      if (wasLastClip) {
        // Cycle finished: hold the last frame, then repeat from the first clip.
        if (cyclePauseTimer) clearTimeout(cyclePauseTimer);
        cyclePauseTimer = setTimeout(() => {
          cyclePauseTimer = null;
          if (!disposed) startNextClip();
        }, CYCLE_END_PAUSE_MS);
        return;
      }
      startNextClip();
    };

    const tick = () => {
      if (disposed || windows.length === 0 || pendingPlay !== null) return;
      const layer = layers[frontIndex];
      if (layer.paused) return;
      const end = windows[clipIndex].end;
      if (layer.currentTime >= end - END_TOLERANCE_SEC || layer.ended) {
        advance();
      }
    };

    layers.forEach((layer, i) => {
      layer.muted = !withAudio;
      layer.loop = false;
      layer.addEventListener('canplay', onReady[i]);
      layer.addEventListener('canplaythrough', onReady[i]);
      layer.addEventListener('seeked', onReady[i]);
      layer.addEventListener('playing', onPlaying[i]);
    });
    layers[0].addEventListener('loadedmetadata', onMetadata);

    const startStream = async () => {
      try {
        const resolved = await resolveTelegramFile(telegramClient, chatId, fileName, messageId);
        if (disposed) return;
        await prepareForStreaming(telegramClient, { force: false, allowReload: false });
        if (disposed) return;
        streamUrl = getStreamUrl({
          fileId: resolved.fileId,
          size: resolved.size,
          mimeType: mimeTypeFromFileName(fileName),
          fileName,
          messageId,
          chatId,
          preload: false,
        });
        toggleStreamInUse(streamUrl, true);
        // Only layer A opens a stream here; layer B opens its own once A is playing.
        layers[0].src = streamUrl;
        layers[0].preload = 'auto';
        endTimer = setInterval(tick, END_POLL_MS);
      } catch (error) {
        // Best-effort: the poster stays visible.
        if (!disposed) streamDebugError('hover-clip', 'preview failed', error);
      }
    };

    const startDelay = skipIntentRef.current ? 0 : HOVER_INTENT_MS;
    skipIntentRef.current = false;
    startTimer = setTimeout(() => {
      void startStream();
    }, startDelay);

    const stop = () => {
      if (disposed) return;
      disposed = true;
      clearTimeout(startTimer);
      if (endTimer) clearInterval(endTimer);
      if (cyclePauseTimer) clearTimeout(cyclePauseTimer);
      layers.forEach((layer, i) => {
        layer.removeEventListener('canplay', onReady[i]);
        layer.removeEventListener('canplaythrough', onReady[i]);
        layer.removeEventListener('seeked', onReady[i]);
        layer.removeEventListener('playing', onPlaying[i]);
        layer.pause();
        layer.removeAttribute('src');
        layer.load();
      });
      layers[0].removeEventListener('loadedmetadata', onMetadata);
      if (streamUrl) toggleStreamInUse(streamUrl, false);
    };

    if (stopActivePreview) stopActivePreview();
    stopActivePreview = stop;

    return () => {
      if (stopActivePreview === stop) stopActivePreview = null;
      stop();
    };
  }, [telegramClient, chatId, messageId, fileName, anchorPct, endPct, withAudio]);

  const revealEndButton = () => {
    setEndRefreshRevealed(true);
  };

  const handleNextStart = (event) => {
    event.preventDefault();
    event.stopPropagation();
    skipIntentRef.current = true;
    endSequenceRef.current = false;
    const next = nextHoverStartPct(anchorPct);
    selectedStartPct = next;
    setAnchorPct(next);
    if (next === HOVER_START_PCTS[HOVER_START_PCTS.length - 1]) {
      // Start button exhausted: hide it and arm the end button at its last anchor.
      setRefreshVisible(false);
      setEndRefreshRevealed(false);
      setEndRefreshAvailable(true);
    }
  };

  const handleNextEnd = (event) => {
    event.preventDefault();
    event.stopPropagation();
    skipIntentRef.current = true;
    revealEndButton();
    const next = nextHoverEndPct(endPct);
    selectedEndPct = next;
    setEndPct(next);
    endSequenceRef.current = true;
  };

  const layerClass = (i) =>
    [
      'video-hover-clip',
      visible[i] ? 'video-hover-clip--visible' : '',
      front === i ? 'video-hover-clip--front' : '',
    ]
      .filter(Boolean)
      .join(' ');

  return (
    <>
      <video ref={layerRefA} className={layerClass(0)} muted={!withAudio} playsInline preload="none" aria-hidden />
      <video ref={layerRefB} className={layerClass(1)} muted={!withAudio} playsInline preload="none" aria-hidden />
      {refreshVisible && (
        <button
          type="button"
          className="video-hover-clip-refresh video-hover-clip-refresh--start"
          onClick={handleNextStart}
          aria-label="Restart preview at next start point"
        >
          <FaSyncAlt aria-hidden />
        </button>
      )}
      {endRefreshAvailable && (
        <button
          type="button"
          className={`video-hover-clip-refresh video-hover-clip-refresh--end ${
            endRefreshRevealed ? 'video-hover-clip-refresh--revealed' : ''
          }`}
          onClick={handleNextEnd}
          aria-label="Restart preview at next end point"
        >
          <FaSyncAlt aria-hidden />
        </button>
      )}
    </>
  );
};

export default HoverClipPlayer;
