import { createDocumentUploadQueue } from './batchDocumentUpload';
import { createTransferAbortError } from './transferAbort';

jest.mock('../mtproto/uploadBatchSession', () => ({
  createUploadBatchSession: jest.fn(async () => ({
    closed: false,
    client: {},
    scheduler: { schedule: (_d, fn) => fn() },
    senders: [{}],
  })),
  closeUploadBatchSession: jest.fn(async () => {}),
}));

jest.mock('../mtproto/uploadFileMtproto', () => ({
  prefetchFileBuffer: jest.fn(async () => null),
}));

jest.mock('../mtproto/sendDocumentMtproto', () => ({
  sendDocumentMtproto: jest.fn(),
}));

const { sendDocumentMtproto } = jest.requireMock('../mtproto/sendDocumentMtproto');
const { createUploadBatchSession } = jest.requireMock('../mtproto/uploadBatchSession');

const gram = {};
const telegramClient = { _gram: gram };

const makeItem = (name) => ({
  file: new File(['x'], name, { type: 'text/plain' }),
  key: name,
  displayName: name,
});

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const waitFor = async (predicate, timeoutMs = 1000) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((r) => setTimeout(r, 5));
  }
};

describe('createDocumentUploadQueue', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('appends newly dropped files to the active queue without aborting the first upload', async () => {
    const gates = {
      'a.txt': deferred(),
      'b.txt': deferred(),
    };
    sendDocumentMtproto.mockImplementation(async (_gram, _chatId, file) => {
      await gates[file.name].promise;
      return { id: file.name === 'a.txt' ? 101 : 102 };
    });

    let queue;
    queue = createDocumentUploadQueue({
      telegramClient,
      chatId: 1,
      concurrency: 1,
      onIdle: () => queue.close(),
    });

    queue.enqueue([makeItem('a.txt')]);
    await waitFor(() => sendDocumentMtproto.mock.calls.length === 1);

    queue.enqueue([makeItem('b.txt')]);
    gates['a.txt'].resolve();
    await waitFor(() => sendDocumentMtproto.mock.calls.length === 2);
    gates['b.txt'].resolve();

    const result = await queue.done;
    expect(createUploadBatchSession).toHaveBeenCalledTimes(1);
    expect(sendDocumentMtproto.mock.calls.map((c) => c[2].name)).toEqual(['a.txt', 'b.txt']);
    expect(result.uploaded).toBe(2);
    expect(result.total).toBe(2);
    expect(result.aborted).toBe(false);
    expect(result.errors).toEqual([]);
  });

  it('routes progress totals through the same queue and cancels queued items on abort', async () => {
    const gates = {
      'a.txt': deferred(),
      'b.txt': deferred(),
      'c.txt': deferred(),
    };
    sendDocumentMtproto.mockImplementation(async (_gram, _chatId, file, opts) => {
      if (file.name === 'a.txt') {
        await new Promise((resolve, reject) => {
          const onAbort = () => reject(createTransferAbortError());
          opts.signal.addEventListener('abort', onAbort, { once: true });
          gates['a.txt'].promise.then(() => {
            opts.signal.removeEventListener('abort', onAbort);
            resolve();
          });
        });
      } else {
        await gates[file.name].promise;
      }
      return { id: file.name.length };
    });

    const ac = new AbortController();
    const progress = [];
    let queue;
    queue = createDocumentUploadQueue({
      telegramClient,
      chatId: 1,
      concurrency: 1,
      signal: ac.signal,
      onProgress: (p) => progress.push(p),
      onIdle: () => queue.close(),
    });

    queue.enqueue([makeItem('a.txt')]);
    await waitFor(() => sendDocumentMtproto.mock.calls.length === 1);
    queue.enqueue([makeItem('b.txt'), makeItem('c.txt')]);
    ac.abort();

    const result = await queue.done;
    expect(result.aborted).toBe(true);
    expect(result.uploaded).toBe(0);
    expect(result.total).toBe(3);
    expect(sendDocumentMtproto.mock.calls.map((c) => c[2].name)).toEqual(['a.txt']);
  });
});
