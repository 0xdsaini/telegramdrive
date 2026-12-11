import React from 'react';

/** Same paths as `public/app-logo.svg` — inlined for Android TV WebView. */
export const LOGO_CLOUD_PATH =
  'M104 296c0-36 24-66 58-78Q168 132 256 120Q344 132 358 218c52 10 90 56 90 110c0 62-50 112-112 112H152c-62 0-112-50-112-112c0-48 30-88 72-104c-4-10-6-22-6-34c0-46 37-84 84-84c20 0 38 7 52 18Z';

export const LOGO_SHIELD_PATH =
  'M256 192C208 212 184 224 184 224L184 304C184 352 220 388 256 424C292 388 328 352 328 304L328 224C328 224 304 212 256 192Z';

export default function AppLogo({
  className,
  width = 22,
  height = 22,
  fill = '#0088cc',
  title,
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={width}
      height={height}
      className={className}
      fill={fill}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <path d={LOGO_CLOUD_PATH} />
      <path d={LOGO_SHIELD_PATH} />
    </svg>
  );
}