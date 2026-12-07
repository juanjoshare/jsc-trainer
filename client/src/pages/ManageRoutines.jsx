import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  getRoutines,
  getSessions,
  updateRoutine,
  duplicateRoutine,
  bulkDeleteRoutines,
  getSectionTemplates,
  duplicateSectionTemplate,
  deleteSectionTemplate,
  bulkDeleteSectionTemplates
} from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { getRoutineStats, calculateSubtreeDepth, calculateSectionDuration, formatDuration } from '../utils/routineCalculations';
import { findRoutinesUsingTemplate } from '../utils/templateLinking';
import ShareRoutineModal from '../components/ShareRoutineModal';
import ImportRoutineModal from '../components/ImportRoutineModal';
import {
  buildAllRoutinesExportPackage,
  buildTemplatesExportPackage,
  buildFullBackupPackage,
  downloadTextFile
} from '../utils/routineTransfer';

const DAY_LABELS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function getNextOccurrence(schedule) {
  if (!schedule?.daysOfWeek?.length) return null;
  const now = new Date();
  const todayIdx = (now.getDay() + 6) % 7;
  const todayKey = DAY_ORDER[todayIdx];
  const sorted = [...schedule.daysOfWeek].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b));

  let next = sorted.find((d) => DAY_ORDER.indexOf(d) >= todayIdx);
  if (!next) next = sorted[0];

  const nextIdx = DAY_ORDER.indexOf(next);
  let diff = nextIdx - todayIdx;
  if (diff < 0) diff += 7;
  if (diff === 0 && next === todayKey) {
    if (schedule.timeOfDay) {
      const [h, m] = schedule.timeOfDay.split(':').map(Number);
      const scheduledTime = new Date(now);
      scheduledTime.setHours(h, m, 0, 0);
      if (now > scheduledTime) diff = 7;
    }
  }

  const date = new Date(now);
  date.setDate(date.getDate() + diff);
  const label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return schedule.timeOfDay ? `${label} at ${schedule.timeOfDay}` : label;
}

export default function ManageRoutines({ showToast }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, config } = useConfig();

  const activeTab = searchParams.get('tab') === 'templates' ? 'templates' : 'routines';

  const [routines, setRoutines] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [routineFilter, setRoutineFilter] = useState('all'); // 'all' | 'favorites' | 'imported'
  const [templateCategory, setTemplateCategory] = useState('all');
  const [selected, setSelected] = useState(new Set());
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);
  const [importOpen, setImportOpen] = useState(false);

  const loadData = useCallback(() => {
    setLoading(true);
    Promise.all([getRoutines(), getSectionTemplates()])
      .then(([rList, tList]) => {
        setRoutines(rList);
        setTemplates(tList);
      })
      .catch(() => showToast('Failed to load data.', 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Reset selection on tab switch
  const setTab = (newTab) => {
    setSearchParams({ tab: newTab });
    setSelected(new Set());
    setSearch('');
  };

  // ── Routines Filtering & Selection ────────────────
  const filteredRoutines = routines.filter((r) => {
    if (routineFilter === 'favorites' && !r.isFavorite) return false;
    if (routineFilter === 'imported' && !r.imported) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!r.name.toLowerCase().includes(q) && !(r.description || '').toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const handleExportAllRoutines = () => {
    const pkg = buildAllRoutinesExportPackage(routines);
    downloadTextFile(JSON.stringify(pkg, null, 2), 'jsctrainer_routines.json');
    showToast(t('Export.RoutinesSuccess') || 'All routines exported!', 'success');
  };

  const handleExportTemplates = () => {
    const pkg = buildTemplatesExportPackage(templates);
    downloadTextFile(JSON.stringify(pkg, null, 2), 'jsctrainer_templates.json');
    showToast(t('Export.TemplatesSuccess') || 'Templates exported!', 'success');
  };

  const handleExportFullBackup = async () => {
    const sessions = await getSessions().catch(() => []);
    const pkg = buildFullBackupPackage({ routines, sectionTemplates: templates, sessions, config });
    downloadTextFile(JSON.stringify(pkg, null, 2), `jsctrainer_backup_${new Date().toISOString().slice(0, 10)}.json`);
    showToast(t('Export.BackupSuccess') || 'Full backup downloaded!', 'success');
  };

  // ── Templates Filtering & Selection ───────────────
  const templateCategories = ['all', ...new Set(templates.map((tpl) => tpl.category || 'general'))];

  const filteredTemplates = templates.filter((tpl) => {
    const matchesCat = templateCategory === 'all' || (tpl.category || 'general') === templateCategory;
    const matchesSearch =
      !search ||
      tpl.name.toLowerCase().includes(search.toLowerCase()) ||
      (tpl.description || '').toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const handleToggleFavorite = async (routine) => {
    try {
      await updateRoutine(routine.id, { ...routine, isFavorite: !routine.isFavorite });
      setRoutines((prev) => prev.map((r) => (r.id === routine.id ? { ...r, isFavorite: !r.isFavorite } : r)));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const currentListLength = activeTab === 'routines' ? filteredRoutines.length : filteredTemplates.length;

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === currentListLength) {
      setSelected(new Set());
    } else {
      const allIds = activeTab === 'routines' ? filteredRoutines.map((r) => r.id) : filteredTemplates.map((t) => t.id);
      setSelected(new Set(allIds));
    }
  };

  // ── Routine Actions ───────────────────────────────
  const handleDuplicateRoutine = async (id) => {
    try {
      await duplicateRoutine(id);
      showToast('Routine duplicated!', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // ── Template Actions ──────────────────────────────
  const handleDuplicateTemplate = async (id) => {
    try {
      await duplicateSectionTemplate(id);
      showToast(t('TemplateEditor.DuplicateSuccess') || 'Section template duplicated!', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // ── Delete Confirmation Handler ───────────────────
  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    const { type, mode, id } = confirmDelete;
    const ids = mode === 'bulk' ? [...selected] : [id];

    try {
      if (type === 'routine') {
        await bulkDeleteRoutines(ids);
        showToast(`Deleted ${ids.length} routine${ids.length > 1 ? 's' : ''}.`, 'success');
      } else {
        await bulkDeleteSectionTemplates(ids);
        showToast(`Deleted ${ids.length} template${ids.length > 1 ? 's' : ''}.`, 'success');
      }
      setSelected(new Set());
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
    setConfirmDelete(null);
  };

  return (
    <div className="page-container">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Manage.Title')}</h1>
          <p className="page-subtitle">{t('Manage.Subtitle')}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setImportOpen(true)}>
            📥 {t('CreateEdit.Import')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportAllRoutines} disabled={routines.length === 0}>
            📤 {t('Export.AllRoutines') || 'Export All'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportFullBackup}>
            💾 {t('Export.FullBackup') || 'Backup'}
          </button>
          {activeTab === 'routines' ? (
            <Link to="/create" className="btn btn-primary">{t('Manage.CreateNew')}</Link>
          ) : (
            <Link to="/templates/create" className="btn btn-primary">
              {t('TemplateEditor.CreateTitle') || 'New Template'}
            </Link>
          )}
        </div>
      </div>

      {/* Tabs Header */}
      <div className="manage-tabs-container">
        <button
          type="button"
          className={`manage-tab-btn ${activeTab === 'routines' ? 'active' : ''}`}
          onClick={() => setTab('routines')}
        >
          📋 {t('Manage.TabRoutines') || 'Routines'} ({routines.length})
        </button>
        <button
          type="button"
          className={`manage-tab-btn ${activeTab === 'templates' ? 'active' : ''}`}
          onClick={() => setTab('templates')}
        >
          📁 {t('Manage.TabTemplates') || 'Section Templates'} ({templates.length})
        </button>
      </div>

      {/* ── TAB 1: ROUTINES ─────────────────────────── */}
      {activeTab === 'routines' && (
        <>
          {!loading && routines.length > 0 && (
            <>
              <div className="actions-bar" style={{ flexWrap: 'wrap', gap: 10 }}>
                <input
                  className="form-input search-bar"
                  type="text"
                  placeholder="🔍  Search routines…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { id: 'all', label: t('Common.All') || 'All' },
                    { id: 'favorites', label: `★ ${t('CreateEdit.Favorite') || 'Favorites'}` },
                    { id: 'imported', label: `📥 ${t('Manage.Imported') || 'Imported'}` }
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`period-pill ${routineFilter === f.id ? 'active' : ''}`}
                      onClick={() => setRoutineFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                {selected.size > 0 && (
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmDelete({ type: 'routine', mode: 'bulk' })}
                  >
                    🗑 Delete {selected.size} selected
                  </button>
                )}
              </div>

              <div className="routine-list">
                {filteredRoutines.length > 1 && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.85rem', color: 'var(--text-3)', marginBottom: 4, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={selected.size === filteredRoutines.length && filteredRoutines.length > 0}
                      onChange={toggleAll}
                      style={{ accentColor: 'var(--primary)' }}
                    />
                    {t('Manage.SelectAll')}
                  </label>
                )}

                {filteredRoutines.map((r) => {
                  const isScheduled = r.schedule?.daysOfWeek?.length > 0;
                  const nextOcc = isScheduled ? getNextOccurrence(r.schedule) : null;
                  const stats = getRoutineStats(r);
                  return (
                    <div className="routine-row" key={r.id}>
                      <div className="routine-row-check">
                        <input
                          type="checkbox"
                          checked={selected.has(r.id)}
                          onChange={() => toggleSelect(r.id)}
                        />
                      </div>
                      <div className="routine-row-info">
                        <div className="routine-row-name" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ padding: '2px 5px', fontSize: '0.95rem' }}
                            onClick={() => handleToggleFavorite(r)}
                            title={t('CreateEdit.Favorite') || 'Favorite'}
                          >
                            {r.isFavorite ? '★' : '☆'}
                          </button>
                          <span>{r.name}</span>
                          {r.difficulty && (
                            <span className="section-level-badge" style={{ textTransform: 'capitalize' }}>{r.difficulty}</span>
                          )}
                        </div>
                        <div className="routine-row-meta">
                          {r.activity && <span style={{ color: 'var(--primary)', fontWeight: 500 }}>{r.activity}</span>}
                          <span>⏱ {stats.formattedDuration}</span>
                          {stats.sectionCount > 0 && (
                            <span>📁 {stats.sectionCount} {t('Manage.SectionCount')}</span>
                          )}
                          <span>{stats.intervalCount} {t('Manage.IntervalCount')}</span>
                          {isScheduled ? (
                            <>
                              <span>📅 {r.schedule.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')}</span>
                              {nextOcc && <span>➡ {nextOcc}</span>}
                            </>
                          ) : (
                            <span style={{ color: 'var(--text-3)' }}>No schedule</span>
                          )}
                        </div>
                      </div>
                      <div className="routine-row-actions">
                        <button className="icon-btn" title={t('PlayToday.Start')} onClick={() => navigate(`/playback/${r.id}`)}>▶</button>
                        <button className="icon-btn" title={t('Share.Title') || 'Share'} onClick={() => setShareTarget(r)}>🔗</button>
                        <button className="icon-btn" title={t('Manage.Edit')} onClick={() => navigate(`/edit/${r.id}`)}>✏️</button>
                        <button className="icon-btn" title={t('Manage.Duplicate')} onClick={() => handleDuplicateRoutine(r.id)}>📋</button>
                        <button
                          className="icon-btn danger"
                          title={t('Manage.Delete')}
                          onClick={() => setConfirmDelete({ type: 'routine', mode: 'single', id: r.id })}
                        >
                          🗑
                        </button>
                      </div>
                    </div>
                  );
                })}

                {filteredRoutines.length === 0 && search && (
                  <p style={{ color: 'var(--text-3)', textAlign: 'center', padding: 40 }}>No routines match "{search}".</p>
                )}
              </div>
            </>
          )}

          {!loading && routines.length === 0 && (
            <div className="empty-state">
              <div className="empty-icon">📋</div>
              <p>{t('Manage.NoRoutines')}</p>
              <Link to="/create" className="btn btn-primary">{t('Manage.CreateNew')}</Link>
            </div>
          )}
        </>
      )}

      {/* ── TAB 2: SECTION TEMPLATES ───────────────── */}
      {activeTab === 'templates' && (
        <>
          {!loading && templates.length > 0 && (
            <>
              <div className="actions-bar">
                <input
                  className="form-input search-bar"
                  type="text"
                  placeholder="🔍  Search templates…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportTemplates} disabled={templates.length === 0}>
                  📤 {t('Export.Templates') || 'Export Templates'}
                </button>
                {templateCategories.length > 2 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {templateCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`period-pill ${templateCategory === cat ? 'active' : ''}`}
                        onClick={() => setTemplateCategory(cat)}
                      >
                        {cat === 'all' ? (t('Common.All') || 'All') : cat.charAt(0).toUpperCase() + cat.slice(1)}
                      </button>
                    ))}
                  </div>
                )}
                {selected.size > 0 && (
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmDelete({ type: 'template', mode: 'bulk' })}
                  >
                    🗑 Delete {selected.size} selected
                  </button>
                )}
              </div>

              <div className="routine-list">
                {filteredTemplates.length > 1 && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.85rem', color: 'var(--text-3)', marginBottom: 4, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={selected.size === filteredTemplates.length && filteredTemplates.length > 0}
                      onChange={toggleAll}
                      style={{ accentColor: 'var(--primary)' }}
                    />
                    {t('Manage.SelectAll')}
                  </label>
                )}

                {filteredTemplates.map((tpl) => {
                  const totalSec = calculateSectionDuration(tpl);
                  const formattedDur = formatDuration(totalSec);
                  const depth = calculateSubtreeDepth(tpl.items || tpl.intervals || []);
                  const depthLabel = depth === 1 ? 'L1 · Section' : depth === 2 ? 'L2 · Sub-section' : 'L3 · Sub-section';

                  // Calculate interval and image stats
                  let intervalCount = 0;
                  let subSectionsCount = 0;
                  let imagesCount = 0;

                  function traverseTpl(list) {
                    if (!Array.isArray(list)) return;
                    for (const it of list) {
                      if (it.itemType === 'section') {
                        subSectionsCount += 1;
                        traverseTpl(it.items || it.intervals || []);
                      } else {
                        intervalCount += 1;
                        if (Array.isArray(it.images)) imagesCount += it.images.length;
                      }
                    }
                  }
                  traverseTpl(tpl.items || tpl.intervals || []);

                  return (
                    <div className="routine-row" key={tpl.id}>
                      <div className="routine-row-check">
                        <input
                          type="checkbox"
                          checked={selected.has(tpl.id)}
                          onChange={() => toggleSelect(tpl.id)}
                        />
                      </div>
                      <div className="routine-row-info">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="routine-row-name">📁 {tpl.name}</span>
                          <span className="section-level-badge">{depthLabel}</span>
                          {(() => {
                            const linkedCount = findRoutinesUsingTemplate(routines, tpl.id).length;
                            return linkedCount > 0 ? (
                              <span
                                className="section-level-badge"
                                style={{ background: 'rgba(16,185,129,0.16)', color: '#34d399', border: '1px solid rgba(16,185,129,0.35)' }}
                              >
                                🔗 {linkedCount} {t('TemplateLink.LinkedRoutinesCount') || 'routines'}
                              </span>
                            ) : null;
                          })()}
                        </div>
                        {tpl.description && (
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-3)', marginTop: 2 }}>
                            {tpl.description}
                          </div>
                        )}
                        <div className="routine-row-meta" style={{ marginTop: 6 }}>
                          <span className="section-duration-badge" style={{ padding: '2px 8px', fontSize: '0.75rem' }}>
                            ⏱ {formattedDur}
                          </span>
                          {subSectionsCount > 0 && (
                            <span style={{ color: '#a855f7' }}>📁 {subSectionsCount} sub-sections</span>
                          )}
                          <span>{intervalCount} {t('Manage.IntervalCount')}</span>
                          {imagesCount > 0 && (
                            <span style={{ color: '#06b6d4' }}>🖼 {imagesCount} images</span>
                          )}
                        </div>
                      </div>
                      <div className="routine-row-actions">
                        <button
                          className="icon-btn"
                          title={t('Manage.Edit')}
                          onClick={() => navigate(`/templates/edit/${tpl.id}`)}
                        >
                          ✏️
                        </button>
                        <button
                          className="icon-btn"
                          title={t('Manage.Duplicate')}
                          onClick={() => handleDuplicateTemplate(tpl.id)}
                        >
                          📋
                        </button>
                        <button
                          className="icon-btn danger"
                          title={t('Manage.Delete')}
                          onClick={() => setConfirmDelete({ type: 'template', mode: 'single', id: tpl.id })}
                        >
                          🗑
                        </button>
                      </div>
                    </div>
                  );
                })}

                {filteredTemplates.length === 0 && search && (
                  <p style={{ color: 'var(--text-3)', textAlign: 'center', padding: 40 }}>
                    No templates match "{search}".
                  </p>
                )}
              </div>
            </>
          )}

          {!loading && templates.length === 0 && (
            <div className="empty-state">
              <div className="empty-icon">📁</div>
              <p>{t('TemplateEditor.NoTemplates') || 'No section templates found. Create your first one!'}</p>
              <Link to="/templates/create" className="btn btn-primary">
                {t('TemplateEditor.CreateTitle') || 'Create Section Template'}
              </Link>
            </div>
          )}
        </>
      )}

      {loading && <p style={{ color: 'var(--text-2)', textAlign: 'center', padding: 60 }}>Loading…</p>}

      {/* Delete confirmation modal */}
      {confirmDelete && (() => {
        const linkedMap = new Map();
        if (confirmDelete.type === 'template') {
          const targetIds = confirmDelete.mode === 'bulk' ? [...selected] : [confirmDelete.id];
          targetIds.forEach((tplId) => {
            findRoutinesUsingTemplate(routines, tplId).forEach((r) => linkedMap.set(r.id, r));
          });
        }
        const linkedRoutines = Array.from(linkedMap.values());

        return (
          <div className="modal-overlay" onClick={() => setConfirmDelete(null)}>
            <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3 className="modal-title">
                  Delete {confirmDelete.type === 'routine' ? 'Routine' : 'Section Template'}
                  {confirmDelete.mode === 'bulk' && selected.size > 1 ? 's' : ''}?
                </h3>
                <button type="button" className="modal-close" onClick={() => setConfirmDelete(null)}>✕</button>
              </div>
              <div className="modal-body">
                <p className="confirm-text">
                  {confirmDelete.mode === 'bulk'
                    ? <>Are you sure you want to delete <strong>{selected.size}</strong> {confirmDelete.type === 'routine' ? 'routines' : 'templates'}? This cannot be undone.</>
                    : <>Are you sure you want to delete this {confirmDelete.type === 'routine' ? 'routine' : 'section template'}? This cannot be undone.</>}
                </p>
                {confirmDelete.type === 'template' && linkedRoutines.length > 0 && (
                  <div
                    style={{
                      marginTop: 12,
                      padding: 10,
                      borderRadius: 8,
                      background: 'rgba(245, 158, 11, 0.12)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      fontSize: '0.84rem',
                      color: 'var(--text-1)'
                    }}
                  >
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>
                      ⚠️ {t('TemplateLink.DeleteLinkedWarning', { count: linkedRoutines.length }) ||
                        `Linked to ${linkedRoutines.length} routine(s): they will be unlinked automatically while keeping their intervals.`}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                      {linkedRoutines.map((r) => r.name).join(', ')}
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(null)}>{t('CreateEdit.Cancel')}</button>
                <button type="button" className="btn btn-danger" onClick={handleDeleteConfirmed}>{t('Manage.Delete')}</button>
              </div>
            </div>
          </div>
        );
      })()}
      {shareTarget && (
        <ShareRoutineModal
          routine={shareTarget}
          onClose={() => setShareTarget(null)}
          showToast={showToast}
        />
      )}

      {importOpen && (
        <ImportRoutineModal
          existingRoutines={routines}
          onImported={loadData}
          onClose={() => setImportOpen(false)}
          showToast={showToast}
        />
      )}
    </div>
  );
}
