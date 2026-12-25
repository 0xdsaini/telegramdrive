import React, { useCallback, useEffect, useMemo, useState } from 'react';
import VideoPlayerModal from '../components/VideoPlayer/VideoPlayerModal';
import { parsePlayMediaFromLocation } from '../utils/playMediaUrl';
import { leaderRpcRequest, waitForLeaderRpc } from '../session/leaderRpc';
import { getStreamUrl } from '../utils/streamUrl';
import {
  prepareForStreaming,
  registerPlaybackFileId,
  registerStreamBridgeClient,
  setPlaybackModalOpen,
  unregisterPlaybackFileId,
} from '../utils/streamBridge';
import { redirectToAppBaseIfNeeded } from '../utils/appBasePath';
import { restoreGhPagesSpaPath } from '../utils/explorerUrl';
import './PlayerApp.css';

const CLOSED = {
  open: false,
  url: '',
  title: '',
  fileId: null,
  audioOnly: false,
};

export default function PlayerApp() {
  const playSpec = useMemo(() => parsePlayMediaFromLocation(window.location), []);
  const [phase, setPhase] = useState('waiting');
  const [error, setError] = useState('');
  const [player, setPlayer] = useState(CLOSED);

  const preparePlayback = useCallback(
    (opts) => prepareForStreaming(null, { skipTdlibProbe: true, ...opts }),
    [],
  );

  // Show the video name in the browser tab instead of the default "Telegram Drive".
  // Uses the resolved file name once loaded, otherwise the title from the URL.
  useEffect(() => {
    const tabTitle = (player.open && player.title) || playSpec?.title;
    if (tabTitle) {
      document.title = tabTitle;
    }
  }, [playSpec, player.open, player.title]);

  useEffect(() => {
    restoreGhPagesSpaPath();
    redirectToAppBaseIfNeeded();
    document.body.classList.add('player-tab-only');
    return () => document.body.classList.remove('player-tab-only');
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') {
        return;
      }
      document.querySelectorAll('video').forEach((el) => {
        if (!el.paused) {
          el.pause();
        }
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!playSpec) {
      setPhase('error');
      setError('Invalid video link. Open a video from your Telegram Drive tab.');
      return undefined;
    }

    let cancelled = false;

    (async () => {
      setPhase('waiting');
      setError('');
      await registerStreamBridgeClient();

      const leaderOk = await waitForLeaderRpc({ timeoutMs: 12_000 });
      if (cancelled) {
        return;
      }
      if (!leaderOk) {
        setPhase('error');
        setError(
          'Open one Telegram Drive tab (folder view) on this site, then open the video again.',
        );
        return;
      }

      try {
        const media = await leaderRpcRequest('RESOLVE_MEDIA', {
          chatId: playSpec.chatId,
          messageId: playSpec.messageId,
          title: playSpec.title,
        });
        if (cancelled) {
          return;
        }

        const streamUrl = getStreamUrl({
          fileId: media.fileId,
          size: media.size,
          mimeType: media.mimeType,
          fileName: media.fileName,
          messageId: media.messageId,
          chatId: media.chatId,
        });

        registerPlaybackFileId(media.fileId);
        setPlaybackModalOpen(true);
        setPlayer({
          open: true,
          url: streamUrl,
          title: media.fileName || playSpec.title || 'Video',
          fileId: media.fileId,
          audioOnly: !!media.audioOnly,
        });
        setPhase('ready');
      } catch (resolveErr) {
        if (!cancelled) {
          setPhase('error');
          setError(resolveErr?.message || 'Could not load this video.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [playSpec]);

  if (phase === 'error') {
    return (
      <div className="player-tab-shell player-tab-shell--error" role="alert">
        <p className="player-tab-error-title">Cannot play video</p>
        <p className="player-tab-error-detail">{error}</p>
      </div>
    );
  }

  if (phase === 'waiting' || !player.open) {
    return (
      <div className="player-tab-shell" role="status" aria-live="polite">
        <p className="player-tab-loading">Connecting to Telegram Drive…</p>
      </div>
    );
  }

  return (
    <div className="player-tab-shell">
      <VideoPlayerModal
        open={player.open}
        title={player.title}
        streamUrl={player.url}
        audioOnly={player.audioOnly}
        startAtSeconds={playSpec?.startAt ?? null}
        subtitleVttText={null}
        preparePlayback={preparePlayback}
        playerOnly
        onClose={() => {
          if (player.fileId != null) {
            unregisterPlaybackFileId(player.fileId);
          }
          setPlaybackModalOpen(false);
          setPlayer(CLOSED);
          window.close();
        }}
      />
    </div>
  );
}