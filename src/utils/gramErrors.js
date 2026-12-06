export function isAuthKeyDuplicatedError(error) {
  const msg = error?.errorMessage || error?.message || String(error ?? '');
  return (
    /AUTH_KEY_DUPLICATED/i.test(msg)
    || (/\b406\b/.test(msg) && /AUTH_KEY/i.test(msg))
  );
}