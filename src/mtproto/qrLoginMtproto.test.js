import { bytesToBase64Url, loginTokenToQrUrl } from './qrLoginMtproto';

describe('qrLoginMtproto', () => {
  it('encodes login token URLs without base64url Buffer encoding', () => {
    const token = Buffer.from([0xfb, 0xff, 0xfe]);
    expect(bytesToBase64Url(token)).toBe('-__-');
    expect(loginTokenToQrUrl(token)).toBe('tg://login?token=-__-');
  });
});