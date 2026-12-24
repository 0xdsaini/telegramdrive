import {
  buildExplorerGridItems,
  clampIndex,
  interpretExplorerKey,
  moveSelection,
  nextGridStreamableFileName,
  resolveSelectionAfterPathChange,
  selectionIndexAfterPathChange,
  shouldClearExplorerGridSelection,
  shouldIgnoreExplorerShortcuts,
} from './explorerKeyboardNav';

describe('buildExplorerGridItems', () => {
  it('orders folders before files', () => {
    const items = buildExplorerGridItems({
      subfolders: [{ name: 'a' }, { name: 'b' }],
      files: [{ filename: 'x.txt' }],
    });
    expect(items.map((i) => i.key)).toEqual(['folder:a', 'folder:b', 'file:x.txt']);
  });
});

describe('nextGridStreamableFileName', () => {
  const folder = {
    subfolders: [{ name: 'sub' }],
    files: [
      { filename: 'notes.txt' },
      { filename: 'one.mp4' },
      { filename: 'two.mkv' },
      { filename: 'song.mp3' },
    ],
  };

  it('returns the next video or audio in grid order', () => {
    expect(nextGridStreamableFileName(folder, 'one.mp4')).toBe('two.mkv');
    expect(nextGridStreamableFileName(folder, 'two.mkv')).toBe('song.mp3');
    expect(nextGridStreamableFileName(folder, 'song.mp3')).toBe(null);
    expect(nextGridStreamableFileName(folder, 'notes.txt')).toBe('one.mp4');
  });
});

describe('moveSelection', () => {
  it('clamps at bounds', () => {
    expect(moveSelection(-1, 0, 3)).toBe(0);
    expect(moveSelection(1, 2, 3)).toBe(2);
    expect(moveSelection(1, null, 3)).toBe(0);
  });
});

describe('interpretExplorerKey', () => {
  const evt = (overrides) => ({ key: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...overrides });

  it('maps navigation keys', () => {
    expect(interpretExplorerKey(evt({ key: 'ArrowDown' }))).toBe('next');
    expect(interpretExplorerKey(evt({ key: 'ArrowLeft' }))).toBe('prev');
    expect(interpretExplorerKey(evt({ key: 'Enter' }))).toBe('openItem');
    expect(interpretExplorerKey(evt({ key: 'Escape' }))).toBe('clearSelection');
    expect(interpretExplorerKey(evt({ key: 'Backspace' }))).toBe('goParent');
    expect(interpretExplorerKey(evt({ key: 'ArrowDown', metaKey: true }))).toBe('cmdOpenItem');
    expect(interpretExplorerKey(evt({ key: 'ArrowUp', ctrlKey: true }))).toBe('goParent');
  });
});

describe('shouldIgnoreExplorerShortcuts', () => {
  it('ignores when stream or panel open', () => {
    const e = { target: document.createElement('div') };
    expect(shouldIgnoreExplorerShortcuts(e, { streamOpen: true })).toBe(true);
    expect(shouldIgnoreExplorerShortcuts(e, { untrackedPanelOpen: true })).toBe(true);
  });

  it('keeps arrow navigation working when a button has focus', () => {
    const btn = document.createElement('button');
    expect(shouldIgnoreExplorerShortcuts({ key: 'ArrowDown', target: btn }, {})).toBe(false);
    expect(shouldIgnoreExplorerShortcuts({ key: 'ArrowLeft', target: btn }, {})).toBe(false);
    expect(shouldIgnoreExplorerShortcuts({ key: 'Backspace', target: btn }, {})).toBe(false);
  });

  it('still lets a focused button handle Enter', () => {
    const btn = document.createElement('button');
    expect(shouldIgnoreExplorerShortcuts({ key: 'Enter', target: btn }, {})).toBe(true);
  });

  it('still ignores keys typed into text inputs', () => {
    const input = document.createElement('input');
    expect(shouldIgnoreExplorerShortcuts({ key: 'ArrowDown', target: input }, {})).toBe(true);
  });
});

describe('clampIndex', () => {
  it('returns null for empty', () => {
    expect(clampIndex(0, 0)).toBe(null);
  });
});

describe('selectionIndexAfterPathChange', () => {
  const photosFolderItems = buildExplorerGridItems({
    subfolders: [{ name: '2024' }, { name: '2023' }],
    files: [],
  });

  it('highlights the exited folder when going up one level', () => {
    expect(selectionIndexAfterPathChange('/Photos/2024', '/Photos', photosFolderItems)).toBe(0);
  });

  it('highlights the correct folder when jumping up via breadcrumb', () => {
    const rootItems = buildExplorerGridItems({
      subfolders: [{ name: 'a' }, { name: 'b' }],
      files: [],
    });
    expect(selectionIndexAfterPathChange('/a/b/c', '/a', rootItems)).toBe(1);
    expect(selectionIndexAfterPathChange('/a/b/c', '/', rootItems)).toBe(0);
  });

  it('clears selection when entering a child folder', () => {
    expect(selectionIndexAfterPathChange('/Photos', '/Photos/2024', photosFolderItems)).toBe(null);
  });
});

describe('resolveSelectionAfterPathChange', () => {
  const photosFolderItems = buildExplorerGridItems({
    subfolders: [{ name: '2024' }, { name: '2023' }],
    files: [],
  });

  it('highlights exited folder on keyboard go-parent only when requested', () => {
    expect(
      resolveSelectionAfterPathChange('/Photos/2024', '/Photos', photosFolderItems, {
        highlightExitedFolderOnUp: true,
      }),
    ).toBe(0);
    expect(
      resolveSelectionAfterPathChange('/Photos/2024', '/Photos', photosFolderItems, {
        highlightExitedFolderOnUp: false,
      }),
    ).toBe(null);
  });

  it('clears selection on breadcrumb jump up without keyboard intent', () => {
    const rootItems = buildExplorerGridItems({
      subfolders: [{ name: 'a' }, { name: 'b' }],
      files: [],
    });
    expect(
      resolveSelectionAfterPathChange('/a/b/c', '/a', rootItems, {
        highlightExitedFolderOnUp: false,
      }),
    ).toBe(null);
  });
});

describe('shouldClearExplorerGridSelection', () => {
  it('clears on bare content background', () => {
    const root = document.createElement('div');
    root.className = 'file-explorer-content';
    const background = document.createElement('div');
    background.className = 'file-grid';
    root.appendChild(background);
    expect(shouldClearExplorerGridSelection(background)).toBe(true);
  });

  it('does not clear when clicking a grid item', () => {
    const item = document.createElement('div');
    item.className = 'file-item folder-item';
    expect(shouldClearExplorerGridSelection(item)).toBe(false);
  });

  it('does not clear when clicking empty-state upload button', () => {
    const btn = document.createElement('button');
    btn.className = 'upload-button';
    expect(shouldClearExplorerGridSelection(btn)).toBe(false);
  });
});