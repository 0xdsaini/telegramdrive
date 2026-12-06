import { runBatchDocumentUpload } from './batchDocumentUpload';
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
const { closeUploadBatchSession } = jest.requireMock('../mtproto/uploadBatchSession');

const gram = {};
const telegramClient = { _gram: gram };

const makeItem = (name) => ({
  file: new File(['x'], name, { type: 'text/plain' }),
  key: name,
  displayName: name,
});

describe('runBatchDocumentUpload abort', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sendDocumentMtproto.mockImplementation(async (_gram, _chatId, file) => ({
      id: file.name.length,
    }));
  });

  it('passes abort signal through to sendDocumentMtproto', async () => {
    const ac = new AbortController();
    const items = [makeItem('a.txt')];

    await runBatchDocumentUpload({
      telegramClient,
      chatId: 1,
      items,
      concurrency: 1,
      signal: ac.signal,
    });

    expect(sendDocumentMtproto).toHaveBeenCalledTimes(1);
    expect(sendDocumentMtproto.mock.calls[0][3].signal).toBe(ac.signal);
  });

  it('returns aborted=true and keeps partial counts when upload is cancelled mid-batch', async () => {
    sendDocumentMtproto.mockImplementation(async (_gram, _chatId, file, opts) => {
      if (file.name === 'slow.txt') {
        return new Promise((resolve, reject) => {
          const onAbort = () => reject(createTransferAbortError());
          opts.signal.addEventListener('abort', onAbort);
          setTimeout(() => {
            opts.signal.removeEventListener('abort', onAbort);
            resolve({ id: 99 });
          }, 400);
        });
      }
      return { id: 1 };
    });

    const ac = new AbortController();
    const items = [makeItem('fast.txt'), makeItem('slow.txt'), makeItem('never.txt')];

    const resultPromise = runBatchDocumentUpload({
      telegramClient,
      chatId: 1,
      items,
      concurrency: 1,
      signal: ac.signal,
    });

    setTimeout(() => ac.abort(), 40);

    const result = await resultPromise;
    expect(result.aborted).toBe(true);
    expect(result.uploaded).toBe(1);
    expect(result.total).toBe(3);
    expect(closeUploadBatchSession).toHaveBeenCalled();
    expect(sendDocumentMtproto.mock.calls.map((c) => c[2].name)).toEqual([
      'fast.txt',
      'slow.txt',
    ]);
    expect(sendDocumentMtproto.mock.calls.some((c) => c[2].name === 'never.txt')).toBe(false);
  });
});