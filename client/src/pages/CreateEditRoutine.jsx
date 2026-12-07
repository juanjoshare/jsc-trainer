import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  getRoutine,
  createRoutine,
  updateRoutine,
  checkName,
  getSectionTemplates,
  saveSectionAsTemplate,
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
    images: Array.isArray(item.images) ? item.images.map((img) => ({ ...img, id: createId() })) : []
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
  const [schedule, setSchedule] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const coverInputRef = useRef(null);

  // Templates state
  const [templates, setTemplates] = useState([]);
  const [saveTemplateModalOpen, setSaveTemplateModalOpen] = useState(false);
  const [sectionToSave, setSectionToSave] = useState(null);
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [pickerTargetPath, setPickerTargetPath] = useState(null); // null = root, or array of indices
  const [pickerTargetDepth, setPickerTargetDepth] = useState(0); // 0 = root, 1 = inside L1, 2 = inside L2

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
        setItems(normalizeItems(r));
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
  // Helper to mutate an item at path: []
  const mutateTree = (fn) => {
    setItems((prev) => {
      const copy = JSON.parse(JSON.stringify(prev));
      fn(copy);
      return copy;
    });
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

  const handleSaveInterval = (iv) => {
    const cleanInterval = {
      ...iv,
      id: iv.id || createId(),
      duration: Number(iv.duration) || 30,
      unit: iv.unit || 'seconds',
      type: iv.type || 'work',
      description: iv.description || '',
      images: Array.isArray(iv.images) ? iv.images : []
    };

    mutateTree((tree) => {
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
  };

  const handleDeleteIntervals = (indices, path = null) => {
    mutateTree((tree) => {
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
  };

  const handleDuplicateInterval = (intervalIdx, path = null) => {
    mutateTree((tree) => {
      const container = getContainerListAtPath(tree, path);
      if (container && container[intervalIdx]) {
        const src = container[intervalIdx];
        const clone = {
          ...src,
          id: createId(),
          images: Array.isArray(src.images) ? src.images.map((img) => ({ ...img, id: createId() })) : []
        };
        container.splice(intervalIdx + 1, 0, clone);
      }
    });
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
    setItems((prev) => [...prev, newSection]);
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
    mutateTree((tree) => {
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
  };

  const handleDuplicateSection = (path) => {
    mutateTree((tree) => {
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
  };

  const handleDeleteSection = (path) => {
    mutateTree((tree) => {
      if (!path || path.length === 0) return;
      let current = tree;
      for (let i = 0; i < path.length - 1; i++) {
        current = current[path[i]]?.items;
        if (!current) return;
      }
      const targetIdx = path[path.length - 1];
      current.splice(targetIdx, 1);
    });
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

  const handleReorder = (newItems) => setItems(newItems);

  const handleReorderAtPath = (path, newChildren) => {
    mutateTree((tree) => {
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
      items: (template.items || []).map(cloneSubtreeWithNewIds)
    };

    mutateTree((tree) => {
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
  };

  const handleDeleteTemplate = async (tplId) => {
    try {
      await deleteSectionTemplate(tplId);
      showToast(t('Toast.SuccessTemplateDeleted') || 'Template deleted.', 'success');
      const updated = await getSectionTemplates();
      setTemplates(updated);
    } catch (err) {
      showToast(err.message, 'error');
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

  // Save
  const handleSave = async () => {
    if (!name.trim()) {
      setNameError(t('Toast.ErrorNameRequired'));
      return;
    }
    if (nameError) return;
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const validationErrors = validateRoutineStructure({ name, items });
    if (validationErrors.length > 0) {
      showToast(validationErrors[0], 'error');
      return;
    }

    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        description: description.trim(),
        activity,
        difficulty,
        tags,
        isFavorite,
        visibility,
        coverImage,
        items,
        schedule
      };
      if (isEdit) {
        await updateRoutine(id, body);
        showToast(t('Toast.SuccessRoutineUpdated'), 'success');
      } else {
        await createRoutine(body);
        showToast(t('Toast.SuccessRoutineCreated'), 'success');
      }
      navigate('/manage');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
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
          targetDepth={pickerTargetDepth}
          onSelectTemplate={handleInsertTemplate}
          onDeleteTemplate={handleDeleteTemplate}
          onClose={() => setPickerModalOpen(false)}
        />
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
