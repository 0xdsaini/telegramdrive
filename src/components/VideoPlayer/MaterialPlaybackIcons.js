import React from 'react';

// Play / pause glyphs: solid triangle and two thin bars of equal height.
// Drawn in an 85-unit-tall box so each glyph is 1em tall.
// Flat app-matched fill: #e6e8eb is the app's primary text colour (index.css
// --tg-text), with a soft shadow in the app's dark-surface style. No gradient.
export const PLAYBACK_ICON_COLOR = '#e6e8eb';

const glyphProps = {
  height: '1em',
  fill: PLAYBACK_ICON_COLOR,
  'aria-hidden': true,
  focusable: 'false',
  style: { filter: 'drop-shadow(0 2px 8px rgba(0, 0, 0, 0.35))', overflow: 'visible' },
};

export const MaterialPlayIcon = (props) => (
  <svg viewBox="0 0 57 85" width="0.67em" {...glyphProps} {...props}>
    <path d="M0 4 L57 42.5 L0 81 Z" />
  </svg>
);

export const MaterialPauseIcon = (props) => (
  <svg viewBox="0 0 58 85" width="0.68em" {...glyphProps} {...props}>
    <rect x="0" y="0" width="17.6" height="85" rx="1" />
    <rect x="40.4" y="0" width="17.6" height="85" rx="1" />
  </svg>
);
