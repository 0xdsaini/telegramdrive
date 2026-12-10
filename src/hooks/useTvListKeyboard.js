import { useCallback, useEffect, useRef, useState } from 'react';
import { moveSelection } from '../utils/explorerKeyboardNav';
import { isTvMode } from '../utils/tvMode';

/**
 * Vertical list keyboard nav for TV group pickers (D-pad up/down, OK = Enter).
 * @param {number} length
 * @param {(index: number) => void} onActivate
 * @param {boolean} [enabled]
 */
export function useTvListKeyboard(length, onActivate, enabled = isTvMode()) {
  const [selectedIndex, setSelectedIndex] = useState(() => (enabled && length > 0 ? 0 : null));
  const selectedIndexRef = useRef(selectedIndex);
  const onActivateRef = useRef(onActivate);
  onActivateRef.current = onActivate;
  selectedIndexRef.current = selectedIndex;

  useEffect(() => {
    if (!enabled) {
      setSelectedIndex(null);
      return;
    }
    setSelectedIndex((prev) => {
      if (length <= 0) {
        return null;
      }
      if (prev == null || prev >= length) {
        return 0;
      }
      return prev;
    });
  }, [enabled, length]);

  const handleKey = useCallback(
    (event) => {
      if (!enabled || length <= 0) {
        return;
      }
      const key = event.key;
      if (key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => moveSelection(1, prev, length));
        return;
      }
      if (key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((prev) => moveSelection(-1, prev, length));
        return;
      }
      if (key === 'Enter' && !event.metaKey && !event.ctrlKey) {
        const idx = selectedIndexRef.current;
        if (idx == null || idx < 0 || idx >= length) {
          return;
        }
        event.preventDefault();
        onActivateRef.current?.(idx);
      }
    },
    [enabled, length],
  );

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [enabled, handleKey]);

  return { selectedIndex, setSelectedIndex };
}