import React, { useEffect, useRef, useState } from 'react';
import { FaPlay } from 'react-icons/fa';
import { resolveVideoPoster } from '../../utils/videoThumbnailResolver';
import { captureVideoPosterFromStream } from '../../utils/captureVideoPosterFromStream';
import { subscribePlaybackIdle } from '../../utils/streamBridge';
import { formatVideoDuration } from '../../utils/mimeTypes';
import { THUMBS_STORE_UPDATED_EVENT } from '../../utils/telegramThumbsStore';
import { isTvMode } from '../../utils/tvMode';

function scheduleBackgroundWork(fn) {
  if (typeof requestIdleCallback === 'function') {
    return requestIdleCallback(fn, { timeout: 5000 });
  }
  return setTimeout(fn, 400);
}

function cancelBackgroundWork(handle) {
  if (typeof cancelIdleCallback === 'function' && typeof handle === 'number') {
    cancelIdleCallback(handle);
    return;
  }
  clearTimeout(handle);
}

const VideoPosterTile = ({
  telegramClient,
  chatId,
  messageId,
  fileName,
  className = '',
  compact = false,
  interactive = false,
}) => {
  const rootRef = useRef(null);
  const objectUrlRef = useRef(null);
  const [posterUrl, setPosterUrl] = useState(null);
  const [durationSec, setDurationSec] = useState(null);
  const [failed, setFailed] = useState(false);
  const [isBackfilling, setIsBackfilling] = useState(false);
  const backfillIdleRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const applyPosterBlob = (posterBlob, dur) => {
    if (!posterBlob) {
      return;
    }
    const prev = objectUrlRef.current;
    const url = URL.createObjectURL(posterBlob);
    objectUrlRef.current = url;
    setPosterUrl(url);
    setDurationSec(dur ?? null);
    setFailed(false);
    if (prev && prev !== url) {
      URL.revokeObjectURL(prev);
    }
  };

  useEffect(() => {
    const el = rootRef.current;
    if (isTvMode() || !el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px', threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return subscribePlaybackIdle(() => {
      if (!objectUrlRef.current) {
        setRetryToken((t) => t + 1);
      }
    });
  }, []);

  useEffect(() => {
    const onThumbsUpdated = (event) => {
      if (event?.detail?.chatId !== chatId) {
        return;
      }
      if (objectUrlRef.current) {
        return;
      }
      setRetryToken((t) => t + 1);
    };
    window.addEventListener(THUMBS_STORE_UPDATED_EVENT, onThumbsUpdated);
    return () => window.removeEventListener(THUMBS_STORE_UPDATED_EVENT, onThumbsUpdated);
  }, [chatId]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [chatId, messageId]);

  useEffect(() => {
    if (!visible || !telegramClient || !chatId || !messageId) {
      return undefined;
    }

    let cancelled = false;

    (async () => {
      try {
        const resolved = await resolveVideoPoster(telegramClient, chatId, messageId);
        if (cancelled) {
          return;
        }
        if (resolved.posterBlob && !resolved.needsBackfill) {
          applyPosterBlob(resolved.posterBlob, resolved.durationSec);
          return;
        }

        if (resolved.durationSec != null) {
          setDurationSec(resolved.durationSec);
        }

        if (objectUrlRef.current) {
          return;
        }

        if (fileName && !isTvMode()) {
          setFailed(false);
          backfillIdleRef.current = scheduleBackgroundWork(() => {
            if (cancelled || objectUrlRef.current) {
              return;
            }
            setIsBackfilling(true);
            captureVideoPosterFromStream(telegramClient, chatId, messageId, fileName)
              .then((backfill) => {
                if (cancelled) {
                  return;
                }
                if (backfill.posterBlob) {
                  applyPosterBlob(
                    backfill.posterBlob,
                    backfill.durationSec ?? resolved.durationSec,
                  );
                } else if (backfill.skipped) {
                  setFailed(false);
                } else if (!objectUrlRef.current) {
                  setPosterUrl(null);
                  setFailed(true);
                }
              })
              .catch(() => {
                if (!cancelled && !objectUrlRef.current) {
                  setPosterUrl(null);
                  setFailed(true);
                }
              })
              .finally(() => {
                if (!cancelled) {
                  setIsBackfilling(false);
                }
              });
          });
          return;
        }

        if (!objectUrlRef.current) {
          setPosterUrl(null);
          setFailed(true);
        }
      } catch {
        if (!cancelled && !objectUrlRef.current) {
          setPosterUrl(null);
          setFailed(true);
          setIsBackfilling(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (backfillIdleRef.current != null) {
        cancelBackgroundWork(backfillIdleRef.current);
        backfillIdleRef.current = null;
      }
    };
  }, [visible, telegramClient, chatId, messageId, fileName, retryToken]);

  const durationLabel = formatVideoDuration(durationSec);

  return (
    <div
      ref={rootRef}
      className={`video-poster-tile ${compact ? 'video-poster-tile--compact' : ''} ${
        interactive ? 'video-poster-tile--interactive' : ''
      } ${className}`}
    >
      {posterUrl ? (
        <img src={posterUrl} alt="" className="video-poster-image" draggable={false} />
      ) : (
        <div
          className={`video-poster-placeholder ${failed ? 'video-poster-placeholder--failed' : ''} ${
            isBackfilling ? 'video-poster-placeholder--loading' : ''
          }`}
        >
          {!interactive && !compact && (
            <FaPlay className="video-poster-placeholder-icon" />
          )}
        </div>
      )}
      {durationLabel && <span className="video-duration-badge">{durationLabel}</span>}
    </div>
  );
};

export default VideoPosterTile;