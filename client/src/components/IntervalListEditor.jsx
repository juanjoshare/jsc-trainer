import React, { useState, useEffect } from 'react';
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
import { getIntervalToolBadges } from '../utils/intervalTools';
import {
  shouldAutoOpenInPopup,
  prefetchEmbeddabilityForItems,
  openFloatingMediaWindow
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
import SectionItemEditor from './SectionItemEditor';
import IntervalResourceChips from './IntervalResourceChips';
import EmbeddedMediaModal from './EmbeddedMediaModal';
import { GripIcon, EditIcon, CopyIcon, TrashIcon } from './Icons';

function SortableStandaloneInterval({
  iv,
  index,
  onEdit,
  onDelete,
  onDuplicate,
  onOpenMedia,
  isSelected,
  onToggleSelect
}) {
  const { config, t } = useConfig();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: iv.id
  });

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
    <div ref={setNodeRef} style={style} className="interval-item standalone-interval">
      <input
        type="checkbox"
        checked={isSelected}
        aria-label={`Select interval ${iv.description || typeDef.label}`}
        onChange={() => onToggleSelect(index)}
        style={{ accentColor: 'var(--primary)', cursor: 'pointer', flexShrink: 0, width: 18, height: 18 }}
      />
      <span className="interval-drag" {...attributes} {...listeners} title={t('Hint.DragToReorder') || 'Reorder'} aria-label={t('Hint.DragToReorder') || 'Reorder'}>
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
          <span className="interval-name">{durLabel}</span>
          {iv.repeatTarget && (
            <span className="interval-image-badge" style={{ color: 'var(--primary-text)' }}>
              🎯 {iv.repeatTarget}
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
        {iv.notes && <div className="interval-desc" style={{ opacity: 0.75, fontSize: '.76rem' }}>📝 {iv.notes}</div>}
        <IntervalResourceChips interval={iv} onOpenMedia={onOpenMedia} compact />
      </div>
      <div className="interval-actions">
        <button
          type="button"
          className="icon-btn"
          title={t('Manage.Edit') || 'Edit'}
          aria-label={t('Hint.EditInterval') || 'Edit interval'}
          onClick={() => onEdit(iv, index, null)}
        >
          <EditIcon size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title={t('Manage.Duplicate') || 'Duplicate'}
          aria-label={t('Hint.DuplicateInterval') || 'Duplicate interval'}
          onClick={() => onDuplicate(index, null)}
        >
          <CopyIcon size={15} />
        </button>
        <button
          type="button"
          className="icon-btn danger"
          title={t('Manage.Delete') || 'Delete'}
          aria-label={t('Hint.DeleteInterval') || 'Delete interval'}
          onClick={() => onDelete([index], null)}
        >
          <TrashIcon size={15} />
        </button>
      </div>
    </div>
  );
}

export default function IntervalListEditor({
  items = [],
  templatesById = {},
  onRequestUnlinkSection,
  onReorder,
  onReorderAtPath,
  onEditInterval,
  onDeleteInterval,
  onDuplicateInterval,
  onUpdateSectionName,
  onUpdateSectionProps,
  onDuplicateSection,
  onDeleteSection,
  onSaveSectionAsTemplate,
  onAddIntervalToSection,
  onAddSubsection,
  onOpenTemplatePicker
}) {
  const { t } = useConfig();
  const [selectedStandalone, setSelectedStandalone] = useState(new Set());
  const [previewMedia, setPreviewMedia] = useState(null);

  const handleOpenMedia = (media) => {
    if (shouldUseNativeEmbeddedWebView({ isAndroidNative: isNativeAndroid(), media })) {
      openNativeEmbeddedWebView({
        url: media.item.url,
        title: media.item.title || '',
        showWorkoutControls: false
      });
    } else if (shouldUseSidePanelCompanion({ isCompanionActive: isSidePanelCompanionActive(), media })) {
      openUrlInSidePanelCompanion(media.item.url, media.item.title || '');
    } else if (media?.kind === 'link' && shouldAutoOpenInPopup(media.item)) {
      openFloatingMediaWindow(media.item.url);
    } else {
      setPreviewMedia(media);
    }
  };

  useEffect(() => {
    if (items && items.length > 0) {
      prefetchEmbeddabilityForItems(items);
    }
  }, [items]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((it) => it.id === active.id);
    const newIndex = items.findIndex((it) => it.id === over.id);
    if (oldIndex >= 0 && newIndex >= 0) {
      onReorder(arrayMove(items, oldIndex, newIndex));
    }
  };

  const toggleSelectStandalone = (index) => {
    setSelectedStandalone((prev) => {
      const next = new Set(prev);
      next.has(index) ? next.delete(index) : next.add(index);
      return next;
    });
  };

  const handleBulkDeleteStandalone = () => {
    onDeleteInterval([...selectedStandalone].sort((a, b) => b - a), null);
    setSelectedStandalone(new Set());
  };

  if (!items || items.length === 0) {
    return <div className="interval-empty">{t('IntervalEditor.NoIntervals')}</div>;
  }

  return (
    <div className="interval-list-container">
      {selectedStandalone.size > 0 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 10, alignItems: 'center' }}>
          <span style={{ fontSize: '.85rem', color: 'var(--text-2)' }}>
            {selectedStandalone.size} {t('IntervalEditor.Selected')}
          </span>
          <button type="button" className="btn btn-danger btn-sm" onClick={handleBulkDeleteStandalone}>
            🗑 {t('IntervalEditor.DeleteSelected')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedStandalone(new Set())}>
            {t('IntervalEditor.Clear')}
          </button>
        </div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={items.map((it) => it.id)} strategy={verticalListSortingStrategy}>
          <div className="interval-list">
            {items.map((item, index) => {
              if (item.itemType === 'section') {
                return (
                  <SectionItemEditor
                    key={item.id}
                    section={item}
                    path={[index]}
                    depth={1}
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
                    onOpenMedia={handleOpenMedia}
                    onReorder={onReorder}
                    onReorderAtPath={onReorderAtPath}
                  />
                );
              }

              return (
                <SortableStandaloneInterval
                  key={item.id}
                  iv={item}
                  index={index}
                  onEdit={onEditInterval}
                  onDelete={onDeleteInterval}
                  onDuplicate={onDuplicateInterval}
                  onOpenMedia={handleOpenMedia}
                  isSelected={selectedStandalone.has(index)}
                  onToggleSelect={toggleSelectStandalone}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>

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
    </div>
  );
}
