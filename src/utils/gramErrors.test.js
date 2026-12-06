import { isAuthKeyDuplicatedError } from './gramErrors';

describe('gramErrors', () => {
  it('detects AUTH_KEY_DUPLICATED', () => {
    expect(
      isAuthKeyDuplicatedError(new Error('RPCError: 406: AUTH_KEY_DUPLICATED')),
    ).toBe(true);
  });

  it('ignores unrelated errors', () => {
    expect(isAuthKeyDuplicatedError(new Error('NETWORK_ERROR'))).toBe(false);
  });
});