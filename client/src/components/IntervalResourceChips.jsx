import React from 'react';
import { useConfig } from '../contexts/ConfigContext';
import {
  OPEN_MODES,
  normalizeIntervalLinks,
  normalizeIntervalAttachments,
  normalizeOpenMode,
  resolveEmbedInfo
} from '../utils/intervalMedia';
import { ExternalLinkIcon, FileTextIcon, GlobeIcon, PaperclipIcon, VideoIcon, ZapIcon } from './Icons';

export default function IntervalResourceChips({
  interval,
  onOpenMedia,
  disabled = false,
  compact = false
}) {
  const { t } = useConfig();
  const links = normalizeIntervalLinks(interval?.links);
  const attachments = normalizeIntervalAttachments(interval?.attachments);

  if (links.length === 0 && attachments.length === 0) return null;

  const chipStyle = compact
    ? {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '2px 8px',
        borderRadius: 99,
        fontSize: '.74rem',
        fontWeight: 600,
        background: 'rgba(108, 99, 255, 0.12)',
        border: '1px solid rgba(108, 99, 255, 0.3)',
        color: 'var(--text)',
        cursor: disabled ? 'default' : 'pointer',
        maxWidth: 220
      }
    : {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 14px',
        minHeight: 44,
        borderRadius: 12,
        fontSize: '.86rem',
        fontWeight: 600,
        background: 'var(--surface-2)',
        border: '1px solid var(--border-hover)',
        color: 'var(--text)',
        cursor: disabled ? 'default' : 'pointer',
        maxWidth: '100%'
      };

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: compact ? 6 : 8,
        justifyContent: compact ? 'flex-start' : 'center',
        marginTop: compact ? 4 : 8,
        opacity: disabled ? 0.45 : 1,
        pointerEvents: disabled ? 'none' : 'auto'
      }}
    >
      {links.map((lnk) => {
        const embed = resolveEmbedInfo(lnk.url);
        const isVideo = embed.kind === 'video_embed' || embed.kind === 'video_direct';
        const isPopup = normalizeOpenMode(lnk.openMode) === OPEN_MODES.POPUP;
        return (
          <button
            key={lnk.id}
            type="button"
            style={chipStyle}
            onClick={(e) => {
              e.stopPropagation();
              onOpenMedia?.({ kind: 'link', item: lnk });
            }}
            title={`${lnk.title} — ${lnk.url}`}
            aria-label={`${isPopup ? (t('Media.OpenFloating') || 'Open in floating window') : (t('Media.OpenInFrame') || 'Open')} ${lnk.title}`}
          >
            {isVideo ? (
              <VideoIcon size={compact ? 12 : 16} style={{ color: '#2dd4bf', flexShrink: 0 }} />
            ) : (
              <GlobeIcon size={compact ? 12 : 16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
            )}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {lnk.title}
            </span>
            {isPopup && (
              <ExternalLinkIcon
                size={compact ? 11 : 14}
                style={{ color: 'var(--text-3)', flexShrink: 0 }}
                title={t('Media.OpenMode_popup') || 'Floating window'}
              />
            )}
            {lnk.autoOpen && (
              <ZapIcon
                size={compact ? 11 : 14}
                style={{ color: '#2dd4bf', flexShrink: 0 }}
                title={t('Media.AutoOpenOnStart') || 'Auto-opens on start'}
              />
            )}
          </button>
        );
      })}

      {attachments.map((att) => (
        <button
          key={att.id}
          type="button"
          style={chipStyle}
          onClick={(e) => {
            e.stopPropagation();
            onOpenMedia?.({ kind: 'attachment', item: att });
          }}
          title={att.name}
          aria-label={`${t('Media.OpenInFrame') || 'Open'} ${att.name}`}
        >
          {compact ? (
            <PaperclipIcon size={12} style={{ color: '#fbbf24', flexShrink: 0 }} />
          ) : (
            <FileTextIcon size={16} style={{ color: '#fbbf24', flexShrink: 0 }} />
          )}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {att.name}
          </span>
          {att.autoOpen && (
            <ZapIcon
              size={compact ? 11 : 14}
              style={{ color: '#2dd4bf', flexShrink: 0 }}
              title={t('Media.AutoOpenOnStart') || 'Auto-opens on start'}
            />
          )}
        </button>
      ))}
    </div>
  );
}

