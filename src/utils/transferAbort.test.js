import {
  TRANSFER_ABORTED,
  abortable,
  createTransferAbortError,
  isTransferAbortError,
  throwIfAborted,
} from './transferAbort';

describe('transferAbort', () => {
  it('throwIfAborted is a no-op without a signal', () => {
    expect(() => throwIfAborted(undefined)).not.toThrow();
  });

  it('throwIfAborted throws AbortError when signal is already aborted', () => {
    const ac = new AbortController();
    ac.abort();
    expect(() => throwIfAborted(ac.signal)).toThrow(createTransferAbortError());
    let thrown;
    try {
      throwIfAborted(ac.signal);
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toMatchObject({
      name: 'AbortError',
      message: TRANSFER_ABORTED,
    });
  });

  it('isTransferAbortError recognizes AbortError and message', () => {
    expect(isTransferAbortError(createTransferAbortError())).toBe(true);
    expect(isTransferAbortError(new Error(TRANSFER_ABORTED))).toBe(true);
    expect(isTransferAbortError(new Error('network'))).toBe(false);
  });

  it('abortable resolves when the promise settles before abort', async () => {
    const ac = new AbortController();
    await expect(abortable(Promise.resolve(42), ac.signal)).resolves.toBe(42);
  });

  it('abortable rejects when the signal aborts first', async () => {
    const ac = new AbortController();
    const pending = abortable(
      new Promise((resolve) => {
        setTimeout(() => resolve('late'), 500);
      }),
      ac.signal,
    );
    ac.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('abortable rejects immediately if signal already aborted', async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(abortable(Promise.resolve(1), ac.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});