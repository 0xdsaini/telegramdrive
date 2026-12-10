/**
 * Android TV remote Back does not always deliver a trusted keydown to the page.
 * MainActivity calls window.__tgTvRequestBack() instead.
 */

/** @type {(() => boolean) | null} */
let handler = null;

export function setTvBackHandler(fn) {
  handler = typeof fn === 'function' ? fn : null;
  if (typeof window !== 'undefined') {
    if (handler) {
      window.__tgTvRequestBack = () => {
        try {
          return handler() === true;
        } catch {
          return false;
        }
      };
    } else {
      delete window.__tgTvRequestBack;
    }
  }
}

export function dispatchTvBackForTests() {
  if (typeof window !== 'undefined' && window.__tgTvRequestBack) {
    return window.__tgTvRequestBack();
  }
  return false;
}