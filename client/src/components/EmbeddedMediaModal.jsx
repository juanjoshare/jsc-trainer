import React, { useState, useEffect } from 'react';
import Modal from './Modal';
import { useConfig } from '../contexts/ConfigContext';
import {
  resolveEmbedInfo,
  resolveAttachmentPreviewKind,
  decodeTextDataUrl,
  openFloatingMediaWindow
} from '../utils/intervalMedia';
import { DownloadIcon, ExternalLinkIcon, FileTextIcon, GlobeIcon, ImageIcon, VideoIcon } from './Icons';

export default function EmbeddedMediaModal({
  media,
  remainingBadge = null,
  onClose,
  onOpenFloating = null
}) {
  const { t } = useConfig();
  const [popupError, setPopupError] = useState(false);

  useEffect(() => {
    setPopupError(false);
  }, [media]);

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
      bodyContent = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <iframe
            src={embed.embedUrl}
            title={title}
            className="media-frame-web"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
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
    } else if (previewKind === 'pdf') {
      headerIcon = <FileTextIcon size={18} style={{ color: '#fbbf24' }} />;
      bodyContent = (
        <iframe
          src={item.dataUrl}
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

