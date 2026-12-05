import { getAppPhase } from './appPhase';

describe('getAppPhase', () => {
  const readyFlags = {
    isFileStructureLoaded: true,
    isThumbsStoreLoaded: true,
  };

  it('shows connecting while client boots', () => {
    expect(
      getAppPhase({
        clientStatus: 'connecting',
        isConnected: false,
        selectedChatId: 1,
        ...readyFlags,
      }),
    ).toBe('connecting');
  });

  it('shows drive when fully ready', () => {
    expect(
      getAppPhase({
        clientStatus: 'ready',
        isConnected: true,
        selectedChatId: 1,
        ...readyFlags,
      }),
    ).toBe('drive');
  });

  it('shows syncing when metadata not loaded', () => {
    expect(
      getAppPhase({
        clientStatus: 'ready',
        isConnected: true,
        selectedChatId: 1,
        isFileStructureLoaded: false,
        isThumbsStoreLoaded: true,
      }),
    ).toBe('syncing');
  });
});