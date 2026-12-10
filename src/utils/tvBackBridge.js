/**
 * Android TV remote Back does not always deliver a trusted keydown to the page.
 * MainActivity calls window.__tgTvRequestBack() instead.
 *
 * @typedef {'handled' | 'exit' | false} TvBackResult
 */

/** @type {(() => TvBackResult) | null} */
let handler = null;

export function setTvBackHandler(fn) {
  handler = typeof fn === 'function' ? fn : null;
  if (typeof window !== 'undefined') {
    if (handler) {
      window.__tgTvRequestBack = () => {
        try {
          const result = handler();
          if (result === true) {
            return 'handled';
          }
          return result;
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