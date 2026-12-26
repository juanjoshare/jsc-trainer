import React, { useState, useRef, useEffect } from 'react';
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
import { getIntervalToolBadges } from '../utils/intervalTools';
import IntervalResourceChips from './IntervalResourceChips';
import {
  GripIcon,
  EditIcon,
  CopyIcon,
  TrashIcon,
  FolderIcon,
  LinkIcon,
  UnlinkIcon,
  SaveIcon,
  PlusIcon,
  MoreHorizontalIcon,
  LayersIcon,
  ChevronDownIcon
} from './Icons';

function NestedSortableInterval({
  iv,
  index,
  path,
  onEdit,
  onDelete,
  onDuplicate,
  onOpenMedia
}) {
  const { config, t } = useConfig();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: iv.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const durLabel = iv.unit === 'minutes' ? `${iv.duration}m` : `${iv.duration}s`;
  const typeDef = config.intervalTypes.find((ty) => ty.value === iv.type) || {
    label: iv.type,
    color: 'var(--text-3)',
    icon: ''
  };
  const effectiveColor = iv.customColor || typeDef.color;
  const imagesCount = Array.isArray(iv.images) ? iv.images.length : 0;

  return (
    <div ref={setNodeRef} style={style} className="interval-item section-nested-interval">
      <span
        className="interval-drag"
        {...attributes}
        {...listeners}
        title={t('Hint.DragToReorder') || 'Reorder'}
        aria-label={t('Hint.DragToReorder') || 'Reorder'}
      >
        <GripIcon size={16} />
      </span>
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
          <span className="interval-name">
            {iv.completionMode === 'manual'
              ? `✋ ${t('IntervalModal.ManualShort') || 'Manual'}`
              : iv.completionMode === 'confirm'
              ? `${durLabel} · 🔔`
              : durLabel}
          </span>
          {iv.repeatTarget && (
            <span className="interval-image-badge" style={{ color: 'var(--primary-text)' }}>
              {iv.repeatTarget}
            </span>
          )}
          {imagesCount > 0 && (
            <span className="interval-image-badge" title={`${imagesCount} attached image(s)`}>
              🖼 {imagesCount}
            </span>
          )}
          {getIntervalToolBadges(iv).map((badge) => (
            <span
              key={badge.key}
              className="interval-image-badge"
              style={{ color: badge.enabled ? badge.color : 'var(--text-3)', opacity: badge.enabled ? 1 : 0.6 }}
            >
              {badge.icon} {badge.text}{!badge.enabled ? ' (off)' : ''}
            </span>
          ))}
        </div>
        {iv.description && <div className="interval-desc">{iv.description}</div>}
        {iv.notes && <div className="interval-desc" style={{ opacity: 0.85, fontSize: '.78rem' }}>{iv.notes}</div>}
        <IntervalResourceChips interval={iv} onOpenMedia={onOpenMedia} compact />
      </div>
      <div className="interval-actions">
        <button
          type="button"
          className="icon-btn"
          title={t('Manage.Edit') || 'Edit'}
          aria-label={t('Hint.EditInterval') || 'Edit interval'}
          onClick={() => onEdit(iv, index, path)}
        >
          <EditIcon size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title={t('Manage.Duplicate') || 'Duplicate'}
          aria-label={t('Hint.DuplicateInterval') || 'Duplicate interval'}
          onClick={() => onDuplicate(index, path)}
        >
          <CopyIcon size={15} />
        </button>
        <button
          type="button"
          className="icon-btn danger"
          title={t('Manage.Delete') || 'Delete'}
          aria-label={t('Hint.DeleteInterval') || 'Delete interval'}
          onClick={() => onDelete([index], path)}
        >
          <TrashIcon size={15} />
        </button>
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
  onOpenMedia,
  onReorder,
  onReorderAtPath
}) {
  const { t } = useConfig();
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(section.name || '');
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    setNameVal(section.name || '');
  }, [section.name]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [menuOpen]);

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
    if (e.key === 'Escape') {
      setNameVal(section.name || '');
      setIsEditingName(false);
    }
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
  const levelLabel = `L${depth}`;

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
      {/* Decluttered Section Header */}
      <div className="section-card-header">
        <div className="section-card-header-left">
          <span
            className="section-drag-handle"
            {...attributes}
            {...listeners}
            title={t('Hint.DragToReorder') || 'Reorder Section'}
            aria-label={t('Hint.DragToReorder') || 'Reorder Section'}
          >
            <GripIcon size={16} />
          </span>
          <button
            type="button"
            className="section-collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand section' : 'Collapse section'}
            aria-label={collapsed ? 'Expand section' : 'Collapse section'}
            aria-expanded={!collapsed}
            style={{ minWidth: 32, minHeight: 32 }}
          >
            <ChevronDownIcon
              size={16}
              className={`section-collapse-chevron${collapsed ? ' is-collapsed' : ''}`}
            />
          </button>
          <FolderIcon size={16} style={{ color: 'var(--primary)' }} />
          <span className="section-level-badge">{levelLabel}</span>
          {section.sourceTemplateId && (
            <span
              className="section-level-badge"
              style={{
                background: 'rgba(16,185,129,0.14)',
                color: '#10b981',
                border: '1px solid rgba(16,185,129,0.35)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}
              title={t('TemplateLink.LinkedBadgeHint') || 'Linked to section template'}
            >
              <LinkIcon size={12} />
              <span>{templatesById[section.sourceTemplateId]?.name || (t('TemplateLink.Linked') || 'Linked')}</span>
            </span>
          )}
          {isEditingName ? (
            <input
              type="text"
              className="form-input section-name-input"
              value={nameVal}
              autoFocus
              aria-label={t('CreateEdit.SectionName') || 'Section Name'}
              onChange={(e) => setNameVal(e.target.value)}
              onBlur={handleNameBlur}
              onKeyDown={handleKeyDown}
            />
          ) : (
            <button
              type="button"
              className="section-title"
              style={{ background: 'none', border: 'none', fontFamily: 'inherit' }}
              onClick={() => setIsEditingName(true)}
              title={t('Hint.EditSectionName') || 'Click to rename section'}
            >
              <span>{section.name || `Section L${depth}`}</span>
              <EditIcon size={13} className="section-rename-icon" />
            </button>
          )}
        </div>

        <div className="section-card-header-right">
          <div className="section-duration-badge" title={t('CreateEdit.SectionTotal')}>
            {repetitions > 1 ? `${repetitions}× · ` : ''}{formattedTotal} · {nestedIntervalCount} {t('Manage.IntervalCount')}
          </div>

          <button
            type="button"
            className="btn btn-primary btn-xs"
            style={{ minHeight: 34 }}
            onClick={() => onAddIntervalToSection(path)}
            title={t('CreateEdit.AddIntervalToSection')}
          >
            <PlusIcon size={14} />
            <span>{t('CreateEdit.AddInterval')}</span>
          </button>

          {/* Secondary Actions Overflow Menu */}
          <div className="overflow-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={t('Common.MoreActions') || 'More actions'}
              title={t('Common.MoreActions') || 'More actions'}
            >
              <MoreHorizontalIcon size={16} />
            </button>

            {menuOpen && (
              <div className="overflow-menu-panel" role="menu">
                {depth < 3 && (
                  <button
                    type="button"
                    className="nav-account-menu-item"
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); onAddSubsection(path, depth + 1); }}
                  >
                    <FolderIcon size={15} />
                    <span>+ {t('CreateEdit.AddSection') || 'Sub-section'} (L{depth + 1})</span>
                  </button>
                )}
                {depth < 3 && onOpenTemplatePicker && (
                  <button
                    type="button"
                    className="nav-account-menu-item"
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); onOpenTemplatePicker(path, depth); }}
                  >
                    <LayersIcon size={15} />
                    <span>{t('CreateEdit.FromTemplate') || 'Insert Template'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="nav-account-menu-item"
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); onSaveSectionAsTemplate(section, path); }}
                >
                  <SaveIcon size={15} />
                  <span>{t('CreateEdit.SaveAsTemplate')}</span>
                </button>
                <button
                  type="button"
                  className="nav-account-menu-item"
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); onDuplicateSection(path); }}
                >
                  <CopyIcon size={15} />
                  <span>{t('CreateEdit.DuplicateSection')}</span>
                </button>
                {section.sourceTemplateId && onRequestUnlinkSection && (
                  <button
                    type="button"
                    className="nav-account-menu-item"
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); onRequestUnlinkSection(path, section); }}
                  >
                    <UnlinkIcon size={15} />
                    <span>{t('TemplateLink.UnlinkBtn') || 'Unlink from template'}</span>
                  </button>
                )}
                <div style={{ borderTop: '1px solid var(--border)', margin: '4px 0' }} />
                <button
                  type="button"
                  className="nav-account-menu-item danger"
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); onDeleteSection(path, section); }}
                >
                  <TrashIcon size={15} />
                  <span>{t('CreateEdit.DeleteSection')}</span>
                </button>
              </div>
            )}
          </div>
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
            <span>{t('Section.Repetitions') || 'Rounds'}:</span>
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
            <span>{t('Section.RestBetweenReps') || 'Rest between rounds (s)'}:</span>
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
            <span>{t('Section.RestAfterBlock') || 'Rest after block (s)'}:</span>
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
          {repetitions > 1 && <span className="collapsed-pill">{repetitions}×</span>}
          {subSectionCount > 0 && (
            <span className="collapsed-pill">{subSectionCount} {t('Common.SubSections') || 'sub-sections'}</span>
          )}
          {directIntervalCount > 0 && (
            <span className="collapsed-pill">{directIntervalCount} {t('Manage.IntervalCount')}</span>
          )}
          {subSectionCount === 0 && directIntervalCount === 0 && (
            <span className="collapsed-pill" style={{ opacity: 0.7 }}>Empty</span>
          )}
          <span className="collapsed-pill" style={{ color: 'var(--primary-text)', fontWeight: 600 }}>{formattedTotal}</span>
        </div>
      )}

      {/* Section Children Body */}
      <div className={`section-body-animate${collapsed ? ' section-body-hidden' : ''}`}>
        <div className="section-intervals-body">
          {childItems.length === 0 ? (
            <div className="section-empty">
              <p>{t('CreateEdit.EmptySection')}</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary btn-xs" style={{ minHeight: 34 }} onClick={() => onAddIntervalToSection(path)}>
                  <PlusIcon size={14} />
                  <span>{t('CreateEdit.AddInterval')}</span>
                </button>
                {depth < 3 && (
                  <button type="button" className="btn btn-ghost btn-xs" style={{ minHeight: 34 }} onClick={() => onAddSubsection(path, depth + 1)}>
                    <FolderIcon size={14} />
                    <span>+ {t('CreateEdit.AddSection') || 'Sub-section'}</span>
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
                          onOpenMedia={onOpenMedia}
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
                        onOpenMedia={onOpenMedia}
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
