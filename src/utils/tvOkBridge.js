/**
 * Android TV remote OK / D-pad center may not deliver a trusted keydown.
 * MainActivity calls window.__tgTvRequestOk() when no focused WebView click applies.
 */

/** @type {(() => boolean) | null} */
let handler = null;

export function setTvOkHandler(fn) {
  handler = typeof fn === 'function' ? fn : null;
  if (typeof window !== 'undefined') {
    if (handler) {
      window.__tgTvRequestOk = () => {
        try {
          return Boolean(handler());
        } catch {
          return false;
        }
      };
    } else {
      delete window.__tgTvRequestOk;
    }
  }
}

export function dispatchTvOkForTests() {
  if (typeof window !== 'undefined' && window.__tgTvRequestOk) {
    return window.__tgTvRequestOk();
  }
  return false;
}