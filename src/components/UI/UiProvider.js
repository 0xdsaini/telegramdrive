import React, {
  createContext,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
} from 'react';
import './UiProvider.css';

const UiContext = createContext(null);

export function useUi() {
  const ctx = useContext(UiContext);
  if (!ctx) {
    throw new Error('useUi must be used within UiProvider');
  }
  return ctx;
}

function ConfirmDialog({ state, titleId, onClose }) {
  if (!state) {
    return null;
  }

  const {
    title,
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    danger = false,
    alertOnly = false,
  } = state;

  return (
    <div className="ui-modal-backdrop" role="presentation" onClick={() => onClose(false)}>
      <div
        className="ui-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        {title ? (
          <h2 id={titleId} className="ui-modal-title">
            {title}
          </h2>
        ) : null}
        {message ? <p className="ui-modal-message">{message}</p> : null}
        <div className="ui-modal-actions">
          {!alertOnly && cancelLabel != null && (
            <button
              type="button"
              className="ui-modal-button ui-modal-button--ghost"
              onClick={() => onClose(false)}
            >
              {cancelLabel}
            </button>
          )}
          <button
            type="button"
            className={`ui-modal-button ${danger ? 'ui-modal-button--danger' : 'ui-modal-button--primary'}`}
            autoFocus
            onClick={() => onClose(true)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function ToastHost({ toasts, onDismiss }) {
  if (!toasts.length) {
    return null;
  }
  return (
    <div className="ui-toast-host" aria-live="polite">
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`ui-toast ui-toast--${t.variant}`}
          onClick={() => onDismiss(t.id)}
        >
          {t.message}
        </button>
      ))}
    </div>
  );
}

export function UiProvider({ children }) {
  const titleId = useId();
  const [confirmState, setConfirmState] = useState(null);
  const confirmResolveRef = useRef(null);
  const [toasts, setToasts] = useState([]);
  const toastTimersRef = useRef(new Map());

  const confirm = useCallback((options) => {
    return new Promise((resolve) => {
      confirmResolveRef.current = resolve;
      setConfirmState(options);
    });
  }, []);

  const closeConfirm = useCallback((result) => {
    confirmResolveRef.current?.(result);
    confirmResolveRef.current = null;
    setConfirmState(null);
  }, []);

  const dismissToast = useCallback((id) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({ message, variant = 'info', duration = 4500 }) => {
      if (!message) {
        return;
      }
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-4), { id, message, variant }]);
      const timer = setTimeout(() => dismissToast(id), duration);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  return (
    <UiContext.Provider value={{ confirm, toast }}>
      {children}
      <ConfirmDialog state={confirmState} titleId={titleId} onClose={closeConfirm} />
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </UiContext.Provider>
  );
}