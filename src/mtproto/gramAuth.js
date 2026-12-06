import { runQrLoginLoop } from './qrLoginMtproto';

/** @typedef {import('./gramTelegramClient').GramCompatClient} GramCompatClient */

/**
 * Start QR login (MTProto). Prefer this over legacy compat `send()` @types.
 * @param {GramCompatClient} client
 */
export function beginQrLogin(client) {
  if (!client?.beginQrLogin) {
    throw new Error('Telegram client does not support MTProto QR login');
  }
  return client.beginQrLogin();
}

export function cancelQrLogin(client) {
  client?.cancelQrLogin?.();
}

export function submitQrPassword(client, password) {
  if (!client?.submitQrPassword) {
    throw new Error('Telegram client does not support password submit');
  }
  return client.submitQrPassword(password);
}

/**
 * Wires QR loop onto a GramJS client inside the compat wrapper.
 * Called from `createTdlibCompatShim`.
 */
export function attachQrLoginToShim(shim, gram, { apiId, apiHash, saveSession, onAuthReady, emit }) {
  let qrLoginCancelled = false;
  let qrLoginRunning = false;
  let resolveQrPassword = null;
  let rejectQrPassword = null;
  /** @type {Set<(link: string) => void>} */
  const qrLinkHandlers = new Set();

  shim.addQrLoginLinkHandler = (handler) => {
    if (typeof handler !== 'function') {
      return () => {};
    }
    qrLinkHandlers.add(handler);
    return () => qrLinkHandlers.delete(handler);
  };

  shim.setQrLoginListeners = (listeners) => {
    if (listeners?.onLink) {
      shim.addQrLoginLinkHandler(listeners.onLink);
    }
  };

  const cancelInternal = () => {
    qrLoginCancelled = true;
    qrLoginRunning = false;
    if (rejectQrPassword) {
      rejectQrPassword(new Error('AUTH_USER_CANCEL'));
      resolveQrPassword = null;
      rejectQrPassword = null;
    }
  };

  const completeAuth = () => {
    shim._setAuthorized(true);
    saveSession();
    onAuthReady();
  };

  shim.beginQrLogin = () => {
    if (qrLoginRunning) {
      return Promise.resolve();
    }
    qrLoginCancelled = false;
    qrLoginRunning = true;

    return runQrLoginLoop(gram, {
      apiId,
      apiHash,
      shouldCancel: () => qrLoginCancelled,
      onQrLink: (link) => {
        qrLinkHandlers.forEach((handler) => {
          try {
            handler(link);
          } catch (e) {
            console.error('QR link handler error:', e);
          }
        });
        emit({ '@type': 'updateQrLoginLink', link });
      },
      onPasswordNeeded: (hint) => {
        emit({
          '@type': 'updateNeedsTwoFactor',
          password_hint: hint || '',
        });
        return new Promise((resolve, reject) => {
          resolveQrPassword = resolve;
          rejectQrPassword = reject;
        });
      },
    })
      .then((result) => {
        if (result.status === 'authorized') {
          completeAuth();
        }
      })
      .catch((err) => {
        if (!qrLoginCancelled) {
          console.error('MTProto QR login failed:', err);
          throw err;
        }
      })
      .finally(() => {
        qrLoginRunning = false;
        resolveQrPassword = null;
        rejectQrPassword = null;
      });
  };

  shim.cancelQrLogin = () => {
    cancelInternal();
  };

  shim.submitQrPassword = async (password) => {
    if (resolveQrPassword) {
      const resolve = resolveQrPassword;
      resolveQrPassword = null;
      rejectQrPassword = null;
      resolve(password);
      return;
    }
    await gram.signInWithPassword(
      { apiId, apiHash },
      {
        password: async () => password,
        onError: async (error) => {
          console.error('2FA error:', error);
          return true;
        },
      },
    );
    shim._setAuthorized(true);
    saveSession();
    onAuthReady();
  };
}