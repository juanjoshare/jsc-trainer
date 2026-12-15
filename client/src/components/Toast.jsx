import React, { useEffect, useRef, useState } from 'react';
import { CloseIcon } from './Icons';

export default function Toast({ toast, onClose }) {
  const timerRef = useRef(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!toast || paused) return;
    clearTimeout(timerRef.current);
    const delay = toast.durationMs || (toast.actionLabel ? 6000 : 3200);
    timerRef.current = setTimeout(onClose, delay);
    return () => clearTimeout(timerRef.current);
  }, [toast, paused, onClose]);

  const handleAction = () => {
    const fn = toast?.onAction;
    onClose?.();
    if (typeof fn === 'function') fn();
  };

  return (
    <div
      className={`toast-container${toast ? ' show' : ''}`}
      role={toast?.type === 'error' ? 'alert' : 'status'}
      aria-live={toast?.type === 'error' ? 'assertive' : 'polite'}
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className={`toast-msg ${toast?.type || ''}`}>
        <span>{toast?.message}</span>
        {toast?.actionLabel && typeof toast?.onAction === 'function' && (
          <button
            type="button"
            className="toast-action-btn"
            onClick={handleAction}
          >
            {toast.actionLabel}
          </button>
        )}
        {toast && (
          <button
            type="button"
            className="toast-dismiss-btn"
            onClick={onClose}
            aria-label="Close notification"
          >
            <CloseIcon size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
