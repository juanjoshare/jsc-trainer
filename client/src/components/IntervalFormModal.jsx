import React, { useState, useEffect, useRef } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { compressImageFile, formatFileSize } from '../utils/imageCompressor';
import { SOUND_OPTIONS } from '../sounds';
import { normalizeIntervalTools } from '../utils/intervalTools';
import {
  normalizeIntervalLinks,
  normalizeIntervalAttachments,
  shouldAutoOpenInPopup,
  openFloatingMediaWindow
} from '../utils/intervalMedia';
import IntervalToolsConfigurator from './IntervalToolsConfigurator';
import IntervalMediaConfigurator from './IntervalMediaConfigurator';
import EmbeddedMediaModal from './EmbeddedMediaModal';
import Modal from './Modal';
import { ChevronDownIcon, ImageIcon, RotateCcwIcon, SlidersIcon, TrashIcon, UploadIcon } from './Icons';

const MAX_IMAGES = 5;
const QUICK_DURATIONS = [
  { label: '15s', duration: 15, unit: 'seconds' },
  { label: '20s', duration: 20, unit: 'seconds' },
  { label: '30s', duration: 30, unit: 'seconds' },
  { label: '45s', duration: 45, unit: 'seconds' },
  { label: '60s', duration: 60, unit: 'seconds' },
  { label: '90s', duration: 90, unit: 'seconds' },
  { label: '2m', duration: 2, unit: 'minutes' },
  { label: '3m', duration: 3, unit: 'minutes' },
  { label: '5m', duration: 5, unit: 'minutes' }
];

export default function IntervalFormModal({ interval, onSave, onClose }) {
  const { config, t } = useConfig();
  const isEdit = Boolean(interval);
  const fileInputRef = useRef(null);

  const defaultType = config.intervalTypes.length > 0 ? config.intervalTypes[0].value : 'work';

  const [duration, setDuration] = useState(interval?.duration || 30);
  const [unit, setUnit] = useState(interval?.unit || 'seconds');
  const [completionMode, setCompletionMode] = useState(
    ['manual', 'confirm'].includes(interval?.completionMode) ? interval.completionMode : 'timed'
  );
  const [type, setType] = useState(interval?.type || defaultType);
  const [customColor, setCustomColor] = useState(interval?.customColor || '');
  const [description, setDescription] = useState(interval?.description || '');
  const [notes, setNotes] = useState(interval?.notes || '');
  const [sound, setSound] = useState(interval?.sound || '');
  const [countdownSec, setCountdownSec] = useState(
    interval?.countdownSec !== null && interval?.countdownSec !== undefined ? String(interval.countdownSec) : ''
  );
  const [repeatTarget, setRepeatTarget] = useState(interval?.repeatTarget || '');
  const [images, setImages] = useState(Array.isArray(interval?.images) ? interval.images : []);
  const [links, setLinks] = useState(() => normalizeIntervalLinks(interval?.links));
  const [attachments, setAttachments] = useState(() => normalizeIntervalAttachments(interval?.attachments));
  const [tools, setTools] = useState(() => normalizeIntervalTools(interval?.tools));
  const [previewMedia, setPreviewMedia] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('basic'); // 'basic' | 'tools' | 'media'

  const mediaCount = links.length + attachments.length;
  const toolsCount = tools.length;

  const hasAdvancedValues = Boolean(
    interval?.customColor ||
    interval?.sound ||
    (interval?.countdownSec !== null && interval?.countdownSec !== undefined && interval?.countdownSec !== '') ||
    interval?.notes ||
    interval?.repeatTarget ||
    (Array.isArray(interval?.images) && interval.images.length > 0)
  );
  const [showAdvanced, setShowAdvanced] = useState(hasAdvancedValues);

  // Focus first input
  useEffect(() => {
    const el = document.getElementById('iv-duration');
    if (el) el.focus();
  }, []);

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    if (images.length + files.length > MAX_IMAGES) {
      setError(`${t('IntervalModal.MaxImagesError') || 'Maximum 5 images per interval allowed.'}`);
      e.target.value = '';
      return;
    }

    setError('');
    setCompressing(true);

    try {
      const compressedList = [];
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const result = await compressImageFile(file, { maxSizeBytes: 1024 * 1024, maxDimension: 1600 });
        compressedList.push(result);
      }

      setImages((prev) => [...prev, ...compressedList].slice(0, MAX_IMAGES));
    } catch (err) {
      setError(err.message || 'Failed to process and compress images.');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleRemoveImage = (imgId) => {
    setImages((prev) => prev.filter((img) => img.id !== imgId));
  };

  const handleSave = () => {
    if (!Number.isInteger(Number(duration)) || Number(duration) < 1) {
      setError(t('IntervalModal.ErrorPositiveDuration'));
      return;
    }
    if (description.length > 500) {
      setError(t('IntervalModal.ErrorDescLength'));
      return;
    }

    onSave({
      id: interval?.id || (crypto.randomUUID?.() || Math.random().toString(36).slice(2)),
      duration: Number(duration),
      unit,
      completionMode,
      type,
      customColor: customColor || null,
      description: description.trim(),
      notes: notes.trim(),
      sound: sound || null,
      countdownSec: countdownSec !== '' ? Number(countdownSec) : null,
      repeatTarget: repeatTarget.trim(),
      images: images.slice(0, MAX_IMAGES),
      links: normalizeIntervalLinks(links),
      attachments: normalizeIntervalAttachments(attachments),
      tools: normalizeIntervalTools(tools)
    });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      handleSave();
    }
  };

  return (
    <>
      <Modal
        title={isEdit ? t('IntervalModal.HeaderEdit') : t('IntervalModal.HeaderAdd')}
      size="md"
      onClose={onClose}
      closeLabel={t('Common.Close') || 'Close'}
      onKeyDown={handleKeyDown}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('IntervalModal.Cancel')}
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={compressing}>
            {isEdit ? t('IntervalModal.Save') : t('IntervalModal.Add')}
          </button>
        </>
      }
    >
      <div className="modal-body">
        {/* 3 Focused Tabs: Basic / Tools / Media (Progressive Disclosure) */}
        <div className="modal-tabs-bar" role="tablist" aria-label={t('IntervalModal.TabsLabel') || 'Interval sections'}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'basic'}
            className={`modal-tab-btn${activeTab === 'basic' ? ' active' : ''}`}
            onClick={() => setActiveTab('basic')}
          >
            <span>{t('IntervalModal.TabBasic') || 'Basic'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tools'}
            className={`modal-tab-btn${activeTab === 'tools' ? ' active' : ''}`}
            onClick={() => setActiveTab('tools')}
          >
            <span>{t('IntervalModal.TabTools') || 'Tools'}</span>
            {toolsCount > 0 && <span className="modal-tab-badge">{toolsCount}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'media'}
            className={`modal-tab-btn${activeTab === 'media' ? ' active' : ''}`}
            onClick={() => setActiveTab('media')}
          >
            <span>{t('IntervalModal.TabMedia') || 'Media'}</span>
            {mediaCount > 0 && <span className="modal-tab-badge">{mediaCount}</span>}
          </button>
        </div>

        {activeTab === 'basic' && (
          <>
        {/* Completion Mode Toggle: Timed Auto vs Confirm (+Overtime) vs Manual Free */}
        <div className="form-group" style={{ marginBottom: 12 }}>
          <span className="form-label" style={{ display: 'block', marginBottom: 6 }}>
            {t('IntervalModal.CompletionMode') || 'Completion mode'}
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            <button
              type="button"
              aria-pressed={completionMode === 'timed'}
              className={`focus-pill-btn${completionMode === 'timed' ? ' active' : ''}`}
              style={{ justifyContent: 'center', minHeight: 38, padding: '6px 8px' }}
              onClick={() => setCompletionMode('timed')}
            >
              ⏱️ {t('IntervalModal.ModeTimedShort') || 'Auto'}
            </button>
            <button
              type="button"
              aria-pressed={completionMode === 'confirm'}
              className={`focus-pill-btn${completionMode === 'confirm' ? ' active' : ''}`}
              style={{ justifyContent: 'center', minHeight: 38, padding: '6px 8px' }}
              onClick={() => setCompletionMode('confirm')}
            >
              🔔 {t('IntervalModal.ModeConfirmShort') || 'Confirm (+extra)'}
            </button>
            <button
              type="button"
              aria-pressed={completionMode === 'manual'}
              className={`focus-pill-btn${completionMode === 'manual' ? ' active' : ''}`}
              style={{ justifyContent: 'center', minHeight: 38, padding: '6px 8px' }}
              onClick={() => setCompletionMode('manual')}
            >
              ✋ {t('IntervalModal.ModeManualShort') || 'Free'}
            </button>
          </div>
          {completionMode === 'confirm' && (
            <div style={{ fontSize: '.76rem', color: 'var(--text-3)', marginTop: 6 }}>
              {t('IntervalModal.ModeConfirmHint') ||
                'Counts down to 00:00, alerts you, and keeps tracking real overtime until you tap Next.'}
            </div>
          )}
          {completionMode === 'manual' && (
            <div style={{ fontSize: '.76rem', color: 'var(--text-3)', marginTop: 6 }}>
              {t('IntervalModal.ModeManualHint') ||
                'Timer counts up and waits until you tap Complete (or press Space / Right Arrow / Bluetooth pedal).'}
            </div>
          )}
        </div>

        {/* Core Fields: Duration + Unit + Type + Description */}
        <div className="form-row">
          <div className="form-group" style={{ marginBottom: 10 }}>
            <label className="form-label" htmlFor="iv-duration">{t('IntervalModal.Duration')}</label>
            <input
              id="iv-duration"
              className="form-input"
              type="number"
              min={1}
              max={9999}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </div>
          <div className="form-group" style={{ marginBottom: 10 }}>
            <label className="form-label" htmlFor="iv-unit">{t('IntervalModal.Unit')}</label>
            <select id="iv-unit" className="form-select" value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="seconds">{t('IntervalModal.Seconds')}</option>
              <option value="minutes">{t('IntervalModal.Minutes')}</option>
            </select>
          </div>
        </div>

        {/* Quick Duration Chips */}
        <div style={{ marginBottom: 16 }}>
          <span className="form-label" style={{ display: 'block', marginBottom: 4 }}>
            {t('IntervalModal.QuickDurations') || 'Quick duration'}
          </span>
          <div className="quick-chips-row" style={{ marginTop: 0 }}>
            {QUICK_DURATIONS.map((q) => {
              const active = Number(duration) === q.duration && unit === q.unit;
              return (
                <button
                  key={q.label}
                  type="button"
                  className={`quick-chip${active ? ' active' : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    setDuration(q.duration);
                    setUnit(q.unit);
                  }}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="iv-type">{t('IntervalModal.Type')}</label>
          <select id="iv-type" className="form-select" value={type} onChange={(e) => setType(e.target.value)}>
            {config.intervalTypes.map((tItem) => (
              <option key={tItem.value} value={tItem.value}>
                {tItem.icon ? `${tItem.icon} ` : ''}{tItem.label}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="iv-desc">{t('IntervalModal.Description')}</label>
          <textarea
            id="iv-desc"
            className="form-input form-textarea"
            value={description}
            maxLength={500}
            rows={2}
            placeholder={t('IntervalModal.DescPlaceholder')}
            onChange={(e) => setDescription(e.target.value)}
          />
          <span style={{ fontSize: '.75rem', color: 'var(--text-3)', textAlign: 'right', display: 'block', marginTop: 2 }}>
            {description.length}/500
          </span>
        </div>

        {/* Progressive Disclosure: Advanced Options */}
        <div className="disclosure-box" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className="disclosure-trigger"
            onClick={() => setShowAdvanced((s) => !s)}
            aria-expanded={showAdvanced}
            style={{ padding: '10px 14px', minHeight: 42, fontSize: '.86rem' }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <SlidersIcon size={15} style={{ color: 'var(--primary)' }} />
              <span>{t('IntervalModal.AdvancedOptions') || 'Advanced options (color, sound, notes, images)'}</span>
            </span>
            <ChevronDownIcon
              size={15}
              style={{ transform: showAdvanced ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform .2s ease' }}
            />
          </button>

          {showAdvanced && (
            <div className="disclosure-body" style={{ padding: '14px' }}>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="iv-repeat">{t('IntervalModal.RepeatTarget') || 'Rep / Target Indicator'}</label>
                  <input
                    id="iv-repeat"
                    className="form-input"
                    type="text"
                    maxLength={40}
                    value={repeatTarget}
                    placeholder={t('IntervalModal.RepeatTargetPlaceholder') || 'e.g. 12 reps / Max effort'}
                    onChange={(e) => setRepeatTarget(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="iv-notes">{t('IntervalModal.Notes') || 'Coaching Notes (Optional)'}</label>
                  <input
                    id="iv-notes"
                    className="form-input"
                    type="text"
                    maxLength={300}
                    value={notes}
                    placeholder={t('IntervalModal.NotesPlaceholder') || 'Form cues, tempo, weight...'}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-row-3">
                <div className="form-group">
                  <label className="form-label" htmlFor="iv-color">{t('IntervalModal.CustomColor') || 'Color Override'}</label>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      id="iv-color"
                      type="color"
                      value={customColor || (config.intervalTypes.find((x) => x.value === type)?.color || '#6c63ff')}
                      onChange={(e) => setCustomColor(e.target.value)}
                      style={{ width: 42, height: 38, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                    {customColor && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Reset color override"
                        onClick={() => setCustomColor('')}
                      >
                        <RotateCcwIcon size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="iv-sound">{t('IntervalModal.Sound') || 'Transition Sound'}</label>
                  <select id="iv-sound" className="form-select" value={sound} onChange={(e) => setSound(e.target.value)}>
                    <option value="">{t('IntervalModal.InheritFromType') || 'Inherit from type'}</option>
                    {SOUND_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>{t(s.labelKey) || s.defaultLabel}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="iv-countdown">{t('IntervalModal.Countdown') || 'Pre-Countdown'}</label>
                  <select id="iv-countdown" className="form-select" value={countdownSec} onChange={(e) => setCountdownSec(e.target.value)}>
                    <option value="">{t('IntervalModal.InheritFromConfig') || 'Default'}</option>
                    <option value="0">0s</option>
                    <option value="3">3s</option>
                    <option value="5">5s</option>
                    <option value="10">10s</option>
                  </select>
                </div>
              </div>

              {/* Image Uploading Section */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label className="form-label" style={{ marginBottom: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ImageIcon size={14} />
                    <span>{t('IntervalModal.Images') || 'Interval Images'} ({images.length}/{MAX_IMAGES})</span>
                  </label>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>
                    {t('IntervalModal.MaxOneMb') || 'Max 1 MB each (auto-compressed)'}
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleImageUpload}
                  disabled={images.length >= MAX_IMAGES || compressing}
                />

                {images.length > 0 && (
                  <div className="interval-image-strip">
                    {images.map((img, idx) => (
                      <div key={img.id || idx} className="interval-image-thumb-card">
                        <img
                          src={img.dataUrl}
                          alt={img.name || `Image ${idx + 1}`}
                          className="interval-image-thumb-img"
                          style={{ cursor: 'pointer' }}
                          onClick={() => setPreviewMedia({ kind: 'image', item: img })}
                        />
                        <div className="interval-image-thumb-overlay">
                          <span className="interval-image-size-tag">{formatFileSize(img.sizeBytes)}</span>
                          <button
                            type="button"
                            className="interval-image-delete-btn"
                            style={{ width: 26, height: 26 }}
                            aria-label={t('Hint.RemoveImage') || 'Delete image'}
                            title={t('Hint.RemoveImage') || 'Delete image'}
                            onClick={() => handleRemoveImage(img.id)}
                          >
                            <TrashIcon size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {images.length < MAX_IMAGES && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: '100%', justifyContent: 'center', marginTop: images.length > 0 ? 8 : 0, borderStyle: 'dashed' }}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={compressing}
                  >
                    <UploadIcon size={15} />
                    <span>
                      {compressing
                        ? (t('IntervalModal.Compressing') || 'Compressing images...')
                        : `${t('IntervalModal.UploadImages') || 'Upload Images'} (${images.length}/${MAX_IMAGES})`}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
          </>
        )}

        {/* Links, Videos & Attached Files */}
        {activeTab === 'media' && (
          <IntervalMediaConfigurator
            links={links}
            attachments={attachments}
            onChangeLinks={setLinks}
            onChangeAttachments={setAttachments}
            onPreviewMedia={(media) => {
              if (media?.kind === 'link' && shouldAutoOpenInPopup(media.item)) {
                openFloatingMediaWindow(media.item.url);
              } else {
                setPreviewMedia(media);
              }
            }}
          />
        )}

        {/* Optional Interval Tools */}
        {activeTab === 'tools' && (
          <IntervalToolsConfigurator tools={tools} onChange={setTools} />
        )}

        {error && <p className="form-error" role="alert" style={{ marginBottom: 8 }}>{error}</p>}
      </div>
    </Modal>

    {previewMedia && (
      <EmbeddedMediaModal
        media={previewMedia}
        onClose={() => setPreviewMedia(null)}
        onOpenFloating={(url) => {
          const res = openFloatingMediaWindow(url);
          if (res.opened) setPreviewMedia(null);
          return res;
        }}
        onAutoFallback={(url) => {
          const res = openFloatingMediaWindow(url);
          if (res.opened) setPreviewMedia(null);
          return res;
        }}
      />
    )}
    </>
  );
}
