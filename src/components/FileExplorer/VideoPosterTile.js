import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FaPlay } from 'react-icons/fa';
import HoverClipPlayer from './HoverClipPlayer';
import { resolveVideoPoster } from '../../utils/videoThumbnailResolver';
import { captureVideoPosterFromStream } from '../../utils/captureVideoPosterFromStream';
import { subscribePlaybackIdle } from '../../utils/streamBridge';
import { formatVideoDuration } from '../../utils/mimeTypes';
import { THUMBS_STORE_UPDATED_EVENT } from '../../utils/telegramThumbsStore';
import {
  RESUME_UPDATED_EVENT,
  readResumeEntry,
} from '../../utils/videoResumePosition';
import {
  RESUME_FRAME_UPDATED_EVENT,
  getResumeFrame,
} from '../../utils/resumeFrameStore';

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
  const [resume, setResume] = useState(() => readResumeEntry(chatId, messageId));
  const [hovered, setHovered] = useState(false);
  const [resumeFrameUrl, setResumeFrameUrl] = useState(null);
  const resumeFrameUrlRef = useRef(null);
  const resumeFrameLoadRef = useRef(0);

  const clearResumeFrame = useCallback(() => {
    resumeFrameLoadRef.current += 1;
    if (resumeFrameUrlRef.current) {
      URL.revokeObjectURL(resumeFrameUrlRef.current);
      resumeFrameUrlRef.current = null;
    }
    setResumeFrameUrl(null);
  }, []);

  useEffect(() => {
    const onFrameUpdated = (event) => {
      if (event?.detail?.chatId === chatId && event?.detail?.messageId === messageId) {
        clearResumeFrame();
      }
    };
    window.addEventListener(RESUME_FRAME_UPDATED_EVENT, onFrameUpdated);
    return () => {
      window.removeEventListener(RESUME_FRAME_UPDATED_EVENT, onFrameUpdated);
      clearResumeFrame();
    };
  }, [chatId, messageId, clearResumeFrame]);

  const handleMouseEnter = () => {
    setHovered(true);
    if (resumeFrameUrlRef.current || !readResumeEntry(chatId, messageId)) return;
    const token = resumeFrameLoadRef.current;
    getResumeFrame(chatId, messageId).then((blob) => {
      if (!blob || token !== resumeFrameLoadRef.current) return;
      const url = URL.createObjectURL(blob);
      resumeFrameUrlRef.current = url;
      setResumeFrameUrl(url);
    });
  };

  useEffect(() => {
    setResume(readResumeEntry(chatId, messageId));
    const onResumeUpdated = (event) => {
      if (event?.detail?.chatId === chatId && event?.detail?.messageId === messageId) {
        setResume(readResumeEntry(chatId, messageId));
      }
    };
    window.addEventListener(RESUME_UPDATED_EVENT, onResumeUpdated);
    return () => window.removeEventListener(RESUME_UPDATED_EVENT, onResumeUpdated);
  }, [chatId, messageId]);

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
    if (!el || typeof IntersectionObserver === 'undefined') {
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

        if (fileName) {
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
  const resumeDuration = resume?.d ?? durationSec;
  const resumeFraction =
    resume && resumeDuration > 0 ? Math.min(1, Math.max(0, resume.t / resumeDuration)) : 0;

  return (
    <div
      ref={rootRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setHovered(false)}
      className={`video-poster-tile ${compact ? 'video-poster-tile--compact' : ''} ${
        interactive ? 'video-poster-tile--interactive' : ''
      } ${className}`}
    >
      {hovered && resumeFrameUrl ? (
        <img
          src={resumeFrameUrl}
          alt=""
          className="video-poster-image video-poster-image--resume"
          draggable={false}
        />
      ) : posterUrl ? (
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
      {hovered && interactive && !compact && (
        <HoverClipPlayer
          telegramClient={telegramClient}
          chatId={chatId}
          messageId={messageId}
          fileName={fileName}
        />
      )}
      {durationLabel && <span className="video-duration-badge">{durationLabel}</span>}
      {resumeFraction > 0 && (
        <div className="video-resume-bar" aria-hidden>
          <div className="video-resume-bar-fill" style={{ width: `${resumeFraction * 100}%` }} />
        </div>
      )}
    </div>
  );
};

export default VideoPosterTile;