import { renderHook, act } from '@testing-library/react';
import { useTvListKeyboard } from './useTvListKeyboard';

describe('useTvListKeyboard', () => {
  afterEach(() => {
    localStorage.removeItem('tg-drive-tv');
    window.history.replaceState({}, '', '/');
  });

  it('activates item on Enter when enabled', () => {
    const onActivate = jest.fn();
    renderHook(() => useTvListKeyboard(3, onActivate, true));

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onActivate).toHaveBeenCalledWith(0);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onActivate).toHaveBeenCalledWith(1);
  });

  it('does not listen when disabled', () => {
    const onActivate = jest.fn();
    renderHook(() => useTvListKeyboard(2, onActivate, false));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onActivate).not.toHaveBeenCalled();
  });
});