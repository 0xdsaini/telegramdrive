import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  buildExplorerGridItems,
  countGridColumns,
  gridItemsSignature,
  interpretExplorerKey,
  moveSelectionInGrid,
  resolveSelectionAfterPathChange,
  selectionIndexForItemKey,
  shouldIgnoreExplorerShortcuts,
} from '../../utils/explorerKeyboardNav';

export function useExplorerKeyboardNav({
  currentFolder,
  currentPath,
  onOpenFolder,
  onOpenFile,
  onGoParent,
  highlightExitedFolderOnUpRef,
  streamOpen,
  streamPreviewWindowed = false,
  onPreviewItem,
  untrackedPanelOpen,
}) {
  const items = useMemo(() => buildExplorerGridItems(currentFolder), [currentFolder]);
  const itemsSig = useMemo(() => gridItemsSignature(items), [items]);

  const [selectedIndex, setSelectedIndex] = useState(null);
  const itemRefs = useRef([]);
  const selectedIndexRef = useRef(selectedIndex);
  const itemsRef = useRef(items);
  const previousPathRef = useRef(currentPath);
  const selectedItemKeyRef = useRef(null);

  selectedIndexRef.current = selectedIndex;
  itemsRef.current = items;

  useEffect(() => {
    const idx = selectedIndex;
    if (idx == null || idx < 0 || idx >= items.length) {
      selectedItemKeyRef.current = null;
    } else {
      selectedItemKeyRef.current = items[idx]?.key ?? null;
    }
  }, [selectedIndex, items]);

  useLayoutEffect(() => {
    const oldPath = previousPathRef.current;
    const newPath = currentPath;

    if (oldPath !== newPath) {
      const highlightExitedFolderOnUp = Boolean(highlightExitedFolderOnUpRef?.current);
      if (highlightExitedFolderOnUpRef) {
        highlightExitedFolderOnUpRef.current = false;
      }
      const restored = resolveSelectionAfterPathChange(oldPath, newPath, items, {
        highlightExitedFolderOnUp,
      });
      setSelectedIndex(restored ?? null);
      previousPathRef.current = newPath;
      selectedItemKeyRef.current = null;
      return;
    }

    const key = selectedItemKeyRef.current;
    setSelectedIndex((current) => {
      if (key) {
        const byKey = selectionIndexForItemKey(items, key);
        if (byKey != null) {
          return byKey;
        }
      }
      if (current != null && current >= items.length) {
        return null;
      }
      return current;
    });
  }, [currentPath, itemsSig, items]);

  useEffect(() => {
    itemRefs.current = itemRefs.current.slice(0, items.length);
  }, [items.length]);

  useEffect(() => {
    if (selectedIndex == null || selectedIndex < 0 || selectedIndex >= items.length) {
      return;
    }
    const el = itemRefs.current[selectedIndex];
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selectedIndex, items.length]);

  const setItemRef = useCallback((index) => {
    return (el) => {
      itemRefs.current[index] = el;
    };
  }, []);

  const selectIndex = useCallback((index) => {
    setSelectedIndex(index);
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      // A windowed (Space) preview keeps the grid live: arrows move the selection
      // and the preview follows it. Any other open player blocks explorer keys.
      if (
        shouldIgnoreExplorerShortcuts(event, {
          streamOpen: streamOpen && !streamPreviewWindowed,
          untrackedPanelOpen,
        })
      ) {
        return;
      }

      const action = interpretExplorerKey(event);
      if (!action) {
        return;
      }

      // A toolbar button clicked earlier keeps focus and shows a focus ring once
      // arrow keys are used. Hand focus back to the grid so only the selection shows.
      const active = document.activeElement;
      if (active && active.tagName === 'BUTTON') {
        active.blur();
      }

      const gridItems = itemsRef.current;
      const length = gridItems.length;

      if (action === 'prev' || action === 'next' || action === 'up' || action === 'down') {
        if (length === 0) {
          return;
        }
        event.preventDefault();
        // Measure the rendered grid so columns follow the real layout (resize,
        // video-tile width, mobile single column).
        const rowTops = itemRefs.current
          .slice(0, length)
          .map((el) => (el ? Math.round(el.getBoundingClientRect().top) : null));
        const columns = countGridColumns(rowTops);
        if (streamOpen) {
          const next = moveSelectionInGrid(action, selectedIndexRef.current, length, columns);
          if (next == null || next === selectedIndexRef.current) {
            return;
          }
          selectedIndexRef.current = next;
          setSelectedIndex(next);
          onPreviewItem?.(gridItems[next]);
          return;
        }
        setSelectedIndex((prev) => moveSelectionInGrid(action, prev, length, columns));
        return;
      }

      // Other keys are not handled while a preview is open.
      if (streamOpen) {
        return;
      }

      const openSelectedItem = (opts) => {
        const idx = selectedIndexRef.current;
        if (idx == null || idx < 0 || idx >= length) {
          return false;
        }
        const item = gridItems[idx];
        if (!item) {
          return false;
        }
        if (item.type === 'folder') {
          // Space is preview-only: it never opens folders (Enter does).
          if (opts?.windowed) {
            return false;
          }
          onOpenFolder?.(item.name);
        } else {
          onOpenFile?.(item.name, opts);
        }
        return true;
      };

      if (action === 'cmdOpenItem') {
        if (length === 0) {
          return;
        }
        event.preventDefault();
        if (selectedIndexRef.current == null) {
          setSelectedIndex(0);
          return;
        }
        openSelectedItem();
        return;
      }

      if (action === 'openItem') {
        if (length === 0) {
          return;
        }
        const idx = selectedIndexRef.current;
        if (idx == null || idx < 0 || idx >= length) {
          return;
        }
        event.preventDefault();
        // Holding Space must not keep re-opening the item.
        if (event.key === ' ' && event.repeat) {
          return;
        }
        // Space opens in the normal (windowed) player, not fullscreen.
        openSelectedItem(event.key === ' ' ? { windowed: true } : undefined);
        return;
      }

      if (action === 'clearSelection') {
        if (selectedIndexRef.current == null) {
          return;
        }
        event.preventDefault();
        setSelectedIndex(null);
        return;
      }

      if (action === 'goParent') {
        if (currentPath === '/') {
          return;
        }
        event.preventDefault();
        onGoParent?.();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    streamOpen,
    streamPreviewWindowed,
    onPreviewItem,
    untrackedPanelOpen,
    currentPath,
    onOpenFolder,
    onOpenFile,
    onGoParent,
  ]);

  return {
    selectedIndex,
    setSelectedIndex: selectIndex,
    setItemRef,
    gridItems: items,
  };
}