export const TRANSFER_ABORTED = 'Transfer aborted';

export function createTransferAbortError() {
  return new DOMException(TRANSFER_ABORTED, 'AbortError');
}

/** @param {AbortSignal | undefined | null} signal */
export function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw createTransferAbortError();
  }
}

/** @param {unknown} error */
export function isTransferAbortError(error) {
  return (
    error?.name === 'AbortError'
    || error?.message === TRANSFER_ABORTED
  );
}

/**
 * Reject when `signal` aborts (removes listener on settle).
 * @template T
 * @param {Promise<T>} promise
 * @param {AbortSignal | undefined | null} signal
 * @returns {Promise<T>}
 */
export function abortable(promise, signal) {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    return Promise.reject(createTransferAbortError());
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort);
      reject(createTransferAbortError());
    };
    signal.addEventListener('abort', onAbort);
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}