import { isStreamableMediaFileName } from './mimeTypes';

const FOCUSABLE_FORM_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);

/**
 * Flat grid order: subfolders first, then files (matches FileExplorer render).
 */
export function buildExplorerGridItems(currentFolder) {
  if (!currentFolder) {
    return [];
  }

  const items = [];

  if (currentFolder.subfolders && Array.isArray(currentFolder.subfolders)) {
    for (const folder of currentFolder.subfolders) {
      items.push({
        type: 'folder',
        name: folder.name,
        key: `folder:${folder.name}`,
      });
    }
  }

  if (currentFolder.files && Array.isArray(currentFolder.files)) {
    for (const file of currentFolder.files) {
      items.push({
        type: 'file',
        name: file.filename,
        key: `file:${file.filename}`,
      });
    }
  }

  return items;
}

/** Next streamable media file after `currentFileName` in explorer grid order (folders included). */
export function nextGridStreamableFileName(currentFolder, currentFileName) {
  if (!currentFolder || !currentFileName) return null;
  const items = buildExplorerGridItems(currentFolder);
  const currentIdx = items.findIndex(
    (item) => item.type === 'file' && item.name === currentFileName,
  );
  if (currentIdx < 0) return null;
  for (let i = currentIdx + 1; i < items.length; i += 1) {
    const item = items[i];
    if (item.type === 'file' && isStreamableMediaFileName(item.name)) {
      return item.name;
    }
  }
  return null;
}

export function gridItemsSignature(items) {
  return items.map((item) => item.key).join('\0');
}

export function pathSegments(path) {
  if (!path || path === '/') {
    return [];
  }
  return path.split('/').filter(Boolean);
}

/**
 * Finder-style selection after changing folders: highlight the folder you left
 * when navigating up; clear when entering a child folder.
 * @returns {number|null|undefined} index to select, null to clear, undefined if path unchanged
 */
export function selectionIndexAfterPathChange(oldPath, newPath, items) {
  if (oldPath === newPath) {
    return undefined;
  }

  const oldSegs = pathSegments(oldPath);
  const newSegs = pathSegments(newPath);

  if (newSegs.length < oldSegs.length) {
    const folderName = oldSegs[newSegs.length];
    if (!folderName) {
      return null;
    }
    const key = `folder:${folderName}`;
    const idx = items.findIndex((item) => item.key === key);
    return idx >= 0 ? idx : null;
  }

  if (newSegs.length > oldSegs.length) {
    return null;
  }

  return null;
}

/**
 * Grid selection after a path change, honoring whether keyboard go-parent should
 * highlight the folder that was exited (Finder-style).
 * @returns {number|null|undefined}
 */
export function resolveSelectionAfterPathChange(
  oldPath,
  newPath,
  items,
  { highlightExitedFolderOnUp = false } = {},
) {
  if (oldPath === newPath) {
    return undefined;
  }

  const oldSegs = pathSegments(oldPath);
  const newSegs = pathSegments(newPath);

  if (newSegs.length < oldSegs.length && !highlightExitedFolderOnUp) {
    return null;
  }

  return selectionIndexAfterPathChange(oldPath, newPath, items);
}

export function selectionIndexForItemKey(items, key) {
  if (!key) {
    return null;
  }
  const idx = items.findIndex((item) => item.key === key);
  return idx >= 0 ? idx : null;
}

export function clampIndex(index, length) {
  if (length <= 0) {
    return null;
  }
  if (index == null || Number.isNaN(index)) {
    return 0;
  }
  return Math.max(0, Math.min(index, length - 1));
}

export function moveSelection(delta, index, length) {
  if (length <= 0) {
    return null;
  }
  const base = index == null ? (delta > 0 ? -1 : 0) : index;
  return clampIndex(base + delta, length);
}

/**
 * Number of grid columns, inferred from the vertical position of each rendered
 * item (in DOM order). Items sharing the first item's row top form row 0.
 * @param {Array<number|null|undefined>} rowTops
 * @returns {number} at least 1
 */
export function countGridColumns(rowTops) {
  if (!Array.isArray(rowTops) || rowTops.length === 0) {
    return 1;
  }
  const first = rowTops[0];
  if (first == null) {
    return 1;
  }
  let cols = 0;
  for (const top of rowTops) {
    if (top == null || Math.abs(top - first) > 1) {
      break;
    }
    cols += 1;
  }
  return Math.max(1, cols);
}

/**
 * Finder-style 2D movement in a grid laid out row by row.
 * - left/right: previous / next item (wraps linearly)
 * - up/down: same column one row up / down. Down from a short last row jumps
 *   to the last item; up on the first row stays put.
 * @param {'prev'|'next'|'up'|'down'} direction
 * @returns {number|null}
 */
export function moveSelectionInGrid(direction, index, length, columns = 1) {
  if (length <= 0) {
    return null;
  }
  const cols = Math.max(1, columns);
  if (index == null || Number.isNaN(index)) {
    return 0;
  }
  const idx = clampIndex(index, length);

  if (direction === 'prev') {
    return clampIndex(idx - 1, length);
  }
  if (direction === 'next') {
    return clampIndex(idx + 1, length);
  }
  if (direction === 'up') {
    return idx - cols >= 0 ? idx - cols : idx;
  }
  if (direction === 'down') {
    if (idx + cols < length) {
      return idx + cols;
    }
    const row = Math.floor(idx / cols);
    const lastRow = Math.floor((length - 1) / cols);
    return row < lastRow ? length - 1 : idx;
  }
  return idx;
}

export function shouldIgnoreExplorerShortcuts(event, { streamOpen, untrackedPanelOpen } = {}) {
  if (streamOpen || untrackedPanelOpen) {
    return true;
  }
  if (event?.defaultPrevented) {
    return true;
  }

  const target = event?.target;
  if (!target || typeof target !== 'object') {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  const tag = target.tagName;
  if (tag === 'BUTTON') {
    // A focused button (e.g. after clicking "Sort by name") must not block
    // navigation keys. Only Enter is left alone, since it activates the button.
    return event?.key === 'Enter';
  }
  if (FOCUSABLE_FORM_TAGS.has(tag)) {
    return true;
  }

  if (target.closest?.('.file-card-menu-panel')) {
    return true;
  }

  return false;
}

const EXPLORER_CLEAR_SELECTION_BLOCK_SELECTOR = [
  '.file-item',
  '.parent-folder-drop-area',
  '.action-buttons',
  '.untracked-files-sheet',
  'button',
  'a',
  'input',
  'textarea',
  'select',
  '[role="menu"]',
].join(',');

/** True when a click/tap target is empty explorer chrome (clear grid selection). */
export function shouldClearExplorerGridSelection(target) {
  if (!target || typeof target !== 'object') {
    return false;
  }
  if (typeof target.closest !== 'function') {
    return false;
  }
  return !target.closest(EXPLORER_CLEAR_SELECTION_BLOCK_SELECTOR);
}

/**
 * @returns {'prev'|'next'|'up'|'down'|'openItem'|'cmdOpenItem'|'goParent'|'clearSelection'|null}
 */
export function interpretExplorerKey(event) {
  const key = event?.key;
  if (!key) {
    return null;
  }

  const mod = Boolean(event.metaKey || event.ctrlKey);

  if (mod && (key === 'ArrowDown' || key === 'Down')) {
    return 'cmdOpenItem';
  }
  if (mod && (key === 'ArrowUp' || key === 'Up')) {
    return 'goParent';
  }

  if (key === 'Enter' && !mod && !event.shiftKey && !event.altKey) {
    return 'openItem';
  }
  if (key === ' ' && !mod && !event.shiftKey && !event.altKey) {
    return 'openItem';
  }
  if (key === 'Escape' && !mod) {
    return 'clearSelection';
  }
  if (key === 'Backspace' && !mod && !event.shiftKey && !event.altKey) {
    return 'goParent';
  }

  if (key === 'ArrowUp') {
    return 'up';
  }
  if (key === 'ArrowDown') {
    return 'down';
  }
  if (key === 'ArrowLeft') {
    return 'prev';
  }
  if (key === 'ArrowRight') {
    return 'next';
  }

  return null;
}