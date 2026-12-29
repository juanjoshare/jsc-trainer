import React, { useEffect, useId, useRef } from 'react';
import { CloseIcon } from './Icons';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

let openModalCount = 0;
let previousBodyOverflow = '';

/**
 * Accessible modal dialog with Escape key close, Tab focus trap,
 * ref-counted background scroll lock, ARIA dialog semantics,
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

    // Ref-counted body scroll lock (supports nested modals safely)
    if (openModalCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;

    // Move focus into dialog on open
    const focusTimer = requestAnimationFrame(() => {
      const root = modalRef.current;
      if (!root) return;
      if (root.contains(document.activeElement)) return;
      const firstInput = root.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
      const firstFocusable = firstInput || root.querySelector(FOCUSABLE_SELECTOR) || root;
      if (firstFocusable && typeof firstFocusable.focus === 'function') {
        firstFocusable.focus({ preventScroll: true });
      }
    });

    const handleKeydown = (e) => {
      const overlays = document.querySelectorAll('.modal-overlay');
      if (overlays.length > 0 && overlays[overlays.length - 1] !== overlayRef.current) {
        return;
      }

      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusables = Array.from(modalRef.current.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !modalRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !modalRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeydown);
    return () => {
      cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', handleKeydown);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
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
        tabIndex={-1}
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
