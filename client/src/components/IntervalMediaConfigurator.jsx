import React, { useState, useRef } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { formatFileSize } from '../utils/imageCompressor';
import {
  MAX_INTERVAL_LINKS,
  MAX_INTERVAL_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  sanitizeExternalUrl,
  deriveLinkTitle,
  resolveEmbedInfo,
  readFileAsAttachment
} from '../utils/intervalMedia';
import {
  ChevronDownIcon,
  EyeIcon,
  FileTextIcon,
  GlobeIcon,
  LinkIcon,
  PaperclipIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
  VideoIcon,
  ZapIcon
} from './Icons';

export default function IntervalMediaConfigurator({
  links = [],
  attachments = [],
  onChangeLinks,
  onChangeAttachments,
  onPreviewMedia
}) {
  const { t } = useConfig();
  const fileInputRef = useRef(null);

  const hasInitialMedia = links.length > 0 || attachments.length > 0;
  const [expanded, setExpanded] = useState(hasInitialMedia);
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [autoOpenNewLink, setAutoOpenNewLink] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [readingFile, setReadingFile] = useState(false);

  const hasAutoOpen = links.some((l) => l.autoOpen) || attachments.some((a) => a.autoOpen);
  const totalCount = links.length + attachments.length;

  const setExclusiveAutoOpen = (kind, targetId, nextVal) => {
    onChangeLinks(
      links.map((l) => ({
        ...l,
        autoOpen: kind === 'link' && l.id === targetId ? nextVal : nextVal ? false : l.autoOpen
      }))
    );
    onChangeAttachments(
      attachments.map((a) => ({
        ...a,
        autoOpen: kind === 'attachment' && a.id === targetId ? nextVal : nextVal ? false : a.autoOpen
      }))
    );
  };

  const handleAddLink = () => {
    setMediaError('');
    if (links.length >= MAX_INTERVAL_LINKS) {
      setMediaError(t('Media.MaxLinksError') || `Maximum ${MAX_INTERVAL_LINKS} links per interval.`);
      return;
    }
    const safeUrl = sanitizeExternalUrl(urlInput);
    if (!safeUrl) {
      setMediaError(t('Media.ErrorInvalidUrl') || 'Enter a valid http(s) link or video URL.');
      return;
    }
    const newId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'lnk_' + Math.random().toString(36).slice(2, 11);

    const nextLink = {
      id: newId,
      url: safeUrl,
      title: deriveLinkTitle(safeUrl, titleInput),
      autoOpen: Boolean(autoOpenNewLink)
    };

    const nextLinks = autoOpenNewLink
      ? [...links.map((l) => ({ ...l, autoOpen: false })), nextLink]
      : [...links, nextLink];

    onChangeLinks(nextLinks);
    if (autoOpenNewLink) {
      onChangeAttachments(attachments.map((a) => ({ ...a, autoOpen: false })));
    }

    setUrlInput('');
    setTitleInput('');
    setAutoOpenNewLink(false);
  };

  const handleRemoveLink = (linkId) => {
    onChangeLinks(links.filter((l) => l.id !== linkId));
  };

  const handleAttachmentUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    if (attachments.length + files.length > MAX_INTERVAL_ATTACHMENTS) {
      setMediaError(t('Media.MaxFilesError') || `Maximum ${MAX_INTERVAL_ATTACHMENTS} attached files per interval.`);
      e.target.value = '';
      return;
    }

    setMediaError('');
    setReadingFile(true);
    try {
      const added = [];
      for (const f of files) {
        const att = await readFileAsAttachment(f, { maxSizeBytes: MAX_ATTACHMENT_BYTES });
        added.push(att);
      }
      onChangeAttachments([...attachments, ...added].slice(0, MAX_INTERVAL_ATTACHMENTS));
    } catch (err) {
      setMediaError(err.message || (t('Media.ErrorFileRead') || 'Could not attach file.'));
    } finally {
      setReadingFile(false);
      e.target.value = '';
    }
  };

  const handleRemoveAttachment = (attId) => {
    onChangeAttachments(attachments.filter((a) => a.id !== attId));
  };

  return (
    <div className="disclosure-box" style={{ marginBottom: 12 }}>
      <button
        type="button"
        className="disclosure-trigger"
        onClick={() => setExpanded((s) => !s)}
        aria-expanded={expanded}
        style={{ padding: '10px 14px', minHeight: 44, fontSize: '.86rem' }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <LinkIcon size={15} style={{ color: 'var(--primary)' }} />
          <span>{t('Media.SectionTitle') || 'Links, Videos & Attached Files'}</span>
          {totalCount > 0 && (
            <span className="section-level-badge" style={{ fontSize: '.72rem' }}>
              {totalCount}
            </span>
          )}
          {hasAutoOpen && (
            <span
              className="section-level-badge"
              style={{ fontSize: '.72rem', background: 'rgba(45, 212, 191, 0.14)', color: '#2dd4bf', borderColor: 'rgba(45, 212, 191, 0.35)' }}
            >
              ⚡ {t('Media.AutoBadge') || 'Auto'}
            </span>
          )}
        </span>
        <ChevronDownIcon
          size={15}
          style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform .2s ease' }}
        />
      </button>

      {expanded && (
        <div className="disclosure-body" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Add Web Link / Video */}
          <div>
            <label className="form-label" htmlFor="iv-media-url" style={{ marginBottom: 6 }}>
              {t('Media.AddLinkLabel') || 'Web Link or Video (YouTube, Vimeo, Webpage)'} ({links.length}/{MAX_INTERVAL_LINKS})
            </label>
            <div className="form-row" style={{ gap: 8, marginBottom: 8 }}>
              <input
                id="iv-media-url"
                type="url"
                className="form-input"
                value={urlInput}
                placeholder={t('Media.UrlPlaceholder') || 'https://youtube.com/watch?v=...'}
                onChange={(e) => { setUrlInput(e.target.value); if (mediaError) setMediaError(''); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleAddLink();
                  }
                }}
              />
              <input
                id="iv-media-title"
                type="text"
                className="form-input"
                maxLength={80}
                value={titleInput}
                placeholder={t('Media.TitlePlaceholder') || 'Label (optional)'}
                onChange={(e) => setTitleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleAddLink();
                  }
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '.82rem', color: 'var(--text-2)', cursor: 'pointer', minHeight: 36 }}>
                <input
                  type="checkbox"
                  checked={autoOpenNewLink}
                  onChange={(e) => setAutoOpenNewLink(e.target.checked)}
                  style={{ accentColor: 'var(--primary)' }}
                />
                <span>⚡ {t('Media.AutoOpenOnStart') || 'Open automatically when interval starts'}</span>
              </label>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ minHeight: 40 }}
                disabled={!urlInput.trim() || links.length >= MAX_INTERVAL_LINKS}
                onClick={handleAddLink}
              >
                <PlusIcon size={15} />
                <span>{t('Media.AddLinkBtn') || 'Add Link'}</span>
              </button>
            </div>

            {links.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                {links.map((lnk) => {
                  const embed = resolveEmbedInfo(lnk.url);
                  const isVid = embed.kind === 'video_embed' || embed.kind === 'video_direct';
                  return (
                    <div
                      key={lnk.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--surface-2)',
                        flexWrap: 'wrap'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 180px' }}>
                        {isVid ? (
                          <VideoIcon size={16} style={{ color: '#2dd4bf', flexShrink: 0 }} />
                        ) : (
                          <GlobeIcon size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '.86rem', fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {lnk.title}
                          </div>
                          <div style={{ fontSize: '.74rem', color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {lnk.url}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className={`quick-chip${lnk.autoOpen ? ' active' : ''}`}
                          style={{ minHeight: 36, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          aria-pressed={lnk.autoOpen}
                          title={t('Media.AutoOpenOnStart') || 'Open automatically when interval starts'}
                          onClick={() => setExclusiveAutoOpen('link', lnk.id, !lnk.autoOpen)}
                        >
                          <ZapIcon size={13} />
                          <span>{t('Media.AutoShort') || 'Auto-open'}</span>
                        </button>
                        {onPreviewMedia && (
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={t('Media.PreviewAction') || 'Preview link'}
                            title={t('Media.PreviewAction') || 'Preview in frame'}
                            onClick={() => onPreviewMedia({ kind: 'link', item: lnk })}
                          >
                            <EyeIcon size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn danger"
                          aria-label={t('Media.RemoveLink') || 'Remove link'}
                          title={t('Media.RemoveLink') || 'Remove link'}
                          onClick={() => handleRemoveLink(lnk.id)}
                        >
                          <TrashIcon size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Attached Files (PDF, Text/Notes, CSV, Audio, etc.) */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
              <label className="form-label" style={{ marginBottom: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <PaperclipIcon size={14} />
                <span>{t('Media.AttachmentsLabel') || 'Attached Files'} ({attachments.length}/{MAX_INTERVAL_ATTACHMENTS})</span>
              </label>
              <span style={{ fontSize: '.74rem', color: 'var(--text-3)' }}>
                {t('Media.MaxFileSize') || 'PDF, TXT, CSV, Audio, Video (max 750 KB)'}
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,.csv,.json,image/*,audio/*,video/*"
              multiple
              style={{ display: 'none' }}
              onChange={handleAttachmentUpload}
              disabled={attachments.length >= MAX_INTERVAL_ATTACHMENTS || readingFile}
            />

            {attachments.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 8 }}>
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                      background: 'var(--surface-2)',
                      flexWrap: 'wrap'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 180px' }}>
                      <FileTextIcon size={16} style={{ color: '#fbbf24', flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '.86rem', fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {att.name}
                        </div>
                        <div style={{ fontSize: '.74rem', color: 'var(--text-3)' }}>
                          {formatFileSize(att.sizeBytes)}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className={`quick-chip${att.autoOpen ? ' active' : ''}`}
                        style={{ minHeight: 36, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        aria-pressed={att.autoOpen}
                        title={t('Media.AutoOpenOnStart') || 'Open automatically when interval starts'}
                        onClick={() => setExclusiveAutoOpen('attachment', att.id, !att.autoOpen)}
                      >
                        <ZapIcon size={13} />
                        <span>{t('Media.AutoShort') || 'Auto-open'}</span>
                      </button>
                      {onPreviewMedia && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={t('Media.PreviewAction') || 'Preview file'}
                          title={t('Media.PreviewAction') || 'Preview file'}
                          onClick={() => onPreviewMedia({ kind: 'attachment', item: att })}
                        >
                          <EyeIcon size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn danger"
                        aria-label={t('Media.RemoveFile') || 'Remove file'}
                        title={t('Media.RemoveFile') || 'Remove file'}
                        onClick={() => handleRemoveAttachment(att.id)}
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {attachments.length < MAX_INTERVAL_ATTACHMENTS && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ width: '100%', justifyContent: 'center', minHeight: 40, borderStyle: 'dashed' }}
                onClick={() => fileInputRef.current?.click()}
                disabled={readingFile}
              >
                <UploadIcon size={15} />
                <span>
                  {readingFile
                    ? (t('Media.LoadingFile') || 'Loading file...')
                    : `${t('Media.UploadFile') || 'Attach File'} (${attachments.length}/${MAX_INTERVAL_ATTACHMENTS})`}
                </span>
              </button>
            )}
          </div>

          {mediaError && (
            <p className="form-error" role="alert" style={{ margin: 0 }}>
              {mediaError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
