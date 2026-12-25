import React from 'react';

// Play / pause glyphs matching the reference set: solid black triangle and
// two thin bars of equal height. Drawn in an 85-unit-tall box so each glyph
// is 1em tall, same sizing as the react-icons glyphs they replace.
export const PLAYBACK_ICON_COLOR = '#000000';

const glyphProps = {
  height: '1em',
  fill: PLAYBACK_ICON_COLOR,
  'aria-hidden': true,
  focusable: 'false',
};

export const MaterialPlayIcon = (props) => (
  <svg viewBox="0 0 57 85" width="0.67em" {...glyphProps} {...props}>
    <path d="M0 4 L57 42.5 L0 81 Z" />
  </svg>
);

export const MaterialPauseIcon = (props) => (
  <svg viewBox="0 0 58 85" width="0.68em" {...glyphProps} {...props}>
    <rect x="0" y="0" width="16" height="85" rx="1" />
    <rect x="42" y="0" width="16" height="85" rx="1" />
  </svg>
);
