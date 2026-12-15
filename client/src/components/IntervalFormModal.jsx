import React, { useState, useEffect, useRef } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { compressImageFile, formatFileSize } from '../utils/imageCompressor';
import { SOUND_OPTIONS } from '../sounds';
import { normalizeIntervalTools } from '../utils/intervalTools';
import IntervalToolsConfigurator from './IntervalToolsConfigurator';

const MAX_IMAGES = 5;

export default function IntervalFormModal({ interval, onSave, onClose }) {
  const { config, t } = useConfig();
  const isEdit = Boolean(interval);
  const fileInputRef = useRef(null);

  const defaultType = config.intervalTypes.length > 0 ? config.intervalTypes[0].value : 'work';

  const [duration, setDuration] = useState(interval?.duration || 30);
  const [unit, setUnit] = useState(interval?.unit || 'seconds');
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
  const [tools, setTools] = useState(() => normalizeIntervalTools(interval?.tools));
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState('');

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
      type,
      customColor: customColor || null,
      description: description.trim(),
      notes: notes.trim(),
      sound: sound || null,
      countdownSec: countdownSec !== '' ? Number(countdownSec) : null,
      repeatTarget: repeatTarget.trim(),
      images: images.slice(0, MAX_IMAGES),
      tools: normalizeIntervalTools(tools)
    });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
      handleSave();
    }
    if (e.key === 'Escape') onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-md" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="modal-header">
          <h3 className="modal-title">{isEdit ? t('IntervalModal.HeaderEdit') : t('IntervalModal.HeaderAdd')}</h3>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="form-row">
            <div className="form-group">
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
            <div className="form-group">
              <label className="form-label" htmlFor="iv-unit">{t('IntervalModal.Unit')}</label>
              <select id="iv-unit" className="form-select" value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="seconds">{t('IntervalModal.Seconds')}</option>
                <option value="minutes">{t('IntervalModal.Minutes')}</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="iv-type">{t('IntervalModal.Type')}</label>
              <select id="iv-type" className="form-select" value={type} onChange={(e) => setType(e.target.value)}>
                {config.intervalTypes.map((tItem) => (
                  <option key={tItem.value} value={tItem.value}>{tItem.icon ? `${tItem.icon} ` : ''}{tItem.label}</option>
                ))}
              </select>
            </div>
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
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => setCustomColor('')}>
                    ↺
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

          <div className="form-group">
            <label className="form-label" htmlFor="iv-desc">{t('IntervalModal.Description')}</label>
            <textarea
              id="iv-desc"
              className="form-input form-textarea"
              value={description}
              maxLength={500}
              placeholder={t('IntervalModal.DescPlaceholder')}
              onChange={(e) => setDescription(e.target.value)}
            />
            <span style={{ fontSize: '.75rem', color: 'var(--text-3)', textAlign: 'right', display: 'block', marginTop: 2 }}>
              {description.length}/500
            </span>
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

          {/* Image Uploading Section */}
          <div className="form-group" style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="form-label" style={{ marginBottom: 0 }}>
                🖼 {t('IntervalModal.Images') || 'Interval Images'} ({images.length}/{MAX_IMAGES})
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

            {/* Thumbnail Strip */}
            {images.length > 0 && (
              <div className="interval-image-strip">
                {images.map((img, idx) => (
                  <div key={img.id || idx} className="interval-image-thumb-card">
                    <img src={img.dataUrl} alt={img.name || `Image ${idx + 1}`} className="interval-image-thumb-img" />
                    <div className="interval-image-thumb-overlay">
                      <span className="interval-image-size-tag">{formatFileSize(img.sizeBytes)}</span>
                      <button
                        type="button"
                        className="interval-image-delete-btn"
                        title="Delete image"
                        onClick={() => handleRemoveImage(img.id)}
                      >
                        🗑
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Upload Button */}
            {images.length < MAX_IMAGES && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ width: '100%', marginTop: images.length > 0 ? 8 : 0, borderStyle: 'dashed' }}
                onClick={() => fileInputRef.current?.click()}
                disabled={compressing}
              >
                {compressing
                  ? `⏳ ${t('IntervalModal.Compressing') || 'Compressing images...'}`
                  : `📤 + ${t('IntervalModal.UploadImages') || 'Upload Images'} (${images.length}/${MAX_IMAGES})`}
              </button>
            )}
          </div>

          {/* Optional Interval Tools */}
          <IntervalToolsConfigurator tools={tools} onChange={setTools} />

          {error && <p className="form-error" style={{ marginBottom: 8 }}>{error}</p>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('IntervalModal.Cancel')}</button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={compressing}>
            {isEdit ? t('IntervalModal.Save') : t('IntervalModal.Add')}
          </button>
        </div>
      </div>
    </div>
  );
}
