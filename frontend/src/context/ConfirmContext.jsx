import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const ConfirmContext = createContext(null);

/**
 * Promise-based replacement for window.confirm.
 * const confirm = useConfirm();
 * if (!(await confirm({ title, message, confirmText, cancelText, variant }))) return;
 */
export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolver = useRef(null);
  const confirmBtn = useRef(null);
  const cancelBtn = useRef(null);

  const confirm = useCallback((options = {}) => {
    return new Promise((resolve) => {
      resolver.current = resolve;
      setDialog({
        title: 'Are you sure?',
        message: '',
        confirmText: 'Confirm',
        cancelText: 'Cancel',
        variant: 'danger',
        ...options
      });
    });
  }, []);

  const close = useCallback((result) => {
    if (resolver.current) resolver.current(result);
    resolver.current = null;
    setDialog(null);
  }, []);

  useEffect(() => {
    if (!dialog) return undefined;
    // focusCancel: for safety warnings, so a stray Enter backs out instead of going ahead.
    (dialog.focusCancel ? cancelBtn : confirmBtn).current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dialog, close]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <div className="confirm-overlay" onClick={() => close(false)}>
          <div
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={'confirm-icon confirm-icon-' + dialog.variant}>{dialog.variant === 'danger' ? '!' : '?'}</div>
            <h3 id="confirm-title" className="confirm-title">{dialog.title}</h3>
            {dialog.message && <p className="confirm-message">{dialog.message}</p>}
            <div className="confirm-actions">
              <button type="button" ref={cancelBtn} className="btn btn-outline" onClick={() => close(false)}>{dialog.cancelText}</button>
              <button
                type="button"
                ref={confirmBtn}
                className={'btn ' + (dialog.variant === 'danger' ? 'btn-danger' : 'btn-primary')}
                onClick={() => close(true)}
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
