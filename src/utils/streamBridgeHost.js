import { requestMtprotoFilePart, cancelMtprotoFilePartRequests } from '../mtproto/requestFilePartMtproto';
import { DOWNLOAD_WORKERS } from '../mtproto/downloadConcurrency';
import { streamDebug, streamDebugError } from './streamDebug';

let partRequestsInflight = 0;

/**
 * Drive-tab only: satisfies STREAM_REQUEST_PART from the service worker.
 * @param {MessageEvent} event
 * @param {() => *} getActiveClient
 */
export function handleStreamRequestHost(event, getActiveClient) {
  const { payload } = event.data;
  const port = event.ports?.[0];

  streamDebug('bridge-host', 'STREAM_REQUEST_PART received', payload);

  if (!port) {
    streamDebugError('bridge-host', 'STREAM_REQUEST_PART missing MessagePort', event.data);
    return;
  }
  if (!payload) {
    port.postMessage({ error: 'Missing payload' });
    return;
  }

  const activeClient = getActiveClient();
  if (!activeClient?._gram) {
    streamDebugError('bridge-host', 'STREAM_REQUEST_PART: MTProto client not set', payload);
    port.postMessage({ error: 'Telegram client not ready' });
    return;
  }

  const { fileId, size, offset, limit, messageId, chatId } = payload;
  const t0 = performance.now();
  const gram = activeClient._gram;
  (async () => {
    partRequestsInflight += 1;
    try {
      const bytes = await requestMtprotoFilePart(gram, fileId, size, offset, limit, {
        messageId,
        chatId,
      });
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      streamDebug('bridge-host', 'STREAM_REQUEST_PART OK', {
        fileId,
        offset,
        limit,
        byteLength: buffer.byteLength,
        ms: Math.round(performance.now() - t0),
        inflight: partRequestsInflight,
        workers: DOWNLOAD_WORKERS,
      });
      port.postMessage({ bytes: buffer }, [buffer]);
    } catch (error) {
      streamDebugError('bridge-host', 'STREAM_REQUEST_PART failed', error);
      port.postMessage({ error: error.message || String(error) });
    } finally {
      partRequestsInflight = Math.max(0, partRequestsInflight - 1);
    }
  })();
}

export function cancelStreamPartsHost(fileId) {
  cancelMtprotoFilePartRequests(fileId);
}