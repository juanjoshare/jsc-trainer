import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  getSectionTemplate,
  createSectionTemplate,
  updateSectionTemplate,
  getSectionTemplates,
  deleteSectionTemplate,
  getRoutinesLinkedToTemplate
} from '../api';
import { useConfig } from '../contexts/ConfigContext';
import IntervalListEditor from '../components/IntervalListEditor';
import IntervalFormModal from '../components/IntervalFormModal';
import SectionTemplatePickerModal from '../components/SectionTemplatePickerModal';
import EditorStickyBar from '../components/EditorStickyBar';
import { TEMPLATE_CATEGORIES } from '../components/SaveSectionTemplateModal';
import { getRoutineStats, normalizeItems, calculateSubtreeDepth } from '../utils/routineCalculations';
import {
  cloneItemsFreshIds,
  findAffectedTemplateIds,
  unlinkSectionAtPath,
  unlinkTemplateIdInTree
} from '../utils/templateLinking';
import { cloneIntervalToolsFreshIds, normalizeIntervalTools } from '../utils/intervalTools';
import {
  cloneIntervalLinksFreshIds,
  cloneIntervalAttachmentsFreshIds,
  normalizeIntervalLinks,
  normalizeIntervalAttachments
} from '../utils/intervalMedia';
import Modal from '../components/Modal';
import { CheckIcon } from '../components/Icons';

const createId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'item_' + Math.random().toString(36).slice(2, 11);

function cloneSubtreeWithNewIds(item) {
  if (item.itemType === 'section') {
    const childItems = Array.isArray(item.items) ? item.items : [];
    return {
      ...item,
      id: createId(),
      name: item.name ? `${item.name} (copy)` : 'Section',
      items: childItems.map(cloneSubtreeWithNewIds)
    };
  }
  return {
    ...item,
    id: createId(),
    images: Array.isArray(item.images) ? item.images.map((img) => ({ ...img, id: createId() })) : [],
    links: cloneIntervalLinksFreshIds(item.links || []),
    attachments: cloneIntervalAttachmentsFreshIds(item.attachments || []),
    tools: cloneIntervalToolsFreshIds(item.tools || [])
  };
}

export default function CreateEditTemplate({ showToast }) {
  const { t } = useConfig();
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('general');
  const [repetitions, setRepetitions] = useState(1);
  const [restBetweenRepsSec, setRestBetweenRepsSec] = useState(0);
  const [restAfterSectionSec, setRestAfterSectionSec] = useState(0);
  const [items, setItems] = useState([]);
  const itemsRef = useRef([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [propagateModal, setPropagateModal] = useState(null); // null | { body, linkedRoutines }

  // Sub-templates picker state
  const [allTemplates, setAllTemplates] = useState([]);
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [pickerTargetPath, setPickerTargetPath] = useState(null);
  const [pickerTargetDepth, setPickerTargetDepth] = useState(0);
  const [unlinkModal, setUnlinkModal] = useState(null);

  const templatesById = useMemo(() => {
    const map = {};
    allTemplates.forEach((tpl) => {
      if (tpl?.id) map[tpl.id] = tpl;
    });
    return map;
  }, [allTemplates]);

  const disallowedSubTemplateIds = useMemo(() => {
    if (!isEdit || !id) return new Set();
    return findAffectedTemplateIds(allTemplates, id);
  }, [allTemplates, isEdit, id]);

  const availableSubTemplates = useMemo(
    () => allTemplates.filter((tpl) => tpl && !disallowedSubTemplateIds.has(tpl.id)),
    [allTemplates, disallowedSubTemplateIds]
  );

  // Modal state for Intervals
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInterval, setEditingInterval] = useState(null);
  const [editingIndex, setEditingIndex] = useState(-1);
  const [targetPath, setTargetPath] = useState(null);

  // Floating sticky bottom bar state
  const [showStickyBar, setShowStickyBar] = useState(false);
  const summaryBarRef = useRef(null);

  useEffect(() => {
    const el = summaryBarRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    getSectionTemplates()
      .then(setAllTemplates)
      .catch((err) => console.error('Failed to load templates:', err));

    if (!isEdit) return;
    setLoading(true);
    getSectionTemplate(id)
      .then((tpl) => {
        setName(tpl.name || '');
        setDescription(tpl.description || '');
        setCategory(tpl.category || 'general');
        setRepetitions(Math.max(1, parseInt(tpl.repetitions, 10) || 1));
        setRestBetweenRepsSec(Math.max(0, parseInt(tpl.restBetweenRepsSec, 10) || 0));
        setRestAfterSectionSec(Math.max(0, parseInt(tpl.restAfterSectionSec, 10) || 0));
        const loaded = normalizeItems(tpl.items || []);
        itemsRef.current = loaded;
        setItems(loaded);
      })
      .catch(() => {
        showToast('Failed to load section template.', 'error');
        navigate('/manage?tab=templates');
      })
      .finally(() => setLoading(false));
  }, [id, isEdit, navigate, showToast]);

  const stats = getRoutineStats([
    {
      id: id || 'tpl-preview',
      itemType: 'section',
      name: name || 'Template',
      repetitions,
      restBetweenRepsSec,
      restAfterSectionSec,
      items
    }
  ]);

  const mutateTree = (fn) => {
    const copy = JSON.parse(JSON.stringify(itemsRef.current || []));
    fn(copy);
    itemsRef.current = copy;
    setItems(copy);
    return copy;
  };

  const getContainerListAtPath = (tree, path) => {
    if (!path || path.length === 0) return tree;
    let current = tree;
    for (let i = 0; i < path.length; i++) {
      const idx = path[i];
      const section = current[idx];
      if (!section) return null;
      if (!Array.isArray(section.items)) {
        section.items = [];
      }
      current = section.items;
    }
    return current;
  };

  // ── Interval Actions ──────────────────────────────
  const openAddInterval = (path = null) => {
    setEditingInterval(null);
    setEditingIndex(-1);
    setTargetPath(path);
    setModalOpen(true);
  };

  const openEditInterval = (iv, intervalIdx, path = null) => {
    setEditingInterval({ ...iv });
    setEditingIndex(intervalIdx);
    setTargetPath(path);
    setModalOpen(true);
  };

  const handleSaveInterval = async (iv) => {
    const cleanInterval = {
      ...iv,
      id: iv.id || createId(),
      duration: Number(iv.duration) || 30,
      unit: iv.unit || 'seconds',
      type: iv.type || 'work',
      description: iv.description || '',
      images: Array.isArray(iv.images) ? iv.images : [],
      links: normalizeIntervalLinks(iv.links),
      attachments: normalizeIntervalAttachments(iv.attachments),
      tools: normalizeIntervalTools(iv.tools)
    };

    const nextItems = mutateTree((tree) => {
      if (targetPath == null || targetPath.length === 0) {
        const standaloneItem = { ...cleanInterval, itemType: 'interval' };
        if (editingIndex >= 0) {
          tree[editingIndex] = standaloneItem;
        } else {
          tree.push(standaloneItem);
        }
      } else {
        const container = getContainerListAtPath(tree, targetPath);
        if (container) {
          const itemToSave = { ...cleanInterval, itemType: 'interval' };
          if (editingIndex >= 0) {
            container[editingIndex] = itemToSave;
          } else {
            container.push(itemToSave);
          }
        }
      }
    });

    setModalOpen(false);
    await persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: true, silent: false });
  };

  const handleDeleteIntervals = (indices, path = null) => {
    const prevSnapshot = JSON.parse(JSON.stringify(itemsRef.current || []));
    const nextItems = mutateTree((tree) => {
      if (path == null || path.length === 0) {
        const filtered = tree.filter((_, i) => !indices.includes(i));
        tree.length = 0;
        tree.push(...filtered);
      } else {
        const container = getContainerListAtPath(tree, path);
        if (container) {
          const filtered = container.filter((_, i) => !indices.includes(i));
          container.length = 0;
          container.push(...filtered);
        }
      }
    });
    if (showToast) {
      showToast(t('CreateEdit.IntervalDeletedUndo') || 'Interval deleted.', 'info', {
        actionLabel: t('Common.Undo') || 'Undo',
        onAction: () => {
          itemsRef.current = prevSnapshot;
          setItems(prevSnapshot);
          if (isEdit) {
            persistTemplateNow(prevSnapshot, { stayOnPage: true, allowPropagateModal: false, silent: true });
          }
        }
      });
    }
    if (isEdit) {
      persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  const handleDuplicateInterval = (intervalIdx, path = null) => {
    const nextItems = mutateTree((tree) => {
      const container = getContainerListAtPath(tree, path);
      if (container && container[intervalIdx]) {
        const src = container[intervalIdx];
        const clone = {
          ...src,
          id: createId(),
          images: Array.isArray(src.images) ? src.images.map((img) => ({ ...img, id: createId() })) : [],
          links: cloneIntervalLinksFreshIds(src.links || []),
          attachments: cloneIntervalAttachmentsFreshIds(src.attachments || []),
          tools: cloneIntervalToolsFreshIds(src.tools || [])
        };
        container.splice(intervalIdx + 1, 0, clone);
      }
    });
    if (isEdit) {
      persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  // ── Section Actions ───────────────────────────────
  const handleAddBlankSection = () => {
    const sectionNumber = stats.sectionCount + 1;
    const newSection = {
      id: createId(),
      itemType: 'section',
      name: `${t('Playback.Section') || 'Section'} ${sectionNumber}`,
      description: '',
      items: []
    };
    const nextItems = [...(itemsRef.current || []), newSection];
    itemsRef.current = nextItems;
    setItems(nextItems);
  };

  const handleAddSubsection = (parentPath, nextDepth) => {
    if (nextDepth > 3) {
      showToast('Maximum 3 levels of nesting reached.', 'error');
      return;
    }
    const newSubsection = {
      id: createId(),
      itemType: 'section',
      name: `Sub-section L${nextDepth}`,
      description: '',
      items: []
    };

    mutateTree((tree) => {
      const container = getContainerListAtPath(tree, parentPath);
      if (container) {
        container.push(newSubsection);
      }
    });
  };

  const handleUpdateSectionName = (path, newName) => {
    const nextItems = mutateTree((tree) => {
      if (!path || path.length === 0) return;
      let current = tree;
      for (let i = 0; i < path.length - 1; i++) {
        current = current[path[i]]?.items;
        if (!current) return;
      }
      const targetSec = current[path[path.length - 1]];
      if (targetSec && targetSec.itemType === 'section') {
        targetSec.name = newName;
      }
    });
    if (isEdit) {
      persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  const handleDuplicateSection = (path) => {
    const nextItems = mutateTree((tree) => {
      if (!path || path.length === 0) return;
      let current = tree;
      for (let i = 0; i < path.length - 1; i++) {
        current = current[path[i]]?.items;
        if (!current) return;
      }
      const targetIdx = path[path.length - 1];
      const targetSec = current[targetIdx];
      if (targetSec && targetSec.itemType === 'section') {
        const clone = cloneSubtreeWithNewIds(targetSec);
        current.splice(targetIdx + 1, 0, clone);
      }
    });
    showToast('Section duplicated!', 'success');
    if (isEdit) {
      persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  const handleDeleteSection = (path, sectionObj) => {
    const prevSnapshot = JSON.parse(JSON.stringify(itemsRef.current || []));
    const secName = sectionObj?.name || t('Playback.Section') || 'Section';
    const nextItems = mutateTree((tree) => {
      if (!path || path.length === 0) return;
      let current = tree;
      for (let i = 0; i < path.length - 1; i++) {
        current = current[path[i]]?.items;
        if (!current) return;
      }
      const targetIdx = path[path.length - 1];
      current.splice(targetIdx, 1);
    });
    if (showToast) {
      showToast(
        t('CreateEdit.SectionDeletedUndo', { name: secName }) || `Section "${secName}" deleted.`,
        'info',
        {
          actionLabel: t('Common.Undo') || 'Undo',
          onAction: () => {
            itemsRef.current = prevSnapshot;
            setItems(prevSnapshot);
            if (isEdit) {
              persistTemplateNow(prevSnapshot, { stayOnPage: true, allowPropagateModal: false, silent: true });
            }
          }
        }
      );
    }
    if (isEdit) {
      persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  const handleUpdateSectionProps = (path, patch) => {
    mutateTree((tree) => {
      if (!path || path.length === 0) return;
      let current = tree;
      for (let i = 0; i < path.length - 1; i++) {
        current = current[path[i]]?.items;
        if (!current) return;
      }
      const targetSec = current[path[path.length - 1]];
      if (targetSec && targetSec.itemType === 'section') {
        Object.assign(targetSec, patch);
      }
    });
  };

  const handleReorder = (newItems) => {
    itemsRef.current = newItems;
    setItems(newItems);
    if (isEdit) {
      persistTemplateNow(newItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  const handleReorderAtPath = (path, newChildren) => {
    const nextItems = mutateTree((tree) => {
      if (!path || path.length === 0) return;
      let current = tree;
      for (let i = 0; i < path.length - 1; i++) {
        current = current[path[i]]?.items;
        if (!current) return;
      }
      const targetSec = current[path[path.length - 1]];
      if (targetSec && targetSec.itemType === 'section') {
        targetSec.items = newChildren;
      }
    });
    if (isEdit) {
      persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  // ── Template Insertion ────────────────────────────
  const handleOpenPickerModal = (path = null, depth = 0) => {
    setPickerTargetPath(path);
    setPickerTargetDepth(depth);
    setPickerModalOpen(true);
  };

  const handleInsertTemplate = (template) => {
    if (isEdit && disallowedSubTemplateIds.has(template.id)) {
      showToast('Cannot insert this template: it would create a circular reference.', 'error');
      return;
    }

    const tplDepth = calculateSubtreeDepth(template.items || []);
    if (pickerTargetDepth + tplDepth > 3) {
      showToast(`Cannot insert template: total depth (${pickerTargetDepth + tplDepth}) exceeds maximum 3 levels.`, 'error');
      return;
    }

    const clonedSection = {
      id: createId(),
      itemType: 'section',
      name: template.name || 'Section',
      description: template.description || '',
      repetitions: Math.max(1, parseInt(template.repetitions, 10) || 1),
      restBetweenRepsSec: Math.max(0, parseInt(template.restBetweenRepsSec, 10) || 0),
      restAfterSectionSec: Math.max(0, parseInt(template.restAfterSectionSec, 10) || 0),
      sourceTemplateId: template.id,
      sourceTemplateVersion: Number(template.version) || 1,
      items: cloneItemsFreshIds(template.items || [])
    };

    const nextItems = mutateTree((tree) => {
      if (pickerTargetPath == null || pickerTargetPath.length === 0) {
        tree.push(clonedSection);
      } else {
        const container = getContainerListAtPath(tree, pickerTargetPath);
        if (container) {
          container.push(clonedSection);
        }
      }
    });

    showToast('Section template inserted!', 'success');
    if (isEdit) {
      persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  const handleRequestUnlinkSection = (path, section) => {
    const tpl = templatesById[section.sourceTemplateId];
    setUnlinkModal({
      path,
      sectionName: section.name || 'Section',
      templateName: tpl?.name || section.name || ''
    });
  };

  const handleConfirmUnlinkSection = async () => {
    if (!unlinkModal) return;
    const nextItems = unlinkSectionAtPath(itemsRef.current || [], unlinkModal.path);
    itemsRef.current = nextItems;
    setItems(nextItems);
    setUnlinkModal(null);
    showToast(t('TemplateLink.UnlinkedSuccess') || 'Section unlinked from template.', 'info');
    if (isEdit) {
      await persistTemplateNow(nextItems, { stayOnPage: true, allowPropagateModal: false, silent: true });
    }
  };

  const executeSaveTemplate = async (body, { stayOnPage = false, silent = false } = {}) => {
    setSaving(true);
    try {
      let savedTpl = null;
      if (isEdit) {
        savedTpl = await updateSectionTemplate(id, { ...body, propagateToRoutines: true });
        if (!silent) showToast(t('Toast.SuccessTemplateUpdated') || 'Section template updated!', 'success');
      } else {
        savedTpl = await createSectionTemplate(body);
        if (!silent) showToast(t('Toast.SuccessTemplateSaved') || 'Section template created!', 'success');
      }
      if (!stayOnPage) {
        navigate('/manage?tab=templates');
      } else {
        const refreshed = await getSectionTemplates().catch(() => null);
        if (refreshed) setAllTemplates(refreshed);
        if (!isEdit && savedTpl?.id) {
          navigate(`/templates/edit/${savedTpl.id}`, { replace: true });
        }
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const persistTemplateNow = async (
    targetItems,
    { stayOnPage = true, allowPropagateModal = true, silent = false } = {}
  ) => {
    if (!name.trim()) {
      if (!stayOnPage) setNameError(t('Toast.ErrorNameRequired') || 'Name is required.');
      return;
    }
    const targetStats = getRoutineStats([
      {
        id: id || 'tpl-preview',
        itemType: 'section',
        name: name || 'Template',
        repetitions,
        restBetweenRepsSec,
        restAfterSectionSec,
        items: targetItems
      }
    ]);
    if (targetStats.intervalCount === 0) {
      if (!stayOnPage) showToast(t('Toast.ErrorNoIntervals') || 'Add at least one interval.', 'error');
      return;
    }

    const body = {
      name: name.trim(),
      description: description.trim(),
      category,
      repetitions: Math.max(1, parseInt(repetitions, 10) || 1),
      restBetweenRepsSec: Math.max(0, parseInt(restBetweenRepsSec, 10) || 0),
      restAfterSectionSec: Math.max(0, parseInt(restAfterSectionSec, 10) || 0),
      items: targetItems
    };

    if (isEdit) {
      const linkedRoutines = await getRoutinesLinkedToTemplate(id).catch(() => []);
      if (linkedRoutines.length > 0) {
        if (!allowPropagateModal) {
          // Never propagate silently to linked routines without confirmation
          return;
        }
        setPropagateModal({ body, linkedRoutines, stayOnPage });
        return;
      }
    }

    await executeSaveTemplate(body, { stayOnPage, silent });
  };

  // Save
  const handleSave = async () => {
    await persistTemplateNow(itemsRef.current || items, {
      stayOnPage: false,
      allowPropagateModal: true,
      silent: false
    });
  };

  if (loading) {
    return (
      <div className="page-container">
        <p style={{ color: 'var(--text-2)', textAlign: 'center', padding: 60 }}>
          {t('CreateEdit.Loading') || 'Loading...'}
        </p>
      </div>
    );
  }

  return (
    <div className="page-container editor-page-with-sticky">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {isEdit
              ? (t('TemplateEditor.EditTitle') || 'Edit Section Template')
              : (t('TemplateEditor.CreateTitle') || 'Create Section Template')}
          </h1>
          <p className="page-subtitle">
            {t('TemplateEditor.Subtitle') || 'Design reusable section blocks with intervals and nested sub-sections'}
          </p>
        </div>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="template-name">
          {t('TemplateModal.TemplateName') || 'Template Name'}
        </label>
        <input
          id="template-name"
          className={`form-input${nameError ? ' error' : ''}`}
          type="text"
          value={name}
          maxLength={80}
          placeholder={t('TemplateModal.TemplateNamePlaceholder') || 'e.g., Warmup 5-Min, Core Tabata'}
          onChange={(e) => {
            setName(e.target.value);
            if (nameError) setNameError('');
          }}
        />
        {nameError && <span className="form-error">{nameError}</span>}
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="template-category-editor">
          {t('TemplateModal.Category') || 'Category'}
        </label>
        <select
          id="template-category-editor"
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
        <label className="form-label" htmlFor="template-description">
          {t('TemplateModal.Description') || 'Description (Optional)'}
        </label>
        <textarea
          id="template-description"
          className="form-input form-textarea"
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, 500))}
          placeholder={t('TemplateModal.DescriptionPlaceholder') || 'Notes about this section template...'}
          rows={3}
        />
      </div>

      <div className="form-row-3">
        <div className="form-group">
          <label className="form-label" htmlFor="tpl-reps">{t('Section.Repetitions') || 'Rounds'}</label>
          <input
            id="tpl-reps"
            type="number"
            min={1}
            max={99}
            className="form-input"
            value={repetitions}
            onChange={(e) => setRepetitions(Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1)))}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="tpl-rest-bet">{t('Section.RestBetweenReps') || 'Rest between rounds (s)'}</label>
          <input
            id="tpl-rest-bet"
            type="number"
            min={0}
            max={3600}
            className="form-input"
            value={restBetweenRepsSec}
            onChange={(e) => setRestBetweenRepsSec(Math.max(0, parseInt(e.target.value, 10) || 0))}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="tpl-rest-after">{t('Section.RestAfterBlock') || 'Rest after block (s)'}</label>
          <input
            id="tpl-rest-after"
            type="number"
            min={0}
            max={3600}
            className="form-input"
            value={restAfterSectionSec}
            onChange={(e) => setRestAfterSectionSec(Math.max(0, parseInt(e.target.value, 10) || 0))}
          />
        </div>
      </div>

      {/* Structure & Intervals Section */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
            {t('CreateEdit.Intervals') || 'Intervals & Sub-sections'}
          </h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleAddBlankSection}>
              📁 + {t('CreateEdit.AddBlankSection') || 'Blank Section'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => handleOpenPickerModal(null, 0)}
              title={t('CreateEdit.FromTemplate') || 'From Template...'}
            >
              📑 {t('CreateEdit.FromTemplate') || 'From Template...'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openAddInterval(null)}>
              + {t('CreateEdit.AddInterval') || 'Add Interval'}
            </button>
          </div>
        </div>

        {/* Live Duration Summary Bar */}
        <div ref={summaryBarRef} className="routine-live-summary">
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.TotalDuration') || 'Total Duration'}:</span>
            <span className="summary-value duration-val">⏱ {stats.formattedDuration}</span>
          </div>
          <div className="routine-live-summary-divider" />
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.SummarySections') || 'Sections'}:</span>
            <span className="summary-value">{stats.sectionCount}</span>
          </div>
          <div className="routine-live-summary-divider" />
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.SummaryIntervals') || 'Total Intervals'}:</span>
            <span className="summary-value">{stats.intervalCount}</span>
          </div>
        </div>

        {/* List Editor */}
        <IntervalListEditor
          items={items}
          templatesById={templatesById}
          onRequestUnlinkSection={handleRequestUnlinkSection}
          onReorder={handleReorder}
          onReorderAtPath={handleReorderAtPath}
          onEditInterval={openEditInterval}
          onDeleteInterval={handleDeleteIntervals}
          onDuplicateInterval={handleDuplicateInterval}
          onUpdateSectionName={handleUpdateSectionName}
          onUpdateSectionProps={handleUpdateSectionProps}
          onDuplicateSection={handleDuplicateSection}
          onDeleteSection={handleDeleteSection}
          onSaveSectionAsTemplate={() => { }}
          onAddIntervalToSection={(path) => openAddInterval(path)}
          onAddSubsection={handleAddSubsection}
          onOpenTemplatePicker={handleOpenPickerModal}
        />
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', paddingTop: 8 }}>
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/manage?tab=templates')}>
          {t('CreateEdit.Cancel') || 'Cancel'}
        </button>
        <button type="button" className="btn btn-primary btn-lg" disabled={saving} onClick={handleSave}>
          {saving
            ? (t('CreateEdit.Saving') || 'Saving...')
            : isEdit
              ? (t('CreateEdit.SaveChanges') || 'Save Changes')
              : `✦ ${t('TemplateEditor.SaveTemplate') || 'Save Template'}`}
        </button>
      </div>

      {/* Interval Modal */}
      {modalOpen && (
        <IntervalFormModal
          interval={editingInterval}
          onSave={handleSaveInterval}
          onClose={() => setModalOpen(false)}
        />
      )}

      {/* Template Picker Modal */}
      {pickerModalOpen && (
        <SectionTemplatePickerModal
          templates={availableSubTemplates}
          targetDepth={pickerTargetDepth}
          onSelectTemplate={handleInsertTemplate}
          onDeleteTemplate={async (tplId) => {
            try {
              await deleteSectionTemplate(tplId);
              const nextUnlinked = unlinkTemplateIdInTree(itemsRef.current || [], tplId).items;
              itemsRef.current = nextUnlinked;
              setItems(nextUnlinked);
              showToast(t('Toast.SuccessTemplateDeleted') || 'Template deleted.', 'success');
              const updated = await getSectionTemplates();
              setAllTemplates(updated);
            } catch (err) {
              showToast(err.message, 'error');
            }
          }}
          onClose={() => setPickerModalOpen(false)}
        />
      )}

      {/* Unlink Sub-template Confirmation Modal */}
      {unlinkModal && (
        <Modal
          title={t('TemplateLink.UnlinkTitle') || 'Unlink Section from Template?'}
          size="sm"
          onClose={() => setUnlinkModal(null)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setUnlinkModal(null)}>
                {t('CreateEdit.Cancel')}
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmUnlinkSection}>
                {t('TemplateLink.UnlinkConfirm') || 'Unlink Permanently'}
              </button>
            </>
          }
        >
          <div className="modal-body">
            <p className="confirm-text">
              {t('TemplateLink.UnlinkBody', { section: unlinkModal.sectionName, template: unlinkModal.templateName }) ||
                `Section "${unlinkModal.sectionName}" will be permanently detached from template "${unlinkModal.templateName}". Future template edits will not update this block.`}
            </p>
          </div>
        </Modal>
      )}

      {/* Floating Sticky Action Bar for Easy Scrolling */}
      <EditorStickyBar
        visible={showStickyBar}
        stats={stats}
        onAddInterval={() => openAddInterval(null)}
        onAddBlankSection={handleAddBlankSection}
        onOpenTemplatePicker={() => handleOpenPickerModal(null, 0)}
      />

      {/* Propagate Template Changes Confirmation Modal */}
      {propagateModal && (
        <Modal
          title={t('TemplateLink.PropagateTitle') || 'Propagate Template Changes?'}
          size="md"
          onClose={() => setPropagateModal(null)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPropagateModal(null)}>
                {t('CreateEdit.Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={async () => {
                  const payload = propagateModal;
                  setPropagateModal(null);
                  await executeSaveTemplate(payload.body, {
                    stayOnPage: Boolean(payload.stayOnPage),
                    silent: false
                  });
                }}
              >
                <CheckIcon size={16} />
                <span>{t('TemplateLink.PropagateConfirm') || 'Propagate & Save'}</span>
              </button>
            </>
          }
        >
          <div className="modal-body">
            <p className="confirm-text" style={{ marginBottom: 12 }}>
              {t('TemplateLink.PropagateBody', { count: propagateModal.linkedRoutines.length }) ||
                `This template is linked to ${propagateModal.linkedRoutines.length} routine(s). Saving will update the linked block inside all of them:`}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
              {propagateModal.linkedRoutines.map((r) => (
                <div key={r.id} className="routine-row" style={{ padding: '6px 12px', fontSize: '.88rem' }}>
                  <span>{r.name}</span>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
