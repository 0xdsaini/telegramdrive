import React from 'react';
import './AppBootScreen.css';

function SkeletonTiles() {
  return (
    <div className="app-boot-skeleton-grid" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="app-boot-skeleton-tile">
          <div className="app-boot-skeleton-icon" />
          <div className="app-boot-skeleton-line" />
        </div>
      ))}
    </div>
  );
}

export default function AppBootScreen({ mode = 'connecting', driveName, detail }) {
  const title =
    mode === 'syncing'
      ? 'Loading your drive…'
      : 'Opening your drive…';
  const subtitle =
    mode === 'syncing'
      ? detail || 'Syncing folders from Telegram…'
      : driveName
        ? `Reconnecting to ${driveName}`
        : 'Connecting to Telegram…';

  return (
    <div className="app-boot-screen">
      <header className="app-boot-header">
        <img
          src={`${process.env.PUBLIC_URL}/app-logo.svg`}
          alt=""
          className="app-boot-logo"
          width={32}
          height={32}
          draggable={false}
        />
        <span className="app-boot-brand">Telegram Drive</span>
        {driveName ? <span className="app-boot-drive">{driveName}</span> : null}
      </header>
      <div className="app-boot-body" role="status" aria-live="polite">
        <div className="app-boot-spinner" aria-hidden />
        <p className="app-boot-title">{title}</p>
        <p className="app-boot-detail">{subtitle}</p>
        {mode === 'syncing' ? <SkeletonTiles /> : null}
      </div>
    </div>
  );
}