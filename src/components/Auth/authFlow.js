/**
 * Auth card router modeled on Telegram Web K (`authFlow.tsx` / `mountAuthFlow.tsx`).
 * Default card is QR (`authStateSignQr`); phone is `authStateSignIn`.
 */

const STORAGE_KEY = 'telegram-drive-auth-card';

/** @typedef {'signQr' | 'signIn' | 'authCode' | 'password'} AuthCardName */

/** @returns {AuthCardName} */
export function readPersistedAuthCard() {
  try {
    const v = sessionStorage.getItem(STORAGE_KEY);
    if (v === 'signIn' || v === 'authCode' || v === 'password' || v === 'signQr') {
      return v;
    }
  } catch {
    // ignore
  }
  return 'signQr';
}

/** @param {AuthCardName} name */
export function persistAuthCard(name) {
  try {
    sessionStorage.setItem(STORAGE_KEY, name);
  } catch {
    // ignore
  }
}

export function clearPersistedAuthCard() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}