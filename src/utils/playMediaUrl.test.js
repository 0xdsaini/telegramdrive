import {
  buildPlayMediaPageUrl,
  parsePlayMediaFromLocation,
} from './playMediaUrl';

describe('playMediaUrl', () => {
  it('parses playmedia and chat query params', () => {
    const parsed = parsePlayMediaFromLocation({
      search: '?playmedia=12345&chat=67890&title=clip.mp4',
    });
    expect(parsed).toEqual({
      chatId: 67890,
      messageId: 12345,
      title: 'clip.mp4',
    });
  });

  it('parses message_id and chat_id aliases', () => {
    const parsed = parsePlayMediaFromLocation({
      search: '?message_id=99&chat_id=-1001',
    });
    expect(parsed).toEqual({ chatId: -1001, messageId: 99, title: undefined });
  });

  it('returns null when params missing', () => {
    expect(parsePlayMediaFromLocation({ search: '?playmedia=1' })).toBeNull();
  });

  it('builds canonical play URL', () => {
    const url = buildPlayMediaPageUrl({
      chatId: 10,
      messageId: 20,
      title: 'a.mp4',
    });
    expect(url).toContain('playmedia=20');
    expect(url).toContain('chat=10');
    expect(url).toContain('title=a.mp4');
  });
});
describe('playMediaUrl start time (?t=)', () => {
  it('parses t as seconds', () => {
    expect(
      parsePlayMediaFromLocation({ search: '?playmedia=1&chat=2&t=90' }).startAt,
    ).toBe(90);
    expect(
      parsePlayMediaFromLocation({ search: '?playmedia=1&chat=2&t=12.5' }).startAt,
    ).toBe(12.5);
  });

  it('ignores missing or invalid t', () => {
    expect(parsePlayMediaFromLocation({ search: '?playmedia=1&chat=2' }).startAt).toBeUndefined();
    expect(parsePlayMediaFromLocation({ search: '?playmedia=1&chat=2&t=-5' }).startAt).toBeUndefined();
    expect(parsePlayMediaFromLocation({ search: '?playmedia=1&chat=2&t=1m30s' }).startAt).toBeUndefined();
  });
});
