import React, { useEffect, useId, useRef } from 'react';
import { CloseIcon } from './Icons';

/**
 * Accessible modal dialog with Escape key close, ARIA dialog semantics,
 * and automatic focus restoration on unmount.
 */
export default function Modal({
  title,
  subtitle,
  size = 'md',
  onClose,
  closeLabel = 'Close',
  children,
  footer,
  onKeyDown
}) {
  const titleId = useId();
  const modalRef = useRef(null);
  const overlayRef = useRef(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        const overlays = document.querySelectorAll('.modal-overlay');
        if (overlays.length > 0 && overlays[overlays.length - 1] !== overlayRef.current) {
          return;
        }
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [onClose]);

  return (
    <div ref={overlayRef} className="modal-overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className={`modal modal-${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="modal-header">
          <div>
            <h3 id={titleId} className="modal-title">{title}</h3>
            {subtitle && (
              <p className="modal-subtitle" style={{ fontSize: '0.84rem', color: 'var(--text-3)', marginTop: 2 }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label={closeLabel}
            title={closeLabel}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        {children}
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

