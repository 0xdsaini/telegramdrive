import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions';
import { TELEGRAM_API_ID, TELEGRAM_API_HASH } from '../components/TelegramMessenger/constants';
import { createTdlibCompatShim } from './tdlibCompatShim';
import { isAuthKeyDuplicatedError } from '../utils/gramErrors';

const SESSION_KEY = 'gramjs_string_session';

/**
 * GramJS MTProto client. Exposes legacy `send({ '@type' })` for older call sites plus `beginQrLogin()` etc.
 */
export async function createGramTelegramClient() {
  const savedSession = localStorage.getItem(SESSION_KEY) || '';
  const session = new StringSession(savedSession);
  const apiId = Number(TELEGRAM_API_ID);
  const apiHash = TELEGRAM_API_HASH;

  const gram = new TelegramClient(session, apiId, apiHash, {
    connectionRetries: 8,
    requestRetries: 5,
    /** Avoid ~10s connect stalls that showed up as periodic upload throttling in Activity Monitor */
    timeout: 60,
    useWSS: true,
  });

  const saveSession = () => {
    const s = gram.session.save();
    if (s) localStorage.setItem(SESSION_KEY, s);
  };

  try {
    await gram.connect();
  } catch (error) {
    if (isAuthKeyDuplicatedError(error)) {
      clearGramSession();
      throw new Error(
        'Telegram session conflict (AUTH_KEY_DUPLICATED). Use one Drive tab only; close other tabs, refresh, and sign in again.',
      );
    }
    throw error;
  }

  const compat = createTdlibCompatShim(gram, {
    apiId,
    apiHash,
    saveSession,
    onAuthReady: () => {
      if (typeof compat.onUpdate === 'function') {
        compat.onUpdate({
          '@type': 'updateAuthorizationState',
          authorization_state: { '@type': 'authorizationStateReady' },
        });
      }
    },
  });

  if (await gram.checkAuthorization()) {
    saveSession();
    compat._setAuthorized(true);
  }

  return compat;
}

export function clearGramSession() {
  localStorage.removeItem(SESSION_KEY);
}