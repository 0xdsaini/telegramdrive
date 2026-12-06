const CHANNEL_NAME = 'telegramdrive-leader-v1';

let requestSeq = 0;
let serverDispose = null;

/**
 * @param {(type: string, payload: unknown) => Promise<unknown>} handler
 */
export function startLeaderRpcServer(handler) {
  stopLeaderRpcServer();
  const bc = new BroadcastChannel(CHANNEL_NAME);
  bc.onmessage = async (event) => {
    const { id, type, payload } = event.data || {};
    if (!id || !type) {
      return;
    }
    try {
      const result = await handler(type, payload);
      bc.postMessage({ replyTo: id, result });
    } catch (error) {
      bc.postMessage({
        replyTo: id,
        error: error?.message || String(error),
      });
    }
  };
  serverDispose = () => {
    bc.close();
    serverDispose = null;
  };
  return serverDispose;
}

export function stopLeaderRpcServer() {
  serverDispose?.();
}

/**
 * @param {string} type
 * @param {unknown} [payload]
 * @param {number} [timeoutMs]
 */
export function leaderRpcRequest(type, payload, timeoutMs = 12_000) {
  return new Promise((resolve, reject) => {
    const id = ++requestSeq;
    const bc = new BroadcastChannel(CHANNEL_NAME);
    const timer = setTimeout(() => {
      bc.close();
      reject(new Error('Telegram Drive tab did not respond. Open your Drive tab and try again.'));
    }, timeoutMs);

    bc.onmessage = (event) => {
      if (event.data?.replyTo !== id) {
        return;
      }
      clearTimeout(timer);
      bc.close();
      if (event.data.error) {
        reject(new Error(event.data.error));
        return;
      }
      resolve(event.data.result);
    };

    bc.postMessage({ id, type, payload });
  });
}

export async function waitForLeaderRpc({ timeoutMs = 10_000, intervalMs = 400 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await leaderRpcRequest('PING', undefined, Math.min(2500, deadline - Date.now()));
      return true;
    } catch {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  return false;
}