import React, { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useConfig } from '../contexts/ConfigContext';
import { calculateSectionDuration, formatDuration } from '../utils/routineCalculations';

function NestedSortableInterval({
  iv,
  index,
  path,
  onEdit,
  onDelete,
  onDuplicate
}) {
  const { config } = useConfig();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: iv.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const durLabel = iv.unit === 'minutes' ? `${iv.duration}m` : `${iv.duration}s`;
  const typeDef = config.intervalTypes.find((t) => t.value === iv.type) || {
    label: iv.type,
    color: 'var(--text-3)'
  };

  const imagesCount = Array.isArray(iv.images) ? iv.images.length : 0;

  return (
    <div ref={setNodeRef} style={style} className="interval-item section-nested-interval">
      <span className="interval-drag" {...attributes} {...listeners} title="Reorder">⠿</span>
      <div className="interval-info">
        <div className="interval-info-top">
          <span
            className="type-badge dynamic"
            style={{
              '--interval-color': typeDef.color,
              '--interval-color-alpha': `${typeDef.color}26`
            }}
          >
            {typeDef.label}
          </span>
          <span className="interval-name">{durLabel}</span>
          {imagesCount > 0 && (
            <span className="interval-image-badge" title={`${imagesCount} attached image(s)`}>
              🖼 {imagesCount}
            </span>
          )}
        </div>
        {iv.description && <div className="interval-desc">{iv.description}</div>}
      </div>
      <div className="interval-actions">
        <button
          type="button"
          className="icon-btn"
          title="Edit"
          onClick={() => onEdit(iv, index, path)}
        >
          ✏️
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Duplicate"
          onClick={() => onDuplicate(index, path)}
        >
          📋
        </button>
        <button
          type="button"
          className="icon-btn danger"
          title="Delete"
          onClick={() => onDelete([index], path)}
        >
          🗑
        </button>
      </div>
    </div>
  );
}

export default function SectionItemEditor({
  section,
  path = [],
  depth = 1,
  onUpdateSectionName,
  onDuplicateSection,
  onDeleteSection,
  onSaveSectionAsTemplate,
  onAddIntervalToSection,
  onAddSubsection,
  onOpenTemplatePicker,
  onEditInterval,
  onDeleteInterval,
  onDuplicateInterval,
  onReorder
}) {
  const { t } = useConfig();
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(section.name || '');
  const [collapsed, setCollapsed] = useState(false);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const childItems = Array.isArray(section.items)
    ? section.items
    : (Array.isArray(section.intervals) ? section.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  const totalSec = calculateSectionDuration(section);
  const formattedTotal = formatDuration(totalSec);

  const handleNameBlur = () => {
    setIsEditingName(false);
    const trimmed = nameVal.trim() || `Section L${depth}`;
    setNameVal(trimmed);
    onUpdateSectionName(path, trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      handleNameBlur();
    }
  };

  const depthClass = `section-card depth-${Math.min(depth, 3)}`;
  const levelLabel = depth === 1 ? 'L1 · Section' : depth === 2 ? 'L2 · Sub-section' : 'L3 · Sub-section';

  // Count total intervals recursively inside this section
  let nestedIntervalCount = 0;
  function countIv(list) {
    for (const it of list) {
      if (it.itemType === 'section') countIv(it.items || []);
      else nestedIntervalCount += 1;
    }
  }
  countIv(childItems);

  // Count subsections at immediate level
  const subSectionCount = childItems.filter(it => it.itemType === 'section').length;
  const directIntervalCount = childItems.filter(it => it.itemType !== 'section').length;

  return (
    <div ref={setNodeRef} style={style} className={`${depthClass}${collapsed ? ' section-collapsed' : ''}`}>
      {/* Section Header */}
      <div className="section-card-header">
        <div className="section-card-header-left">
          <span className="section-drag-handle" {...attributes} {...listeners} title="Reorder Section">
            ⠿
          </span>
          <button
            type="button"
            className="section-collapse-btn"
            onClick={() => setCollapsed(c => !c)}
            title={collapsed ? 'Expand section' : 'Collapse section'}
            aria-expanded={!collapsed}
          >
            <span className={`section-collapse-chevron${collapsed ? ' is-collapsed' : ''}`}>▼</span>
          </button>
          <span className="section-icon">📁</span>
          <span className="section-level-badge">{levelLabel}</span>
          {isEditingName ? (
            <input
              type="text"
              className="form-input section-name-input"
              value={nameVal}
              autoFocus
              onChange={(e) => setNameVal(e.target.value)}
              onBlur={handleNameBlur}
              onKeyDown={handleKeyDown}
            />
          ) : (
            <div
              className="section-title"
              onClick={() => setIsEditingName(true)}
              title="Click to rename section"
            >
              <span>{section.name || `Section L${depth}`}</span>
              <span className="section-rename-icon">✏️</span>
            </div>
          )}
        </div>

        <div className="section-card-header-right">
          {/* Live Section Duration Badge */}
          <div className="section-duration-badge" title={t('CreateEdit.SectionTotal')}>
            ⏱ {formattedTotal} · {nestedIntervalCount} {t('Manage.IntervalCount')}
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => onAddIntervalToSection(path)}
            title={t('CreateEdit.AddIntervalToSection')}
          >
            + {t('CreateEdit.AddInterval')}
          </button>

          {/* Add Sub-section (only if depth < 3) */}
          {depth < 3 && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => onAddSubsection(path, depth + 1)}
              title={`Add Level ${depth + 1} Sub-section`}
            >
              📁 + Sub-section
            </button>
          )}

          {/* Template Picker (only if depth < 3) */}
          {depth < 3 && onOpenTemplatePicker && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => onOpenTemplatePicker(path, depth)}
              title="Insert section template here"
            >
              📑 Template
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={() => onSaveSectionAsTemplate(section)}
            title={t('CreateEdit.SaveAsTemplate')}
          >
            💾
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => onDuplicateSection(path)}
            title={t('CreateEdit.DuplicateSection')}
          >
            📋
          </button>

          <button
            type="button"
            className="icon-btn danger"
            onClick={() => onDeleteSection(path)}
            title={t('CreateEdit.DeleteSection')}
          >
            🗑
          </button>
        </div>
      </div>

      {/* Collapsed summary pill */}
      {collapsed && (
        <div className="section-collapsed-summary">
          {subSectionCount > 0 && (
            <span className="collapsed-pill">📁 {subSectionCount} sub-section{subSectionCount !== 1 ? 's' : ''}</span>
          )}
          {directIntervalCount > 0 && (
            <span className="collapsed-pill">⏱ {directIntervalCount} interval{directIntervalCount !== 1 ? 's' : ''}</span>
          )}
          {subSectionCount === 0 && directIntervalCount === 0 && (
            <span className="collapsed-pill" style={{ opacity: 0.5 }}>Empty</span>
          )}
          <span className="collapsed-pill" style={{ color: 'var(--primary)', fontWeight: 600 }}>{formattedTotal}</span>
        </div>
      )}

      {/* Section Children Body */}
      <div className={`section-body-animate${collapsed ? ' section-body-hidden' : ''}`}>
        {/* Inner wrapper required for grid-rows height-animation */}
        <div className="section-intervals-body">
          {childItems.length === 0 ? (
            <div className="section-empty">
              <p>{t('CreateEdit.EmptySection')}</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  onClick={() => onAddIntervalToSection(path)}
                >
                  + {t('CreateEdit.AddInterval')}
                </button>
                {depth < 3 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => onAddSubsection(path, depth + 1)}
                  >
                    📁 + Sub-section
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="section-interval-list">
              {childItems.map((child, idx) => {
                const childPath = [...path, idx];
                if (child.itemType === 'section') {
                  return (
                    <SectionItemEditor
                      key={child.id}
                      section={child}
                      path={childPath}
                      depth={depth + 1}
                      onUpdateSectionName={onUpdateSectionName}
                      onDuplicateSection={onDuplicateSection}
                      onDeleteSection={onDeleteSection}
                      onSaveSectionAsTemplate={onSaveSectionAsTemplate}
                      onAddIntervalToSection={onAddIntervalToSection}
                      onAddSubsection={onAddSubsection}
                      onOpenTemplatePicker={onOpenTemplatePicker}
                      onEditInterval={onEditInterval}
                      onDeleteInterval={onDeleteInterval}
                      onDuplicateInterval={onDuplicateInterval}
                      onReorder={onReorder}
                    />
                  );
                }

                return (
                  <NestedSortableInterval
                    key={child.id}
                    iv={child}
                    index={idx}
                    path={path}
                    onEdit={onEditInterval}
                    onDelete={onDeleteInterval}
                    onDuplicate={onDuplicateInterval}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
