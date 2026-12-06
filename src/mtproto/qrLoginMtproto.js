import { Api } from 'telegram';

function loginTokenBytes(token) {
  if (Buffer.isBuffer(token)) return token;
  if (token instanceof Uint8Array) return Buffer.from(token);
  return Buffer.from(token);
}

/** URL-safe base64 for `tg://login?token=` (browser Buffer has no `base64url` encoding). */
export function bytesToBase64Url(bytes) {
  return loginTokenBytes(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function loginTokenToQrUrl(token) {
  return `tg://login?token=${bytesToBase64Url(token)}`;
}

function tokensEqual(a, b) {
  const left = loginTokenBytes(a);
  const right = loginTokenBytes(b);
  return left.length === right.length && left.equals(right);
}

function loginTokenClass(result) {
  if (!result) return '';
  if (result instanceof Api.auth.LoginToken) return 'auth.LoginToken';
  if (result instanceof Api.auth.LoginTokenMigrateTo) return 'auth.LoginTokenMigrateTo';
  if (result instanceof Api.auth.LoginTokenSuccess) return 'auth.LoginTokenSuccess';
  return result.className || result._ || '';
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function exportLoginToken(gram, { apiId, apiHash }) {
  let result = await gram.invoke(
    new Api.auth.ExportLoginToken({
      apiId: Number(apiId),
      apiHash,
      exceptIds: [],
    }),
  );

  const kind = loginTokenClass(result);
  if (kind === 'auth.LoginTokenMigrateTo') {
    await gram._switchDC(result.dcId);
    result = await gram.invoke(
      new Api.auth.ImportLoginToken({ token: result.token }),
    );
  }

  return result;
}

/**
 * QR sign-in loop (same MTProto calls as Telegram Web K / `auth.exportLoginToken`).
 */
export async function runQrLoginLoop(gram, {
  apiId,
  apiHash,
  shouldCancel = () => false,
  onQrLink,
  onPasswordNeeded,
}) {
  let prevToken = null;
  const POLL_SECONDS = 3;

  while (!shouldCancel()) {
    try {
      const loginToken = await exportLoginToken(gram, { apiId, apiHash });
      const kind = loginTokenClass(loginToken);

      if (kind === 'auth.LoginTokenSuccess') {
        const auth = loginToken.authorization;
        const authKind =
          auth instanceof Api.auth.Authorization ? 'auth.Authorization' : auth?.className;
        if (authKind === 'auth.Authorization') {
          await gram.getMe().catch(() => {});
          return { status: 'authorized' };
        }
        throw new Error('QR login: missing authorization');
      }

      if (kind === 'auth.LoginToken') {
        if (!loginToken.token) {
          throw new Error('QR login: empty token');
        }
        if (!prevToken || !tokensEqual(prevToken, loginToken.token)) {
          prevToken = loginToken.token;
          onQrLink(loginTokenToQrUrl(loginToken.token));
        }

        const nowSec = Date.now() / 1000;
        const ttlMs = (loginToken.expires - nowSec) * 1000;
        const waitMs =
          ttlMs > POLL_SECONDS * 1000 ? POLL_SECONDS * 1000 : Math.max(500, ttlMs);
        await sleep(waitMs);
        continue;
      }

      throw new Error(`Unexpected auth login token: ${kind || JSON.stringify(loginToken)}`);
    } catch (err) {
      if (shouldCancel()) {
        return { status: 'cancelled' };
      }

      const code = err?.errorMessage || err?.message;
      if (code === 'AUTH_TOKEN_EXPIRED') {
        prevToken = null;
        continue;
      }

      if (code === 'SESSION_PASSWORD_NEEDED') {
        await gram.signInWithPassword(
          { apiId, apiHash },
          {
            password: (hint) => onPasswordNeeded(hint),
            onError: async (error) => {
              console.error('QR 2FA error:', error);
              return true;
            },
          },
        );
        return { status: 'authorized' };
      }

      throw err;
    }
  }

  return { status: 'cancelled' };
}