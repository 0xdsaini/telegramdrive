import React, { useEffect } from 'react';
import './App.css';
import FileExplorer from './components/FileExplorer/FileExplorer';
import FileExplorerHeader from './components/FileExplorer/FileExplorerHeader';
import Auth from './components/Auth/Auth';
import TelegramMessenger from './components/TelegramMessenger/TelegramMessenger';
import AppBootScreen from './components/AppBootScreen/AppBootScreen';
import { TelegramProvider, useTelegram } from './context/TelegramContext';
import { getAppPhase } from './utils/appPhase';
import { redirectToAppBaseIfNeeded } from './utils/appBasePath';
import {
  parseExplorerUrlFromLocation,
  rememberPendingExplorerPath,
  restoreGhPagesSpaPath,
} from './utils/explorerUrl';
import { registerStreamBridge, setStreamBridgeClient, refreshStreamBridgeAfterIdle } from './utils/streamBridge';
import { installStreamDebugHelpers } from './utils/streamDebug';
import { recordAppBoot } from './utils/reloadDebug';
import MobileReloadDebugPanel from './components/Debug/MobileReloadDebugPanel';
import { isTvMode, persistTvMode, stabilizeTvShellUrl } from './utils/tvMode';
import { setTvBackHandler } from './utils/tvBackBridge';
import './tvMode.css';

// Component to handle app-level effects
const AppContent = () => {
  const {
    clearDownloadedFiles,
    isConnected,
    selectedChatId,
    selectedChatName,
    isFileStructureLoaded,
    telegramClient,
    clientStatus,
    logout,
  } = useTelegram();
  
  // Clear TDLib download caches on tab close only (not on mount — avoids IDB contention with thumbs.db).
  useEffect(() => {
    window.addEventListener('beforeunload', clearDownloadedFiles);
    
    // Cleanup
    return () => {
      window.removeEventListener('beforeunload', clearDownloadedFiles);
    };
  }, [clearDownloadedFiles]);

  useEffect(() => {
    persistTvMode();
    if (isTvMode()) {
      document.body.classList.add('tv-mode');
      stabilizeTvShellUrl();
    }
    restoreGhPagesSpaPath();
    redirectToAppBaseIfNeeded();
    recordAppBoot();
    installStreamDebugHelpers();
    registerStreamBridge();
  }, []);

  useEffect(() => {
    setStreamBridgeClient(telegramClient);
  }, [telegramClient]);

  useEffect(() => {
    const bootAt = Date.now();
    const MIN_MS_BEFORE_WAKE_RECLAIM = 12_000;
    let hiddenAt = null;

    const shouldSkipWakeReclaim = () =>
      Date.now() - bootAt < MIN_MS_BEFORE_WAKE_RECLAIM;

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        if (shouldSkipWakeReclaim() && hiddenAt == null) {
          return;
        }
        const idleMs = hiddenAt != null ? Date.now() - hiddenAt : 0;
        hiddenAt = null;
        refreshStreamBridgeAfterIdle(telegramClient, { idleMs });
      }
    };
    const onWake = () => {
      if (document.visibilityState === 'visible' && !shouldSkipWakeReclaim()) {
        refreshStreamBridgeAfterIdle(telegramClient);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onWake);
    window.addEventListener('pageshow', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('pageshow', onWake);
    };
  }, [telegramClient]);
  
  const phase = getAppPhase({
    clientStatus,
    isConnected,
    selectedChatId,
    isFileStructureLoaded,
  });

  useEffect(() => {
    if (!isTvMode()) {
      return undefined;
    }
    if (phase === 'drive') {
      return undefined;
    }
    setTvBackHandler(() => 'exit');
    return () => setTvBackHandler(null);
  }, [phase]);

  useEffect(() => {
    if (!isTvMode()) {
      return undefined;
    }
    window.__tgTvLogout = () => {
      void logout();
    };
    return () => {
      delete window.__tgTvLogout;
    };
  }, [logout]);

  useEffect(() => {
    if (phase === 'drive') {
      return;
    }
    const explorerPath = parseExplorerUrlFromLocation();
    if (explorerPath !== '/') {
      rememberPendingExplorerPath(window.location.pathname);
    }
  }, [phase]);

  const renderMain = () => {
    switch (phase) {
      case 'connecting':
        return (
          <AppBootScreen mode="connecting" driveName={selectedChatName || undefined} />
        );
      case 'sign_in':
      case 'pick_group':
        return <Auth />;
      case 'syncing':
        return (
          <AppBootScreen
            mode="syncing"
            driveName={selectedChatName || undefined}
            detail="Loading folders…"
          />
        );
      case 'drive':
      default:
        return (
          <div className="file-explorer-container">
            <FileExplorerHeader />
            <FileExplorer />
          </div>
        );
    }
  };

  return (
    <div className="app-container">
      {!isTvMode() && <MobileReloadDebugPanel />}
      <div style={{ display: 'none' }}>
        <TelegramMessenger />
      </div>
      {renderMain()}
    </div>
  );
};

function App() {
  return (
    <div className="App">
      <TelegramProvider>
        <AppContent />
      </TelegramProvider>
    </div>
  );
}

export default App;
