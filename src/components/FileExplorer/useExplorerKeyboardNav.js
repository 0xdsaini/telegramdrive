import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  buildExplorerGridItems,
  gridItemsSignature,
  interpretExplorerKey,
  moveSelection,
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
  onGridMoveUpFromFirst,
  highlightExitedFolderOnUpRef,
  streamOpen,
  untrackedPanelOpen,
  gridNavSuspended = false,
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
      if (
        gridNavSuspended
        || shouldIgnoreExplorerShortcuts(event, {
          streamOpen,
          untrackedPanelOpen,
        })
      ) {
        return;
      }

      const action = interpretExplorerKey(event);
      if (!action) {
        return;
      }

      const gridItems = itemsRef.current;
      const length = gridItems.length;

      if (action === 'prev' || action === 'next') {
        if (length === 0) {
          return;
        }
        event.preventDefault();
        const delta = action === 'next' ? 1 : -1;
        setSelectedIndex((prev) => {
          if (
            delta === -1
            && prev === 0
            && onGridMoveUpFromFirst?.()
          ) {
            return prev;
          }
          return moveSelection(delta, prev, length);
        });
        return;
      }

      const openSelectedItem = () => {
        const idx = selectedIndexRef.current;
        if (idx == null || idx < 0 || idx >= length) {
          return false;
        }
        const item = gridItems[idx];
        if (!item) {
          return false;
        }
        if (item.type === 'folder') {
          onOpenFolder?.(item.name);
        } else {
          onOpenFile?.(item.name);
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
        openSelectedItem();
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
    gridNavSuspended,
    streamOpen,
    untrackedPanelOpen,
    currentPath,
    onOpenFolder,
    onOpenFile,
    onGoParent,
    onGridMoveUpFromFirst,
  ]);

  return {
    selectedIndex,
    setSelectedIndex: selectIndex,
    setItemRef,
    gridItems: items,
  };
}