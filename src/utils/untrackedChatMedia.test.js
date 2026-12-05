import {
  messageHasPlayableFileContent,
  messageMatchesRequestedFile,
  messageEligibleForUntrackedScan,
  fetchUntrackedHistoryBatch,
  appendMessagesById,
} from './untrackedChatMedia';

describe('messageMatchesRequestedFile', () => {
  it('matches when Telegram replaces dots with underscores', () => {
    const localName = 'Emily.In.Paris.S03E10.Charade.720p.10Bit.Hindi.English.Esubs.Mov';
    const telegramName = 'Emily_In_Paris_S03E10_Charade_720p_10Bit_Hindi_English_Esubs_Mov';
    const message = {
      id: 42,
      content: {
        '@type': 'messageDocument',
        document: { file_name: telegramName },
      },
    };
    expect(messageMatchesRequestedFile(message, localName)).toBe(true);
  });

  it('rejects unrelated names even after Telegram normalization', () => {
    const message = {
      content: {
        '@type': 'messageDocument',
        document: { file_name: 'other_file_mkv' },
      },
    };
    expect(messageMatchesRequestedFile(message, 'my.movie.mkv')).toBe(false);
  });
});

describe('messageHasPlayableFileContent', () => {
  it('accepts document messages', () => {
    expect(
      messageHasPlayableFileContent({
        content: { '@type': 'messageDocument' },
      }),
    ).toBe(true);
  });

  it('rejects plain text', () => {
    expect(
      messageHasPlayableFileContent({
        content: { '@type': 'messageText' },
      }),
    ).toBe(false);
  });
});

describe('messageEligibleForUntrackedScan', () => {
  it('skips metadata.json system document', () => {
    const message = {
      id: 1,
      content: {
        '@type': 'messageDocument',
        document: { file_name: 'metadata.json' },
      },
    };
    expect(messageEligibleForUntrackedScan(message)).toBe(false);
  });

  it('includes normal documents', () => {
    const message = {
      id: 2,
      content: {
        '@type': 'messageDocument',
        document: { file_name: 'clip.mp4' },
      },
    };
    expect(messageEligibleForUntrackedScan(message)).toBe(true);
  });
});

describe('fetchUntrackedHistoryBatch', () => {
  const doc = (id, name = 'file.bin') => ({
    id,
    content: {
      '@type': 'messageDocument',
      document: { file_name: name },
    },
  });

  it('paginates with from_message_id of oldest message in the page', async () => {
    const page1 = [
      doc(300),
      { id: 299, content: { '@type': 'messageText', text: { text: 'hi' } } },
      doc(298, 'older.mkv'),
    ];
  for (let i = 297; i >= 201; i -= 1) {
      page1.push({ id: i, content: { '@type': 'messageText', text: { text: 'x' } } });
    }

    const page2 = [doc(200), doc(199)];

    const send = jest.fn(async (req) => {
      if (req['@type'] !== 'getChatHistory') {
        throw new Error(req['@type']);
      }
      if (req.from_message_id === 0) {
        return { messages: page1 };
      }
      if (req.from_message_id === 201) {
        return { messages: page2 };
      }
      return { messages: [] };
    });

    const client = { send };
    const first = await fetchUntrackedHistoryBatch(client, -100123, { limit: 100 });
    expect(first.historyPageSize).toBe(100);
    expect(first.hasMore).toBe(true);
    expect(first.nextOffsetMessageId).toBe(201);
    expect(first.messages.map((m) => m.id)).toEqual([300, 298]);

    let byId = appendMessagesById(new Map(), first.messages);
    const second = await fetchUntrackedHistoryBatch(client, -100123, {
      offsetMessageId: first.nextOffsetMessageId,
      limit: 100,
    });
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ from_message_id: 201, chat_id: -100123 }),
    );
    expect(second.hasMore).toBe(false);
    byId = appendMessagesById(byId, second.messages);
    expect([...byId.keys()].sort((a, b) => b - a)).toEqual([300, 298, 200, 199]);
  });
});