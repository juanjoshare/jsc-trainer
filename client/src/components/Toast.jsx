import React, { useEffect, useRef } from 'react';

export default function Toast({ toast, onClose }) {
  const timerRef = useRef(null);

  useEffect(() => {
    if (!toast) return;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(onClose, 3000);
    return () => clearTimeout(timerRef.current);
  }, [toast, onClose]);

  return (
    <div className={`toast-container${toast ? ' show' : ''}`}>
      <div className={`toast-msg ${toast?.type || ''}`}>
        {toast?.message}
      </div>
    </div>
  );
}
