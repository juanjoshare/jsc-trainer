import React, { useState } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { calculateSectionDuration, formatDuration, calculateSubtreeDepth } from '../utils/routineCalculations';

export default function SectionTemplatePickerModal({
  templates = [],
  linkedCounts = {},
  targetDepth = 0,
  onSelectTemplate,
  onDeleteTemplate,
  onClose
}) {
  const { t, config } = useConfig();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const getTypeInfo = (typeVal) => {
    const found = config?.intervalTypes?.find((it) => it.value === typeVal);
    return found || { label: typeVal, color: 'var(--text-3)' };
  };

  const categories = ['all', ...new Set(templates.map((tpl) => tpl.category || 'general'))];

  const filtered = templates.filter((tpl) => {
    const matchesCat = categoryFilter === 'all' || (tpl.category || 'general') === categoryFilter;
    const matchesSearch =
      !search ||
      tpl.name.toLowerCase().includes(search.toLowerCase()) ||
      (tpl.description || '').toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const handleDelete = (id, e) => {
    e.stopPropagation();
    onDeleteTemplate(id);
    setConfirmDeleteId(null);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">{t('TemplateModal.PickerTitle')}</h3>
            <p className="modal-subtitle" style={{ fontSize: '0.85rem', color: 'var(--text-3)', marginTop: 2 }}>
              {t('TemplateModal.PickerSubtitle')}
              {targetDepth > 0 && ` · Inserting at Level ${targetDepth + 1} (Max remaining depth: ${3 - targetDepth})`}
            </p>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
          {templates.length > 0 && (
            <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className="form-input search-bar"
                placeholder="🔍 Search templates..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {categories.length > 2 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`period-pill ${categoryFilter === cat ? 'active' : ''}`}
                      onClick={() => setCategoryFilter(cat)}
                    >
                      {cat === 'all' ? (t('Common.All') || 'All') : cat.charAt(0).toUpperCase() + cat.slice(1)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {templates.length === 0 ? (
            <div className="empty-state" style={{ padding: '30px 10px' }}>
              <div className="empty-icon">📁</div>
              <p style={{ fontWeight: 600, color: 'var(--text-1)', marginBottom: 4 }}>
                {t('TemplateModal.NoTemplates')}
              </p>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-3)', maxWidth: 400, margin: '0 auto' }}>
                {t('TemplateModal.NoTemplatesHint')}
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <p style={{ color: 'var(--text-3)', textAlign: 'center', padding: 30 }}>
              No templates match "{search}".
            </p>
          ) : (
            <div className="template-cards-grid">
              {filtered.map((tpl) => {
                const totalSec = calculateSectionDuration(tpl);
                const formattedDuration = formatDuration(totalSec);
                const tplDepth = calculateSubtreeDepth(tpl.items || tpl.intervals || []);
                const exceedsDepth = targetDepth + tplDepth > 3;

                // Extract preview intervals and images count
                const previewIntervals = [];
                let intervalCount = 0;
                let imagesCount = 0;
                let subSectionsCount = 0;

                function extract(list) {
                  if (!Array.isArray(list)) return;
                  for (const it of list) {
                    if (it.itemType === 'section') {
                      subSectionsCount += 1;
                      extract(it.items || it.intervals || []);
                    } else {
                      intervalCount += 1;
                      if (Array.isArray(it.images)) imagesCount += it.images.length;
                      if (previewIntervals.length < 6) previewIntervals.push(it);
                    }
                  }
                }
                extract(tpl.items || tpl.intervals || []);

                return (
                  <div
                    key={tpl.id}
                    className={`template-picker-card ${exceedsDepth ? 'disabled-card' : ''}`}
                    style={{ opacity: exceedsDepth ? 0.65 : 1 }}
                  >
                    <div className="template-picker-card-header">
                      <div>
                        <div className="template-picker-card-title">
                          📁 {tpl.name}
                          {tpl.repetitions > 1 && (
                            <span style={{ fontSize: '0.75rem', marginLeft: 6, color: 'var(--primary)' }}>
                              🔁 {tpl.repetitions}×
                            </span>
                          )}
                        </div>
                        {tpl.description && (
                          <div className="template-picker-card-desc">
                            {tpl.description}
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                        <div className="section-duration-badge">
                          ⏱ {formattedDuration} · {intervalCount} {t('Manage.IntervalCount')}
                        </div>
                        {exceedsDepth && (
                          <span
                            style={{
                              fontSize: '0.72rem',
                              color: 'var(--danger)',
                              background: 'rgba(239, 68, 68, 0.12)',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              padding: '2px 6px',
                              borderRadius: '4px'
                            }}
                          >
                            ⚠️ Exceeds 3 levels (Depth: {tplDepth})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Metadata Badges */}
                    <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                      {subSectionsCount > 0 && (
                        <span style={{ fontSize: '0.75rem', color: '#a855f7' }}>
                          📁 {subSectionsCount} sub-sections
                        </span>
                      )}
                      {imagesCount > 0 && (
                        <span style={{ fontSize: '0.75rem', color: '#06b6d4' }}>
                          🖼 {imagesCount} images
                        </span>
                      )}
                    </div>

                    {/* Intervals preview */}
                    <div className="template-badge-row" style={{ marginTop: 8, marginBottom: 12 }}>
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
                              border: `1px solid ${tInfo.color}66`,
                              fontSize: '0.75rem'
                            }}
                          >
                            {tInfo.label} ({durLabel})
                          </span>
                        );
                      })}
                      {intervalCount > previewIntervals.length && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-3)', alignSelf: 'center' }}>
                          +{intervalCount - previewIntervals.length} more
                        </span>
                      )}
                    </div>

                    <div className="template-picker-card-footer">
                      {confirmDeleteId === tpl.id ? (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span style={{ fontSize: '0.8rem', color: 'var(--danger)' }}>
                            {(linkedCounts[tpl.id] || 0) > 0
                              ? (t('TemplateLink.PickerDeleteConfirmLinked', { count: linkedCounts[tpl.id] }) ||
                                `Unlinks ${linkedCounts[tpl.id]} routine(s). Delete?`)
                              : t('TemplateModal.DeleteConfirm')}
                          </span>
                          <button
                            type="button"
                            className="btn btn-danger btn-xs"
                            onClick={(e) => handleDelete(tpl.id, e)}
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(null);
                            }}
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Delete Template"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(tpl.id);
                          }}
                        >
                          🗑
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={exceedsDepth}
                        onClick={() => {
                          if (exceedsDepth) return;
                          onSelectTemplate(tpl);
                          onClose();
                        }}
                      >
                        + {t('TemplateModal.InsertBtn')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('CreateEdit.Cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}
