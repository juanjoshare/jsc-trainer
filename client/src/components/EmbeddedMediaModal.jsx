import React, { useState, useEffect, useRef, useCallback } from 'react';
import Modal from './Modal';
import { useConfig } from '../contexts/ConfigContext';
import {
  resolveEmbedInfo,
  resolveAttachmentPreviewKind,
  decodeTextDataUrl,
  openFloatingMediaWindow,
  checkUrlEmbeddability,
  setCachedEmbeddability
} from '../utils/intervalMedia';
import { DownloadIcon, ExternalLinkIcon, FileTextIcon, GlobeIcon, ImageIcon, VideoIcon } from './Icons';

export default function EmbeddedMediaModal({
  media,
  remainingBadge = null,
  onClose,
  onOpenFloating = null,
  onAutoFallback = null
}) {
  const { t } = useConfig();
  const [popupError, setPopupError] = useState(false);
  const [frameBlocked, setFrameBlocked] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState('');

  // Convert validated application/pdf data: URIs to Blob URLs with forced PDF MIME (prevents active HTML execution)
  useEffect(() => {
    if (media?.kind !== 'attachment' || resolveAttachmentPreviewKind(media.item) !== 'pdf') {
      setPdfBlobUrl('');
      return undefined;
    }
    const dataUrl = String(media.item?.dataUrl || '');
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1 || !/^data:application\/pdf;base64,/i.test(dataUrl)) {
      setPdfBlobUrl('');
      return undefined;
    }
    try {
      const bin = atob(dataUrl.slice(commaIdx + 1));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      setPdfBlobUrl(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      setPdfBlobUrl('');
      return undefined;
    }
  }, [media]);

  const iframeRef = useRef(null);
  const fallbackAttemptedRef = useRef(false);
  const onOpenFloatingRef = useRef(onOpenFloating);
  onOpenFloatingRef.current = onOpenFloating;
  const onAutoFallbackRef = useRef(onAutoFallback);
  onAutoFallbackRef.current = onAutoFallback;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isWebpageLink = Boolean(
    media?.kind === 'link' && media?.item?.url && resolveEmbedInfo(media.item.url).kind === 'webpage'
  );
  const resolvedWebpageUrl = isWebpageLink ? resolveEmbedInfo(media.item.url).embedUrl : '';

  const triggerFrameFallback = useCallback(
    (reason) => {
      if (!isWebpageLink || !resolvedWebpageUrl || fallbackAttemptedRef.current) return;
      fallbackAttemptedRef.current = true;
      setCachedEmbeddability(resolvedWebpageUrl, { embeddable: false, reason });
      setFrameBlocked(true);

      const handler = onAutoFallbackRef.current || onOpenFloatingRef.current;
      const res = handler
        ? handler(resolvedWebpageUrl, media, reason)
        : openFloatingMediaWindow(resolvedWebpageUrl);

      if (res && res.opened) {
        setPopupError(false);
        onCloseRef.current?.();
      } else {
        setPopupError(true);
      }
    },
    [isWebpageLink, resolvedWebpageUrl, media]
  );

  useEffect(() => {
    setPopupError(false);
    setFrameBlocked(false);
    fallbackAttemptedRef.current = false;
  }, [media]);

  useEffect(() => {
    if (!isWebpageLink || !resolvedWebpageUrl || typeof window === 'undefined') return undefined;
    let cancelled = false;

    const handleCspViolation = (e) => {
      const directive = String(e.effectiveDirective || e.violatedDirective || '').toLowerCase();
      if (!directive.includes('frame-ancestors') && !directive.includes('frame-src')) return;
      let matches = !e.blockedURI;
      if (!matches && e.blockedURI) {
        try {
          const targetHost = new URL(resolvedWebpageUrl).hostname.toLowerCase();
          matches = e.blockedURI.toLowerCase().includes(targetHost);
        } catch {
          matches = false;
        }
      }
      if (matches && !cancelled) {
        triggerFrameFallback('csp_frame_ancestors');
      }
    };

    document.addEventListener('securitypolicyviolation', handleCspViolation);

    checkUrlEmbeddability(resolvedWebpageUrl).then((res) => {
      if (cancelled) return;
      if (res?.checked && res.embeddable === false) {
        triggerFrameFallback(res.reason || 'frame_blocked');
      }
    });

    return () => {
      cancelled = true;
      document.removeEventListener('securitypolicyviolation', handleCspViolation);
    };
  }, [isWebpageLink, resolvedWebpageUrl, triggerFrameFallback]);

  if (!media || !media.item) return null;

  const { kind, item } = media;

  let title = item.title || item.name || t('Media.PreviewTitle') || 'Media Preview';
  let subtitle = '';
  let headerIcon = <GlobeIcon size={18} style={{ color: 'var(--primary)' }} />;
  let bodyContent = null;
  let externalHref = null;
  let downloadInfo = null;

  if (kind === 'image') {
    headerIcon = <ImageIcon size={18} style={{ color: 'var(--primary)' }} />;
    bodyContent = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <img
          src={item.dataUrl}
          alt={item.name || 'Preview'}
          style={{
            maxWidth: '100%',
            maxHeight: '64dvh',
            borderRadius: 10,
            objectFit: 'contain',
            outline: '1px solid oklch(1 0 0 / 0.1)'
          }}
        />
      </div>
    );
    downloadInfo = { href: item.dataUrl, filename: item.name || 'image' };
  } else if (kind === 'link') {
    const embed = resolveEmbedInfo(item.url);
    title = item.title || title;
    subtitle = embed.originalUrl || item.url;
    externalHref = embed.originalUrl || item.url;

    if (embed.kind === 'video_embed') {
      headerIcon = <VideoIcon size={18} style={{ color: '#2dd4bf' }} />;
      bodyContent = (
        <div className="media-frame-16x9">
          <iframe
            src={embed.embedUrl}
            title={title}
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      );
    } else if (embed.kind === 'video_direct') {
      headerIcon = <VideoIcon size={18} style={{ color: '#2dd4bf' }} />;
      bodyContent = (
        <video
          src={embed.embedUrl}
          controls
          playsInline
          style={{ width: '100%', maxHeight: '62dvh', borderRadius: 10, background: '#000' }}
        />
      );
    } else if (embed.kind === 'audio_direct') {
      bodyContent = (
        <div style={{ padding: '24px 12px', textAlign: 'center' }}>
          <audio src={embed.embedUrl} controls style={{ width: '100%', maxWidth: 480 }} />
        </div>
      );
    } else if (embed.kind === 'image_direct') {
      headerIcon = <ImageIcon size={18} style={{ color: 'var(--primary)' }} />;
      bodyContent = (
        <div style={{ textAlign: 'center' }}>
          <img
            src={embed.embedUrl}
            alt={title}
            style={{
              maxWidth: '100%',
              maxHeight: '64dvh',
              borderRadius: 10,
              objectFit: 'contain',
              outline: '1px solid oklch(1 0 0 / 0.1)'
            }}
          />
        </div>
      );
    } else {
      bodyContent = frameBlocked ? (
        <div
          style={{
            padding: '28px 18px',
            textAlign: 'center',
            borderRadius: 12,
            border: '1px solid var(--border)',
            background: 'var(--surface-2)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12
          }}
        >
          <ExternalLinkIcon size={34} style={{ color: '#2dd4bf' }} />
          <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text)' }}>
            {t('Media.FrameBlockedTitle') || 'This website cannot open inside a frame'}
          </div>
          <p style={{ fontSize: '.86rem', color: 'var(--text-2)', maxWidth: 460, margin: 0 }}>
            {t('Media.FrameBlockedBody') || 'It restricts iframe embedding for security. Open it in a floating window so your workout timer keeps running.'}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 44 }}
            onClick={() => {
              const handler = onOpenFloatingRef.current || onAutoFallbackRef.current;
              const res = handler
                ? handler(externalHref, media)
                : openFloatingMediaWindow(externalHref);
              if (res && res.opened) {
                setPopupError(false);
                onClose?.();
              } else {
                setPopupError(true);
              }
            }}
          >
            <ExternalLinkIcon size={16} />
            <span>{t('Media.OpenFloating') || 'Open in floating window'}</span>
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <iframe
            ref={iframeRef}
            src={embed.embedUrl}
            title={title}
            className="media-frame-web"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onError={() => triggerFrameFallback('iframe_error')}
            onLoad={() => {
              try {
                const doc = iframeRef.current?.contentDocument;
                if (doc && doc.URL === 'about:blank' && embed.embedUrl !== 'about:blank') {
                  triggerFrameFallback('iframe_blank');
                }
              } catch {
                // Normal cross-origin frame loaded
              }
            }}
          />
          <p style={{ fontSize: '.78rem', color: 'var(--text-3)', margin: 0 }}>
            {t('Media.EmbedHint') || 'Some websites forbid loading inside frames (X-Frame-Options). If blank or blocked, use "Open in floating window" below.'}
          </p>
        </div>
      );
    }
  } else if (kind === 'attachment') {
    const previewKind = resolveAttachmentPreviewKind(item);
    title = item.name || title;
    downloadInfo = { href: item.dataUrl, filename: item.name || 'attachment' };

    if (previewKind === 'image') {
      headerIcon = <ImageIcon size={18} style={{ color: 'var(--primary)' }} />;
      bodyContent = (
        <div style={{ textAlign: 'center' }}>
          <img
            src={item.dataUrl}
            alt={item.name || 'Attachment'}
            style={{
              maxWidth: '100%',
              maxHeight: '64dvh',
              borderRadius: 10,
              objectFit: 'contain',
              outline: '1px solid oklch(1 0 0 / 0.1)'
            }}
          />
        </div>
      );
    } else if (previewKind === 'pdf' && pdfBlobUrl) {
      headerIcon = <FileTextIcon size={18} style={{ color: '#fbbf24' }} />;
      bodyContent = (
        <iframe
          src={pdfBlobUrl}
          title={item.name || 'PDF'}
          className="media-frame-web"
        />
      );
    } else if (previewKind === 'video') {
      headerIcon = <VideoIcon size={18} style={{ color: '#2dd4bf' }} />;
      bodyContent = (
        <video
          src={item.dataUrl}
          controls
          playsInline
          style={{ width: '100%', maxHeight: '62dvh', borderRadius: 10, background: '#000' }}
        />
      );
    } else if (previewKind === 'audio') {
      bodyContent = (
        <div style={{ padding: '24px 12px', textAlign: 'center' }}>
          <audio src={item.dataUrl} controls style={{ width: '100%', maxWidth: 480 }} />
        </div>
      );
    } else if (previewKind === 'text') {
      headerIcon = <FileTextIcon size={18} style={{ color: '#38bdf8' }} />;
      const textContent = decodeTextDataUrl(item.dataUrl);
      bodyContent = (
        <pre
          style={{
            margin: 0,
            padding: 14,
            borderRadius: 10,
            background: 'var(--surface-2)',
            border: '1px solid var(--border)',
            color: 'var(--text)',
            fontSize: '.84rem',
            lineHeight: 1.5,
            maxHeight: '58dvh',
            overflow: 'auto',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word'
          }}
        >
          {textContent || (t('Media.EmptyFile') || '(Empty file)')}
        </pre>
      );
    } else {
      headerIcon = <FileTextIcon size={18} style={{ color: 'var(--text-2)' }} />;
      bodyContent = (
        <div style={{ padding: '28px 16px', textAlign: 'center' }}>
          <FileTextIcon size={36} style={{ color: 'var(--primary)', marginBottom: 10 }} />
          <p style={{ fontWeight: 600, marginBottom: 6 }}>{item.name}</p>
          <p style={{ fontSize: '.84rem', color: 'var(--text-3)' }}>
            {t('Media.DownloadToView') || 'This file format cannot be rendered inline. Download it to view on your device.'}
          </p>
        </div>
      );
    }
  }

  const headerTitleNode = (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      {headerIcon}
      <span>{title}</span>
      {remainingBadge && (
        <span
          className="type-badge"
          style={{
            background: 'var(--surface-2)',
            border: `1px solid ${remainingBadge.color || 'var(--border)'}`,
            color: remainingBadge.color || 'var(--text)',
            fontVariantNumeric: 'tabular-nums',
            fontSize: '.82rem',
            padding: '2px 10px'
          }}
        >
          {remainingBadge.text}
        </span>
      )}
    </span>
  );

  return (
    <Modal
      title={headerTitleNode}
      subtitle={subtitle}
      size="lg"
      onClose={onClose}
      closeLabel={t('Common.Close') || 'Close'}
      footer={
        <>
          {externalHref && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 44 }}
                onClick={() => {
                  const res = onOpenFloating
                    ? onOpenFloating(externalHref, media)
                    : openFloatingMediaWindow(externalHref);
                  if (res && res.opened) {
                    setPopupError(false);
                    onClose?.();
                  } else {
                    setPopupError(true);
                  }
                }}
              >
                <ExternalLinkIcon size={16} />
                <span>{t('Media.OpenFloating') || 'Open in floating window'}</span>
              </button>
              <a
                href={externalHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost"
                style={{ minHeight: 44 }}
              >
                <ExternalLinkIcon size={16} />
                <span>{t('Media.OpenExternal') || 'Open in new tab'}</span>
              </a>
            </>
          )}
          {downloadInfo && (
            <a
              href={downloadInfo.href}
              download={downloadInfo.filename}
              className="btn btn-ghost"
              style={{ minHeight: 44 }}
            >
              <DownloadIcon size={16} />
              <span>{t('Media.DownloadFile') || 'Download'}</span>
            </a>
          )}
          <button type="button" className="btn btn-primary" style={{ minHeight: 44 }} onClick={onClose}>
            {t('Common.Close') || 'Close'}
          </button>
        </>
      }
    >
      <div className="modal-body">
        {bodyContent}
        {popupError && (
          <p className="form-error" role="alert" style={{ marginTop: 10, marginBottom: 0 }}>
            {t('Media.PopupBlockedHint') || 'Your browser blocked the floating window. Allow popups for this site or use "Open in new tab".'}
          </p>
        )}
      </div>
    </Modal>
  );
}

