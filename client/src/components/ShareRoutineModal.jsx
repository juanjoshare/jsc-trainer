import React, { useState, useEffect, useMemo } from 'react';
import { getAuthToken } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { generateQrSvgString } from '../utils/qrCodeSvg';
import { buildRoutineExportPackage, downloadTextFile } from '../utils/routineTransfer';

function encodeOfflineShare(routine) {
  const compact = {
    name: routine.name,
    description: routine.description || '',
    activity: routine.activity || null,
    difficulty: routine.difficulty || 'intermediate',
    tags: routine.tags || [],
    items: (routine.items || []).map((it) =>
      it.itemType === 'section'
        ? it
        : { ...it, images: [] }
    )
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export default function ShareRoutineModal({ routine, onClose, showToast }) {
  const { t } = useConfig();
  const [shareUrl, setShareUrl] = useState('');
  const [creatingLink, setCreatingLink] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const createLink = async () => {
      setCreatingLink(true);
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://jsctrainer.app';
      const token = getAuthToken();

      if (token) {
        try {
          const pkg = buildRoutineExportPackage(routine).routine;
          let res = await fetch('/api/share', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ routine: pkg })
          });
          if (res.status === 404) {
            res = await fetch('/api/share.ashx', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify({ routine: pkg })
            });
          }
          if (res.ok) {
            const data = await res.json();
            if (active && data?.shareCode) {
              setShareUrl(`${origin}/shared/${data.shareCode}`);
              setCreatingLink(false);
              return;
            }
          }
        } catch {
          // fallback to inline link below
        }
      }

      if (active) {
        try {
          const encoded = encodeOfflineShare(routine);
          setShareUrl(`${origin}/shared?d=${encoded}`);
        } catch {
          setShareUrl(`${origin}/shared`);
        }
        setCreatingLink(false);
      }
    };

    createLink();
    return () => {
      active = false;
    };
  }, [routine]);

  const qrSvg = useMemo(() => {
    if (!shareUrl) return '';
    try {
      return generateQrSvgString(shareUrl, { sizePx: 210 });
    } catch {
      return '';
    }
  }, [shareUrl]);

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (showToast) showToast(t('Share.LinkCopied') || 'Share link copied!', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const handleDownloadJson = () => {
    const pkg = buildRoutineExportPackage(routine);
    const safeName = (routine.name || 'routine').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadTextFile(JSON.stringify(pkg, null, 2), `${safeName}.json`, 'application/json');
    if (showToast) showToast(t('Share.JsonDownloaded') || 'JSON exported!', 'success');
  };

  const handleDownloadQr = () => {
    if (!qrSvg) return;
    const safeName = (routine.name || 'routine').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadTextFile(qrSvg, `${safeName}_qr.svg`, 'image/svg+xml');
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-md" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">🔗 {t('Share.Title') || 'Share Routine'}</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-3)', marginTop: 2 }}>{routine.name}</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body" style={{ textAlign: 'center' }}>
          <div className="form-group" style={{ textAlign: 'left' }}>
            <label className="form-label">{t('Share.LinkLabel') || 'Share Link'}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                readOnly
                className="form-input"
                value={creatingLink ? (t('Share.Generating') || 'Generating link...') : shareUrl}
                onClick={(e) => e.target.select()}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={handleCopy} disabled={!shareUrl}>
                {copied ? '✓' : (t('Share.Copy') || 'Copy')}
              </button>
            </div>
          </div>

          {qrSvg ? (
            <div style={{ margin: '18px auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <div
                style={{ background: '#ffffff', padding: 12, borderRadius: 12, display: 'inline-block', border: '1px solid var(--border)' }}
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <span style={{ fontSize: '.78rem', color: 'var(--text-3)' }}>
                {t('Share.QrHint') || 'Scan this QR code to open and import this routine'}
              </span>
            </div>
          ) : (
            <p style={{ fontSize: '.82rem', color: 'var(--text-3)', margin: '14px 0' }}>
              {t('Share.QrTooLong') || 'Use JSON export or short online link for large routines with embedded images.'}
            </p>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadJson}>
              📤 JSON
            </button>
            {qrSvg && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadQr}>
                🖼 {t('Share.SaveQr') || 'Save QR'}
              </button>
            )}
          </div>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {t('Common.Done') || 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}

