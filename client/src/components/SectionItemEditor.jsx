import React, { useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useConfig } from '../contexts/ConfigContext';
import { calculateSectionDuration, formatDuration } from '../utils/routineCalculations';
import { getPrimaryMetronomeTool } from '../utils/intervalTools';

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
    color: 'var(--text-3)',
    icon: ''
  };
  const effectiveColor = iv.customColor || typeDef.color;
  const imagesCount = Array.isArray(iv.images) ? iv.images.length : 0;

  return (
    <div ref={setNodeRef} style={style} className="interval-item section-nested-interval">
      <span className="interval-drag" {...attributes} {...listeners} title="Reorder">⠿</span>
      <div className="interval-info">
        <div className="interval-info-top">
          <span
            className="type-badge dynamic"
            style={{
              '--interval-color': effectiveColor,
              '--interval-color-alpha': `${effectiveColor}26`
            }}
          >
            {typeDef.icon ? `${typeDef.icon} ` : ''}{typeDef.label}
          </span>
          <span className="interval-name">{durLabel}</span>
          {iv.repeatTarget && (
            <span className="interval-image-badge" style={{ color: 'var(--primary)' }}>
              🎯 {iv.repeatTarget}
            </span>
          )}
          {imagesCount > 0 && (
            <span className="interval-image-badge" title={`${imagesCount} attached image(s)`}>
              🖼 {imagesCount}
            </span>
          )}
          {(() => {
            const metro = getPrimaryMetronomeTool(iv);
            return metro ? (
              <span
                className="interval-image-badge"
                style={{ color: metro.enabled ? '#2dd4bf' : 'var(--text-3)', opacity: metro.enabled ? 1 : 0.6 }}
                title={`Metronome ${metro.config.bpm} BPM (${metro.enabled ? 'on' : 'off'})`}
              >
                🥁 {metro.config.bpm} BPM{!metro.enabled ? ' (off)' : ''}
              </span>
            ) : null;
          })()}
        </div>
        {iv.description && <div className="interval-desc">{iv.description}</div>}
        {iv.notes && <div className="interval-desc" style={{ opacity: 0.75, fontSize: '.76rem' }}>📝 {iv.notes}</div>}
      </div>
      <div className="interval-actions">
        <button type="button" className="icon-btn" title="Edit" onClick={() => onEdit(iv, index, path)}>✏️</button>
        <button type="button" className="icon-btn" title="Duplicate" onClick={() => onDuplicate(index, path)}>📋</button>
        <button type="button" className="icon-btn danger" title="Delete" onClick={() => onDelete([index], path)}>🗑</button>
      </div>
    </div>
  );
}

export default function SectionItemEditor({
  section,
  path = [],
  depth = 1,
  templatesById = {},
  onRequestUnlinkSection,
  onUpdateSectionName,
  onUpdateSectionProps,
  onDuplicateSection,
  onDeleteSection,
  onSaveSectionAsTemplate,
  onAddIntervalToSection,
  onAddSubsection,
  onOpenTemplatePicker,
  onEditInterval,
  onDeleteInterval,
  onDuplicateInterval,
  onReorder,
  onReorderAtPath
}) {
  const { t } = useConfig();
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(section.name || '');
  const [collapsed, setCollapsed] = useState(false);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id
  });

  const childSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const childItems = Array.isArray(section.items)
    ? section.items
    : Array.isArray(section.intervals)
    ? section.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  const repetitions = Math.max(1, parseInt(section.repetitions, 10) || 1);
  const restBetweenRepsSec = Math.max(0, parseInt(section.restBetweenRepsSec, 10) || 0);
  const restAfterSectionSec = Math.max(0, parseInt(section.restAfterSectionSec, 10) || 0);

  const totalSec = calculateSectionDuration(section);
  const formattedTotal = formatDuration(totalSec);

  const handleNameBlur = () => {
    setIsEditingName(false);
    const trimmed = nameVal.trim() || `Section L${depth}`;
    setNameVal(trimmed);
    onUpdateSectionName(path, trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleNameBlur();
  };

  const handleChildDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !onReorderAtPath) return;
    const oldIndex = childItems.findIndex((it) => it.id === active.id);
    const newIndex = childItems.findIndex((it) => it.id === over.id);
    if (oldIndex >= 0 && newIndex >= 0) {
      onReorderAtPath(path, arrayMove(childItems, oldIndex, newIndex));
    }
  };

  const depthClass = `section-card depth-${Math.min(depth, 3)}`;
  const levelLabel = depth === 1 ? 'L1 · Section' : depth === 2 ? 'L2 · Sub-section' : 'L3 · Sub-section';

  let nestedIntervalCount = 0;
  function countIv(list) {
    for (const it of list) {
      if (it.itemType === 'section') countIv(it.items || []);
      else nestedIntervalCount += 1;
    }
  }
  countIv(childItems);

  const subSectionCount = childItems.filter((it) => it.itemType === 'section').length;
  const directIntervalCount = childItems.filter((it) => it.itemType !== 'section').length;

  return (
    <div ref={setNodeRef} style={style} className={`${depthClass}${collapsed ? ' section-collapsed' : ''}`}>
      {/* Section Header */}
      <div className="section-card-header">
        <div className="section-card-header-left">
          <span className="section-drag-handle" {...attributes} {...listeners} title="Reorder Section">⠿</span>
          <button
            type="button"
            className="section-collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand section' : 'Collapse section'}
            aria-expanded={!collapsed}
          >
            <span className={`section-collapse-chevron${collapsed ? ' is-collapsed' : ''}`}>▼</span>
          </button>
          <span className="section-icon">📁</span>
          <span className="section-level-badge">{levelLabel}</span>
          {section.sourceTemplateId && (
            <span
              className="section-level-badge"
              style={{ background: 'rgba(16,185,129,0.16)', color: '#34d399', border: '1px solid rgba(16,185,129,0.35)' }}
              title={t('TemplateLink.LinkedBadgeHint') || 'Linked to section template'}
            >
              🔗 {templatesById[section.sourceTemplateId]?.name || (t('TemplateLink.Linked') || 'Linked')}
            </span>
          )}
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
            <div className="section-title" onClick={() => setIsEditingName(true)} title="Click to rename section">
              <span>{section.name || `Section L${depth}`}</span>
              <span className="section-rename-icon">✏️</span>
            </div>
          )}
        </div>

        <div className="section-card-header-right">
          <div className="section-duration-badge" title={t('CreateEdit.SectionTotal')}>
            {repetitions > 1 ? `🔁 ${repetitions}× · ` : ''}⏱ {formattedTotal} · {nestedIntervalCount} {t('Manage.IntervalCount')}
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => onAddIntervalToSection(path)}
            title={t('CreateEdit.AddIntervalToSection')}
          >
            + {t('CreateEdit.AddInterval')}
          </button>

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

          {section.sourceTemplateId && onRequestUnlinkSection && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => onRequestUnlinkSection(path, section)}
              title={t('TemplateLink.UnlinkBtn') || 'Unlink from template'}
            >
              🔓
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

      {/* Block Repetitions & Auto-Rest Controls */}
      {!collapsed && onUpdateSectionProps && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            alignItems: 'center',
            padding: '8px 14px',
            background: 'rgba(255,255,255,0.02)',
            borderBottom: '1px solid var(--border)',
            fontSize: '0.78rem',
            color: 'var(--text-2)'
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>🔁 {t('Section.Repetitions') || 'Rounds'}:</span>
            <input
              type="number"
              min={1}
              max={99}
              className="form-input"
              value={repetitions}
              onChange={(e) =>
                onUpdateSectionProps(path, {
                  repetitions: Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1))
                })
              }
              style={{ width: '58px', padding: '4px 6px', fontSize: '0.8rem', textAlign: 'center' }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>💧 {t('Section.RestBetweenReps') || 'Rest between rounds (s)'}:</span>
            <input
              type="number"
              min={0}
              max={3600}
              className="form-input"
              value={restBetweenRepsSec}
              onChange={(e) =>
                onUpdateSectionProps(path, {
                  restBetweenRepsSec: Math.max(0, parseInt(e.target.value, 10) || 0)
                })
              }
              style={{ width: '68px', padding: '4px 6px', fontSize: '0.8rem', textAlign: 'center' }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>🌬️ {t('Section.RestAfterBlock') || 'Rest after block (s)'}:</span>
            <input
              type="number"
              min={0}
              max={3600}
              className="form-input"
              value={restAfterSectionSec}
              onChange={(e) =>
                onUpdateSectionProps(path, {
                  restAfterSectionSec: Math.max(0, parseInt(e.target.value, 10) || 0)
                })
              }
              style={{ width: '68px', padding: '4px 6px', fontSize: '0.8rem', textAlign: 'center' }}
            />
          </label>
        </div>
      )}

      {/* Collapsed summary pill */}
      {collapsed && (
        <div className="section-collapsed-summary">
          {repetitions > 1 && <span className="collapsed-pill">🔁 {repetitions}×</span>}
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
        <div className="section-intervals-body">
          {childItems.length === 0 ? (
            <div className="section-empty">
              <p>{t('CreateEdit.EmptySection')}</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-xs" onClick={() => onAddIntervalToSection(path)}>
                  + {t('CreateEdit.AddInterval')}
                </button>
                {depth < 3 && (
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => onAddSubsection(path, depth + 1)}>
                    📁 + Sub-section
                  </button>
                )}
              </div>
            </div>
          ) : (
            <DndContext sensors={childSensors} collisionDetection={closestCenter} onDragEnd={handleChildDragEnd}>
              <SortableContext items={childItems.map((it) => it.id)} strategy={verticalListSortingStrategy}>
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
                          templatesById={templatesById}
                          onRequestUnlinkSection={onRequestUnlinkSection}
                          onUpdateSectionName={onUpdateSectionName}
                          onUpdateSectionProps={onUpdateSectionProps}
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
                          onReorderAtPath={onReorderAtPath}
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
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>
    </div>
  );
}
