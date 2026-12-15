import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  getRoutine,
  getRoutines,
  createRoutine,
  updateRoutine,
  checkName,
  getSectionTemplates,
  saveSectionAsTemplate,
  updateSectionTemplate,
  propagateTemplateToRoutines,
  deleteSectionTemplate
} from '../api';
import { useConfig } from '../contexts/ConfigContext';
import IntervalListEditor from '../components/IntervalListEditor';
import IntervalFormModal from '../components/IntervalFormModal';
import SaveSectionTemplateModal from '../components/SaveSectionTemplateModal';
import SectionTemplatePickerModal from '../components/SectionTemplatePickerModal';
import ScheduleSection from '../components/ScheduleSection';
import EditorStickyBar from '../components/EditorStickyBar';
import { getRoutineStats, normalizeItems, calculateSubtreeDepth, validateRoutineStructure } from '../utils/routineCalculations';
import {
  collectLinkedSections,
  areSectionStructuresEqual,
  findRoutinesUsingTemplate,
  unlinkSectionAtPath,
  unlinkTemplateIdInTree,
  applyTemplateToRoutineTree,
  buildTemplatePayloadFromSection
} from '../utils/templateLinking';
import { cloneIntervalToolsFreshIds, normalizeIntervalTools } from '../utils/intervalTools';
import { exportRoutineToCSV, parseRoutineFromCSV } from '../utils/csvRoutineHelper';
import { compressImageFile } from '../utils/imageCompressor';

const createId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'item_' + Math.random().toString(36).slice(2, 11);

// Helper to deep clone a subtree with fresh UUIDs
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
    tools: cloneIntervalToolsFreshIds(item.tools || [])
  };
}

export default function CreateEditRoutine({ showToast }) {
  const { config, t } = useConfig();
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const defaultActivity = config.activities.length > 0 ? config.activities[0].id : '';

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [description, setDescription] = useState('');
  const [activity, setActivity] = useState(defaultActivity);
  const [difficulty, setDifficulty] = useState('intermediate');
  const [tagsText, setTagsText] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [visibility, setVisibility] = useState('private');
  const [coverImage, setCoverImage] = useState(null);
  const [timestamps, setTimestamps] = useState({ createdAt: null, updatedAt: null });
  const [items, setItems] = useState([]);
  const itemsRef = useRef([]);
  const propSaveTimerRef = useRef(null);
  const [schedule, setSchedule] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const coverInputRef = useRef(null);

  // Templates state
  const [templates, setTemplates] = useState([]);
  const [allRoutines, setAllRoutines] = useState([]);
  const [saveTemplateModalOpen, setSaveTemplateModalOpen] = useState(false);
  const [sectionToSave, setSectionToSave] = useState(null);
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [pickerTargetPath, setPickerTargetPath] = useState(null); // null = root, or array of indices
  const [pickerTargetDepth, setPickerTargetDepth] = useState(0); // 0 = root, 1 = inside L1, 2 = inside L2
  const [unlinkModal, setUnlinkModal] = useState(null);
  const [linkDecisionModal, setLinkDecisionModal] = useState(null);

  const templatesById = useMemo(() => {
    const map = {};
    templates.forEach((tpl) => {
      if (tpl?.id) map[tpl.id] = tpl;
    });
    return map;
  }, [templates]);

  const linkedCountsByTemplateId = useMemo(() => {
    const counts = {};
    templates.forEach((tpl) => {
      if (tpl?.id) {
        counts[tpl.id] = findRoutinesUsingTemplate(allRoutines, tpl.id).length;
      }
    });
    return counts;
  }, [templates, allRoutines]);

  // Modal state for Intervals
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInterval, setEditingInterval] = useState(null);
  const [editingIndex, setEditingIndex] = useState(-1);
  const [targetPath, setTargetPath] = useState(null); // null = root standalone, array of indices = section path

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

  // Load routine for edit & load templates
  useEffect(() => {
    getSectionTemplates()
      .then(setTemplates)
      .catch((err) => console.error('Failed to load templates:', err));

    getRoutines()
      .then(setAllRoutines)
      .catch((err) => console.error('Failed to load routines:', err));

    if (!isEdit) return;
    setLoading(true);
    getRoutine(id)
      .then((r) => {
        setName(r.name);
        setDescription(r.description || '');
        setActivity(r.activity || defaultActivity);
        setDifficulty(r.difficulty || 'intermediate');
        setTagsText(Array.isArray(r.tags) ? r.tags.join(', ') : '');
        setIsFavorite(Boolean(r.isFavorite));
        setVisibility(r.visibility === 'shared' ? 'shared' : 'private');
        setCoverImage(r.coverImage || null);
        setTimestamps({ createdAt: r.createdAt || null, updatedAt: r.updatedAt || null });
        const loadedItems = normalizeItems(r);
        itemsRef.current = loadedItems;
        setItems(loadedItems);
        setSchedule(r.schedule);
      })
      .catch(() => {
        showToast('Failed to load routine.', 'error');
        navigate('/manage');
      })
      .finally(() => setLoading(false));
  }, [id, isEdit, navigate, showToast]);

  // Name uniqueness check (debounced)
  const [nameTimer, setNameTimer] = useState(null);
  const validateName = useCallback(
    (val) => {
      clearTimeout(nameTimer);
      if (!val.trim()) {
        setNameError(t('Toast.ErrorNameRequired'));
        return;
      }
      setNameTimer(
        setTimeout(async () => {
          try {
            const res = await checkName(val.trim(), id || undefined);
            setNameError(res.available ? '' : t('Toast.ErrorNameTaken'));
          } catch {
            setNameError('');
          }
        }, 400)
      );
    },
    [id, nameTimer, t]
  );

  // ── Calculation Stats ─────────────────────────────
  const stats = getRoutineStats(items);

  // ── Recursive Tree State Mutators ─────────────────
  // Helper to mutate items synchronously and keep itemsRef up to date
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
      tools: normalizeIntervalTools(iv.tools)
    };

    const nextItems = mutateTree((tree) => {
      if (targetPath == null || targetPath.length === 0) {
        // Standalone interval at root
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
    await persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: true, silent: false });
  };

  const handleDeleteIntervals = (indices, path = null) => {
    const nextItems = mutateTree((tree) => {
      if (path == null || path.length === 0) {
        // Standalone at root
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
    if (isEdit) {
      persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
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
          tools: cloneIntervalToolsFreshIds(src.tools || [])
        };
        container.splice(intervalIdx + 1, 0, clone);
      }
    });
    if (isEdit) {
      persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
    }
  };

  // ── Section Actions ───────────────────────────────
  const handleAddBlankSection = () => {
    const sectionNumber = stats.sectionCount + 1;
    const newSection = {
      id: createId(),
      itemType: 'section',
      name: `${t('Playback.Section')} ${sectionNumber}`,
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
      persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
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
      persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
    }
  };

  const handleDeleteSection = (path) => {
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
    if (isEdit) {
      persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
    }
  };

  const handleUpdateSectionProps = (path, patch) => {
    const nextItems = mutateTree((tree) => {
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
    if (isEdit) {
      clearTimeout(propSaveTimerRef.current);
      propSaveTimerRef.current = setTimeout(() => {
        persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
      }, 450);
    }
  };

  const handleReorder = (newItems) => {
    itemsRef.current = newItems;
    setItems(newItems);
    if (isEdit) {
      persistRoutineNow(newItems, { stayOnPage: true, allowLinkModal: false, silent: true });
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
      persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
    }
  };

  // ── Section Templates Handling ────────────────────
  const handleOpenSaveTemplate = (section) => {
    setSectionToSave(section);
    setSaveTemplateModalOpen(true);
  };

  const handleConfirmSaveTemplate = async (templateData) => {
    await saveSectionAsTemplate(templateData);
    showToast(t('Toast.SuccessTemplateSaved') || 'Section template saved!', 'success');
    const updated = await getSectionTemplates();
    setTemplates(updated);
  };

  const handleOpenPickerModal = (path = null, depth = 0) => {
    setPickerTargetPath(path);
    setPickerTargetDepth(depth);
    setPickerModalOpen(true);
  };

  const handleInsertTemplate = (template) => {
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
      items: (template.items || []).map(cloneSubtreeWithNewIds)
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
      persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
    }
  };

  const handleDeleteTemplate = async (tplId) => {
    try {
      await deleteSectionTemplate(tplId);
      const nextUnlinked = unlinkTemplateIdInTree(itemsRef.current || [], tplId).items;
      itemsRef.current = nextUnlinked;
      setItems(nextUnlinked);
      showToast(t('Toast.SuccessTemplateDeleted') || 'Template deleted.', 'success');
      const [updatedTpls, updatedRoutines] = await Promise.all([getSectionTemplates(), getRoutines()]);
      setTemplates(updatedTpls);
      setAllRoutines(updatedRoutines);
    } catch (err) {
      showToast(err.message, 'error');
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
      await persistRoutineNow(nextItems, { stayOnPage: true, allowLinkModal: false, silent: true });
    }
  };

  // ── Import / Export (JSON & CSV) ──────────────────
  const fileInputRef = useRef(null);

  const handleExportJSON = () => {
    const data = {
      name: name.trim() || t('CreateEdit.UntitledRoutine'),
      description: description.trim() || undefined,
      activity: activity || undefined,
      items: items,
      schedule: schedule || undefined
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Routine exported as JSON!', 'success');
  };

  const handleExportCSV = () => {
    const routineObj = {
      name: name.trim() || t('CreateEdit.UntitledRoutine'),
      description: description.trim() || '',
      activity: activity || '',
      items: items
    };
    const csvContent = exportRoutineToCSV(routineObj);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${routineObj.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Routine exported as CSV!', 'success');
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target.result;
        let parsed = null;

        if (file.name.endsWith('.csv') || file.type.includes('csv')) {
          parsed = parseRoutineFromCSV(text);
        } else {
          parsed = JSON.parse(text);
        }

        if (!parsed.name) {
          showToast('Invalid file: routine name is required.', 'error');
          return;
        }

        const normalized = normalizeItems(parsed.items || parsed.intervals || []);
        setName(parsed.name);
        setNameError('');
        setDescription(parsed.description || '');
        setActivity(parsed.activity || defaultActivity);
        setDifficulty(parsed.difficulty || 'intermediate');
        setTagsText(Array.isArray(parsed.tags) ? parsed.tags.join(', ') : '');
        setIsFavorite(Boolean(parsed.isFavorite));
        setVisibility(parsed.visibility === 'shared' ? 'shared' : 'private');
        setCoverImage(parsed.coverImage || null);
        itemsRef.current = normalized;
        setItems(normalized);
        setSchedule(parsed.schedule || null);
        showToast('Routine imported successfully! Review and save.', 'success');
      } catch (err) {
        showToast(`Failed to parse file: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, { maxSizeBytes: 512 * 1024, maxDimension: 1200 });
      setCoverImage(compressed.dataUrl);
    } catch (err) {
      showToast(err.message || 'Failed to process cover image.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const executeSaveRoutine = async (baseBody, decisions = [], { stayOnPage = false, silent = false } = {}) => {
    setSaving(true);
    try {
      let workingItems = baseBody.items;

      // 1. Apply any explicit "unlink" decisions first so detached blocks stay untouched
      for (const dec of decisions) {
        if (dec.choice === 'unlink') {
          workingItems = unlinkSectionAtPath(workingItems, dec.path);
        }
      }

      // 2. Propagate any modified templates and update remaining linked blocks
      for (const dec of decisions) {
        if (dec.choice === 'propagate') {
          const payload = buildTemplatePayloadFromSection(dec.section, dec.template);
          const updatedTpl = await updateSectionTemplate(dec.template.id, {
            ...payload,
            propagateToRoutines: false
          });
          await propagateTemplateToRoutines(updatedTpl, {
            excludeRoutineId: isEdit ? id : null,
            skipSync: true
          });
          workingItems = applyTemplateToRoutineTree(workingItems, updatedTpl).items;
        }
      }

      const finalBody = {
        ...baseBody,
        items: workingItems
      };

      let savedRoutine = null;
      if (isEdit) {
        savedRoutine = await updateRoutine(id, finalBody);
        if (!silent) showToast(t('Toast.SuccessRoutineUpdated'), 'success');
      } else {
        savedRoutine = await createRoutine(finalBody);
        if (!silent) showToast(t('Toast.SuccessRoutineCreated'), 'success');
      }

      itemsRef.current = workingItems;
      setItems(workingItems);

      if (decisions.length > 0) {
        const [updatedTpls, updatedRoutines] = await Promise.all([getSectionTemplates(), getRoutines()]);
        setTemplates(updatedTpls);
        setAllRoutines(updatedRoutines);
      }

      if (!stayOnPage) {
        navigate('/manage');
      } else if (!isEdit && savedRoutine?.id) {
        navigate(`/edit/${savedRoutine.id}`, { replace: true });
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const persistRoutineNow = async (
    targetItems,
    { stayOnPage = true, allowLinkModal = true, silent = false } = {}
  ) => {
    if (!name.trim()) {
      if (!stayOnPage) setNameError(t('Toast.ErrorNameRequired'));
      return;
    }
    if (nameError) return;
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const validationErrors = validateRoutineStructure({ name, items: targetItems });
    if (validationErrors.length > 0) {
      if (!stayOnPage) showToast(validationErrors[0], 'error');
      return;
    }

    const baseBody = {
      name: name.trim(),
      description: description.trim(),
      activity,
      difficulty,
      tags,
      isFavorite,
      visibility,
      coverImage,
      items: targetItems,
      schedule
    };

    // Detect any linked sections whose structure changed compared to their source template
    const linkedSections = collectLinkedSections(targetItems);
    const modifiedLinked = [];
    for (const ls of linkedSections) {
      const tpl = templatesById[ls.templateId];
      if (!tpl) continue;
      if (!areSectionStructuresEqual(ls.section, tpl)) {
        modifiedLinked.push({ ls, tpl });
      }
    }

    if (modifiedLinked.length > 0) {
      if (!allowLinkModal) {
        // Defer silent auto-save when a linked section differs so we never bypass explicit confirmation
        return;
      }
      try {
        const latestRoutines = await getRoutines();
        setAllRoutines(latestRoutines);
        const changes = modifiedLinked.map(({ ls, tpl }) => ({
          path: ls.path,
          pathKey: ls.path.join('.'),
          section: ls.section,
          template: tpl,
          otherRoutines: findRoutinesUsingTemplate(latestRoutines, tpl.id, isEdit ? id : null),
          choice: 'propagate'
        }));
        setLinkDecisionModal({ baseBody, changes, stayOnPage });
        return;
      } catch (err) {
        showToast(err.message, 'error');
        return;
      }
    }

    await executeSaveRoutine(baseBody, [], { stayOnPage, silent });
  };

  // Save
  const handleSave = async () => {
    await persistRoutineNow(itemsRef.current || items, {
      stayOnPage: false,
      allowLinkModal: true,
      silent: false
    });
  };

  if (loading) {
    return (
      <div className="page-container">
        <p style={{ color: 'var(--text-2)', textAlign: 'center', padding: 60 }}>
          {t('CreateEdit.Loading')}
        </p>
      </div>
    );
  }

  return (
    <div className="page-container editor-page-with-sticky">
      <div className="page-header">
        <div>
          <h1 className="page-title">{isEdit ? t('CreateEdit.EditTitle') : t('CreateEdit.CreateTitle')}</h1>
          <p className="page-subtitle">{t('CreateEdit.Subtitle')}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => fileInputRef.current?.click()}
            title="Import routine from JSON or CSV file"
          >
            📥 {t('CreateEdit.Import')}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleExportJSON}
            title="Export routine as JSON"
          >
            📤 JSON
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleExportCSV}
            title="Export routine as CSV"
          >
            📊 CSV
          </button>
        </div>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="routine-name">
          {t('CreateEdit.RoutineName')}
        </label>
        <input
          id="routine-name"
          className={`form-input${nameError ? ' error' : ''}`}
          type="text"
          value={name}
          maxLength={80}
          placeholder={t('CreateEdit.RoutineNamePlaceholder')}
          onChange={(e) => {
            setName(e.target.value);
            validateName(e.target.value);
          }}
        />
        {nameError && <span className="form-error">{nameError}</span>}
      </div>

      <div className="form-row-3">
        <div className="form-group">
          <label className="form-label" htmlFor="routine-activity">
            {t('CreateEdit.Activity')}
          </label>
          <select
            id="routine-activity"
            className="form-select"
            value={activity}
            onChange={(e) => setActivity(e.target.value)}
          >
            <option value="">{t('CreateEdit.ActivityPlaceholder')}</option>
            {config.activities.map((act) => (
              <option key={act.id} value={act.id}>
                {act.name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="routine-difficulty">
            {t('CreateEdit.Difficulty') || 'Difficulty'}
          </label>
          <select
            id="routine-difficulty"
            className="form-select"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
          >
            <option value="beginner">{t('Difficulty.Beginner') || 'Beginner'}</option>
            <option value="intermediate">{t('Difficulty.Intermediate') || 'Intermediate'}</option>
            <option value="advanced">{t('Difficulty.Advanced') || 'Advanced'}</option>
          </select>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="routine-visibility">
            {t('CreateEdit.Visibility') || 'Visibility'}
          </label>
          <select
            id="routine-visibility"
            className="form-select"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
          >
            <option value="private">{t('Visibility.Private') || 'Private'}</option>
            <option value="shared">{t('Visibility.Shared') || 'Shared'}</option>
          </select>
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label className="form-label" htmlFor="routine-tags">
            {t('CreateEdit.Tags') || 'Tags (comma separated)'}
          </label>
          <input
            id="routine-tags"
            className="form-input"
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder={t('CreateEdit.TagsPlaceholder') || 'HIIT, Full Body, No Equipment'}
          />
        </div>

        <div className="form-group" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${isFavorite ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setIsFavorite((f) => !f)}
            >
              {isFavorite ? '★ ' : '☆ '}{t('CreateEdit.Favorite') || 'Favorite'}
            </button>

            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleCoverUpload}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => coverInputRef.current?.click()}
            >
              🖼 {coverImage ? (t('CreateEdit.ChangeCover') || 'Change Cover') : (t('CreateEdit.AddCover') || 'Cover Image')}
            </button>
            {coverImage && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCoverImage(null)}>
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {coverImage && (
        <div style={{ marginBottom: 16 }}>
          <img
            src={coverImage}
            alt="Routine cover"
            style={{ maxHeight: 140, borderRadius: 'var(--radius)', border: '1px solid var(--border)', objectFit: 'cover' }}
          />
        </div>
      )}

      {isEdit && timestamps.createdAt && (
        <div style={{ fontSize: '0.78rem', color: 'var(--text-3)', marginBottom: 14, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <span>{t('CreateEdit.CreatedAt') || 'Created'}: {new Date(timestamps.createdAt).toLocaleString()}</span>
          {timestamps.updatedAt && (
            <span>{t('CreateEdit.UpdatedAt') || 'Updated'}: {new Date(timestamps.updatedAt).toLocaleString()}</span>
          )}
        </div>
      )}

      <div className="form-group">
        <label className="form-label" htmlFor="routine-description">
          {t('CreateEdit.Description')}
        </label>
        <textarea
          id="routine-description"
          className="form-input form-textarea"
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, 500))}
          placeholder={t('CreateEdit.DescriptionPlaceholder')}
          rows={3}
        />
      </div>

      {/* Routine Structure & Intervals Section */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>{t('CreateEdit.Intervals')}</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleAddBlankSection}>
              📁 + {t('CreateEdit.AddBlankSection')}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => handleOpenPickerModal(null, 0)}
              title={t('CreateEdit.FromTemplate')}
            >
              📑 {t('CreateEdit.FromTemplate')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openAddInterval(null)}>
              + {t('CreateEdit.AddInterval')}
            </button>
          </div>
        </div>

        {/* Live Duration Summary Bar */}
        <div ref={summaryBarRef} className="routine-live-summary">
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.TotalDuration')}:</span>
            <span className="summary-value duration-val">⏱ {stats.formattedDuration}</span>
          </div>
          <div className="routine-live-summary-divider" />
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.SummarySections')}:</span>
            <span className="summary-value">{stats.sectionCount}</span>
          </div>
          <div className="routine-live-summary-divider" />
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.SummaryIntervals')}:</span>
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
          onSaveSectionAsTemplate={handleOpenSaveTemplate}
          onAddIntervalToSection={(path) => openAddInterval(path)}
          onAddSubsection={handleAddSubsection}
          onOpenTemplatePicker={handleOpenPickerModal}
        />
      </div>

      {/* Schedule */}
      <ScheduleSection schedule={schedule} onChange={setSchedule} />

      {/* Actions */}
      <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', paddingTop: 8 }}>
        <button type="button" className="btn btn-ghost" onClick={() => navigate(isEdit ? '/manage' : '/')}>
          {t('CreateEdit.Cancel')}
        </button>
        <button type="button" className="btn btn-primary btn-lg" disabled={saving} onClick={handleSave}>
          {saving
            ? t('CreateEdit.Saving')
            : isEdit
            ? t('CreateEdit.SaveChanges')
            : `✦ ${t('CreateEdit.SaveRoutine')}`}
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

      {/* Save Section as Template Modal */}
      {saveTemplateModalOpen && (
        <SaveSectionTemplateModal
          section={sectionToSave}
          onSave={handleConfirmSaveTemplate}
          onClose={() => {
            setSaveTemplateModalOpen(false);
            setSectionToSave(null);
          }}
        />
      )}

      {/* Section Template Picker Modal */}
      {pickerModalOpen && (
        <SectionTemplatePickerModal
          templates={templates}
          linkedCounts={linkedCountsByTemplateId}
          targetDepth={pickerTargetDepth}
          onSelectTemplate={handleInsertTemplate}
          onDeleteTemplate={handleDeleteTemplate}
          onClose={() => setPickerModalOpen(false)}
        />
      )}

      {/* Quick Unlink Section Confirmation Modal */}
      {unlinkModal && (
        <div className="modal-overlay" onClick={() => setUnlinkModal(null)}>
          <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">🔓 {t('TemplateLink.UnlinkTitle') || 'Unlink Section from Template?'}</h3>
              <button type="button" className="modal-close" onClick={() => setUnlinkModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p className="confirm-text">
                {t('TemplateLink.UnlinkBody', { section: unlinkModal.sectionName, template: unlinkModal.templateName }) ||
                  `Section "${unlinkModal.sectionName}" will be permanently detached from template "${unlinkModal.templateName}". Future template edits will not update this block.`}
              </p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setUnlinkModal(null)}>
                {t('CreateEdit.Cancel')}
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmUnlinkSection}>
                🔓 {t('TemplateLink.UnlinkConfirm') || 'Unlink Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Routine Save Linked-Sections Decision Modal */}
      {linkDecisionModal && (
        <div className="modal-overlay" onClick={() => setLinkDecisionModal(null)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">🔗 {t('TemplateLink.SaveDecisionTitle') || 'Modified Linked Section Templates'}</h3>
                <p className="modal-subtitle" style={{ fontSize: '0.85rem', color: 'var(--text-3)', marginTop: 4 }}>
                  {t('TemplateLink.SaveDecisionSubtitle') ||
                    'You modified one or more sections linked to a template. Choose how each block should be saved:'}
                </p>
              </div>
              <button type="button" className="modal-close" onClick={() => setLinkDecisionModal(null)}>✕</button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '60vh', overflowY: 'auto' }}>
              {linkDecisionModal.changes.map((chg) => (
                <div
                  key={chg.pathKey}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    padding: 12,
                    background: 'var(--surface-2)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                    <strong>🔗 {chg.section.name || chg.template.name}</strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}>
                      {t('TemplateLink.SourceTemplateLabel') || 'Template'}: {chg.template.name}
                    </span>
                  </div>
                  {chg.otherRoutines.length > 0 && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: 10 }}>
                      {t('TemplateLink.AlsoUsedIn', { count: chg.otherRoutines.length }) ||
                        `Also used in ${chg.otherRoutines.length} other routine(s):`}{' '}
                      <span style={{ color: 'var(--text-3)' }}>
                        {chg.otherRoutines.map((r) => r.name).join(', ')}
                      </span>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: '0.86rem' }}>
                      <input
                        type="radio"
                        name={`link-choice-${chg.pathKey}`}
                        checked={chg.choice === 'propagate'}
                        onChange={() =>
                          setLinkDecisionModal((prev) => ({
                            ...prev,
                            changes: prev.changes.map((c) =>
                              c.pathKey === chg.pathKey ? { ...c, choice: 'propagate' } : c
                            )
                          }))
                        }
                      />
                      <span>
                        <strong>{t('TemplateLink.OptionPropagate') || 'Update template & propagate'}</strong> —{' '}
                        <span style={{ color: 'var(--text-3)' }}>
                          {t('TemplateLink.OptionPropagateDesc') || 'Update the source template and all linked routines.'}
                        </span>
                      </span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: '0.86rem' }}>
                      <input
                        type="radio"
                        name={`link-choice-${chg.pathKey}`}
                        checked={chg.choice === 'unlink'}
                        onChange={() =>
                          setLinkDecisionModal((prev) => ({
                            ...prev,
                            changes: prev.changes.map((c) =>
                              c.pathKey === chg.pathKey ? { ...c, choice: 'unlink' } : c
                            )
                          }))
                        }
                      />
                      <span>
                        <strong>{t('TemplateLink.OptionUnlink') || 'Edit only this routine & unlink permanently'}</strong> —{' '}
                        <span style={{ color: 'var(--text-3)' }}>
                          {t('TemplateLink.OptionUnlinkDesc') || 'Detach this block forever from the template and keep the template unchanged.'}
                        </span>
                      </span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setLinkDecisionModal(null)}>
                {t('CreateEdit.Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={async () => {
                  const payload = linkDecisionModal;
                  setLinkDecisionModal(null);
                  await executeSaveRoutine(payload.baseBody, payload.changes, {
                    stayOnPage: Boolean(payload.stayOnPage),
                    silent: false
                  });
                }}
              >
                ✓ {t('TemplateLink.ConfirmAndSave') || 'Confirm & Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Sticky Action Bar for Easy Scrolling */}
      <EditorStickyBar
        visible={showStickyBar}
        stats={stats}
        onAddInterval={() => openAddInterval(null)}
        onAddBlankSection={handleAddBlankSection}
        onOpenTemplatePicker={() => handleOpenPickerModal(null, 0)}
      />
    </div>
  );
}
