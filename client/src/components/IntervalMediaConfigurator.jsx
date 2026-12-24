import React, { useState, useRef, useEffect } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { formatFileSize } from '../utils/imageCompressor';
import {
  MAX_INTERVAL_LINKS,
  MAX_INTERVAL_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  OPEN_MODES,
  normalizeOpenMode,
  sanitizeExternalUrl,
  deriveLinkTitle,
  resolveEmbedInfo,
  readFileAsAttachment,
  openFloatingMediaWindow,
  isUrlKnownNonEmbeddable,
  shouldAutoOpenInPopup,
  checkUrlEmbeddability
} from '../utils/intervalMedia';
import {
  isNativeAndroid,
  shouldUseNativeEmbeddedWebView,
  openNativeEmbeddedWebView
} from '../utils/nativePlatform';
import {
  isSidePanelCompanionActive,
  shouldUseSidePanelCompanion,
  openUrlInSidePanelCompanion
} from '../utils/companionBridge';
import {
  ChevronDownIcon,
  ExternalLinkIcon,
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
  const [openModeNewLink, setOpenModeNewLink] = useState(OPEN_MODES.EMBEDDED);
  const [mediaError, setMediaError] = useState('');
  const [autoSwitchedNotice, setAutoSwitchedNotice] = useState('');
  const [readingFile, setReadingFile] = useState(false);

  const linksRef = useRef(links);
  linksRef.current = links;
  const onChangeLinksRef = useRef(onChangeLinks);
  onChangeLinksRef.current = onChangeLinks;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasAutoOpen = links.some((l) => l.autoOpen) || attachments.some((a) => a.autoOpen);
  const hasEmbeddedWebpage = links.some(
    (l) => normalizeOpenMode(l.openMode) === OPEN_MODES.EMBEDDED && resolveEmbedInfo(l.url).kind === 'webpage'
  );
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

    const requestedMode = normalizeOpenMode(openModeNewLink);
    const knownBlocked = requestedMode === OPEN_MODES.EMBEDDED && isUrlKnownNonEmbeddable(safeUrl);
    const linkTitle = deriveLinkTitle(safeUrl, titleInput);

    const nextLink = {
      id: newId,
      url: safeUrl,
      title: linkTitle,
      autoOpen: Boolean(autoOpenNewLink),
      openMode: knownBlocked ? OPEN_MODES.POPUP : requestedMode
    };

    const nextLinks = autoOpenNewLink
      ? [...links.map((l) => ({ ...l, autoOpen: false })), nextLink]
      : [...links, nextLink];

    onChangeLinks(nextLinks);
    if (autoOpenNewLink) {
      onChangeAttachments(attachments.map((a) => ({ ...a, autoOpen: false })));
    }

    if (knownBlocked) {
      setAutoSwitchedNotice(
        (t('Media.AutoSwitchedToPopup') || 'Detected frame restriction for "{name}"; switched automatically to Floating window.')
          .replace('{name}', linkTitle)
      );
    } else {
      setAutoSwitchedNotice('');
      const embedInfo = resolveEmbedInfo(safeUrl);
      if (requestedMode === OPEN_MODES.EMBEDDED && embedInfo.kind === 'webpage') {
        checkUrlEmbeddability(safeUrl).then((res) => {
          if (!mountedRef.current || !res?.checked || res.embeddable !== false) return;
          const current = linksRef.current || [];
          const exists = current.some((l) => l.id === newId && normalizeOpenMode(l.openMode) === OPEN_MODES.EMBEDDED);
          if (!exists) return;
          onChangeLinksRef.current?.(
            current.map((l) => (l.id === newId ? { ...l, openMode: OPEN_MODES.POPUP } : l))
          );
          setAutoSwitchedNotice(
            (t('Media.AutoSwitchedToPopup') || 'Detected frame restriction for "{name}"; switched automatically to Floating window.')
              .replace('{name}', linkTitle)
          );
        });
      }
    }

    setUrlInput('');
    setTitleInput('');
    setAutoOpenNewLink(false);
    setOpenModeNewLink(OPEN_MODES.EMBEDDED);
  };

  const handleToggleLinkOpenMode = (linkId) => {
    onChangeLinks(
      links.map((l) =>
        l.id === linkId
          ? {
              ...l,
              openMode:
                normalizeOpenMode(l.openMode) === OPEN_MODES.POPUP
                  ? OPEN_MODES.EMBEDDED
                  : OPEN_MODES.POPUP
            }
          : l
      )
    );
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '.82rem', color: 'var(--text-2)', cursor: 'pointer', minHeight: 36 }}>
                  <input
                    type="checkbox"
                    checked={autoOpenNewLink}
                    onChange={(e) => setAutoOpenNewLink(e.target.checked)}
                    style={{ accentColor: 'var(--primary)' }}
                  />
                  <span>⚡ {t('Media.AutoOpenOnStart') || 'Open automatically when interval starts'}</span>
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.82rem', color: 'var(--text-2)' }}>
                  <span>{t('Media.OpenModeLabel') || 'Open in:'}</span>
                  <select
                    aria-label={t('Media.OpenModeLabel') || 'Open mode'}
                    className="form-select"
                    style={{ minHeight: 34, padding: '4px 28px 4px 10px', fontSize: '.82rem', width: 'auto' }}
                    value={openModeNewLink}
                    onChange={(e) => setOpenModeNewLink(normalizeOpenMode(e.target.value))}
                  >
                    <option value={OPEN_MODES.EMBEDDED}>{t('Media.OpenMode_embedded') || 'Embedded frame'}</option>
                    <option value={OPEN_MODES.POPUP}>{t('Media.OpenMode_popup') || 'Floating window'}</option>
                  </select>
                </label>
              </div>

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
                  const isPopup = normalizeOpenMode(lnk.openMode) === OPEN_MODES.POPUP;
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

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={`quick-chip${isPopup ? ' active' : ''}`}
                          style={{ minHeight: 36, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          aria-pressed={isPopup}
                          title={isPopup ? (t('Media.OpenMode_popup') || 'Floating window') : (t('Media.OpenMode_embedded') || 'Embedded frame')}
                          onClick={() => handleToggleLinkOpenMode(lnk.id)}
                        >
                          <ExternalLinkIcon size={13} />
                          <span>
                            {isPopup
                              ? (t('Media.OpenMode_popupShort') || 'Floating')
                              : (t('Media.OpenMode_embeddedShort') || 'Frame')}
                          </span>
                        </button>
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
                            title={shouldAutoOpenInPopup(lnk) ? (t('Media.OpenFloating') || 'Open in floating window') : (t('Media.PreviewAction') || 'Preview in frame')}
                            onClick={() => {
                              const media = { kind: 'link', item: lnk };
                              if (shouldUseNativeEmbeddedWebView({ isAndroidNative: isNativeAndroid(), media })) {
                                openNativeEmbeddedWebView({
                                  url: lnk.url,
                                  title: lnk.title || '',
                                  showWorkoutControls: false
                                });
                              } else if (shouldUseSidePanelCompanion({ isCompanionActive: isSidePanelCompanionActive(), media })) {
                                openUrlInSidePanelCompanion(lnk.url, lnk.title || '');
                              } else if (shouldAutoOpenInPopup(lnk)) {
                                const res = openFloatingMediaWindow(lnk.url);
                                if (!res.opened) {
                                  setMediaError(t('Media.PopupBlockedHint') || 'Your browser blocked the floating window. Allow popups for this site or click "Open in floating window".');
                                } else {
                                  setMediaError('');
                                }
                              } else {
                                onPreviewMedia(media);
                              }
                            }}
                          >
                            {shouldAutoOpenInPopup(lnk) ? <ExternalLinkIcon size={15} /> : <EyeIcon size={15} />}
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
                {autoSwitchedNotice && (
                  <p style={{ fontSize: '.78rem', color: '#2dd4bf', margin: '2px 0 0', fontWeight: 500 }} role="status">
                    ⚡ {autoSwitchedNotice}
                  </p>
                )}
                {hasEmbeddedWebpage && !autoSwitchedNotice && (
                  <p style={{ fontSize: '.76rem', color: 'var(--text-3)', margin: '2px 0 0' }}>
                    💡 {t('Media.WebpageTip') || 'Some websites (tabs, articles, music platforms) block embedded frames. Switch a link to "Floating" if it fails to display.'}
                  </p>
                )}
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

