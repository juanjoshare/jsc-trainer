import React, { useState } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { calculateSectionDuration, formatDuration, calculateSubtreeDepth } from '../utils/routineCalculations';

export const TEMPLATE_CATEGORIES = [
  'general',
  'warmup',
  'hiit',
  'tabata',
  'strength',
  'cardio',
  'mobility',
  'cooldown'
];

export default function SaveSectionTemplateModal({ section, onSave, onClose }) {
  const { t, config } = useConfig();
  const [name, setName] = useState(section?.name || '');
  const [description, setDescription] = useState(section?.description || '');
  const [category, setCategory] = useState(section?.category || 'general');
  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);

  const totalSec = calculateSectionDuration(section);
  const formattedDuration = formatDuration(totalSec);
  const depth = calculateSubtreeDepth(section?.items || section?.intervals || []);

  // Collect recursive stats and preview intervals
  let totalIntervals = 0;
  let totalSubsections = 0;
  let totalImages = 0;
  const previewIntervals = [];

  function traverse(list) {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (item.itemType === 'section') {
        totalSubsections += 1;
        traverse(item.items || item.intervals || []);
      } else {
        totalIntervals += 1;
        if (Array.isArray(item.images)) totalImages += item.images.length;
        if (previewIntervals.length < 8) {
          previewIntervals.push(item);
        }
      }
    }
  }

  const childItems = Array.isArray(section?.items)
    ? section.items
    : (Array.isArray(section?.intervals) ? section.intervals.map((iv) => ({ ...iv, itemType: 'interval' })) : []);

  traverse(childItems);

  // Helper for interval colors
  const getTypeInfo = (typeVal) => {
    const found = config?.intervalTypes?.find((it) => it.value === typeVal);
    return found || { label: typeVal, color: 'var(--text-3)' };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError(t('Toast.ErrorNameRequired'));
      return;
    }
    if (totalIntervals === 0) {
      setNameError('Cannot save an empty section as template.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        description: description.trim(),
        category,
        repetitions: Math.max(1, parseInt(section?.repetitions, 10) || 1),
        restBetweenRepsSec: Math.max(0, parseInt(section?.restBetweenRepsSec, 10) || 0),
        restAfterSectionSec: Math.max(0, parseInt(section?.restAfterSectionSec, 10) || 0),
        items: childItems
      });
      onClose();
    } catch (err) {
      setNameError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-md" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">{t('TemplateModal.SaveTitle')}</h3>
            <p className="modal-subtitle" style={{ fontSize: '0.85rem', color: 'var(--text-3)', marginTop: 2 }}>
              {t('TemplateModal.SaveSubtitle')}
            </p>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {/* Live Stats Preview */}
            <div className="template-preview-banner" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="template-preview-badge">⏱ {formattedDuration}</span>
              <span className="template-preview-count">
                {totalIntervals} {t('Manage.IntervalCount')}
              </span>
              {totalSubsections > 0 && (
                <span className="template-preview-count" style={{ color: '#a855f7' }}>
                  📁 {totalSubsections} sub-sections
                </span>
              )}
              {totalImages > 0 && (
                <span className="template-preview-count" style={{ color: '#06b6d4' }}>
                  🖼 {totalImages} images
                </span>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="template-name">
                {t('TemplateModal.TemplateName')}
              </label>
              <input
                id="template-name"
                className={`form-input${nameError ? ' error' : ''}`}
                type="text"
                value={name}
                maxLength={80}
                placeholder={t('TemplateModal.TemplateNamePlaceholder')}
                autoFocus
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError('');
                }}
              />
              {nameError && <span className="form-error">{nameError}</span>}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="template-category">
                {t('TemplateModal.Category') || 'Category'}
              </label>
              <select
                id="template-category"
                className="form-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="template-desc">
                {t('TemplateModal.Description')}
              </label>
              <textarea
                id="template-desc"
                className="form-input form-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 300))}
                placeholder={t('TemplateModal.DescriptionPlaceholder')}
                rows={2}
              />
            </div>

            {/* Intervals Preview List */}
            <div className="template-intervals-preview">
              <label className="form-label" style={{ marginBottom: 6 }}>
                {t('CreateEdit.Intervals')} Preview
              </label>
              <div className="template-badge-row">
                {previewIntervals.map((iv, idx) => {
                  const tInfo = getTypeInfo(iv.type);
                  const durLabel = iv.unit === 'minutes' ? `${iv.duration}m` : `${iv.duration}s`;
                  return (
                    <span
                      key={idx}
                      className="type-badge"
                      style={{
                        backgroundColor: `${tInfo.color}26`,
                        color: tInfo.color,
                        border: `1px solid ${tInfo.color}66`
                      }}
                    >
                      {tInfo.label} ({durLabel})
                    </span>
                  );
                })}
                {totalIntervals > previewIntervals.length && (
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-3)', alignSelf: 'center' }}>
                    +{totalIntervals - previewIntervals.length} more
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t('CreateEdit.Cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('CreateEdit.Saving') : `💾 ${t('TemplateModal.SaveBtn')}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
