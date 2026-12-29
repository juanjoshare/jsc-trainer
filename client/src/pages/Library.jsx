import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  LIBRARY_CATEGORIES,
  LIBRARY_DISCIPLINES,
  LIBRARY_ROUTINES,
  getRoutineDiscipline
} from '../data/routineLibrary';
import { createRoutine, getRoutines } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { getRoutineStats, flattenRoutineItems } from '../utils/routineCalculations';
import { getIntervalToolBadges } from '../utils/intervalTools';
import { resolveUniqueRoutineName } from '../utils/routineTransfer';
import CommunityLibraryTab from '../components/CommunityLibraryTab';
import AdBanner from '../components/AdBanner';
import Modal from '../components/Modal';
import {
  PlayIcon,
  EyeIcon,
  CopyIcon,
  ClockIcon,
  FolderIcon,
  BookIcon,
  ZapIcon,
  FlameIcon,
  RepeatIcon,
  RefreshIcon,
  DumbbellIcon,
  ActivityIcon,
  WindIcon,
  SunIcon,
  SnowflakeIcon,
  TargetIcon,
  GlobeIcon,
  FilterIcon
} from '../components/Icons';

const CATEGORY_ICONS = {
  hiit: ZapIcon,
  tabata: FlameIcon,
  emom: ClockIcon,
  amrap: RepeatIcon,
  circuit: RefreshIcon,
  boxing: TargetIcon,
  strength: DumbbellIcon,
  cardio: ActivityIcon,
  music: ActivityIcon,
  focus: WindIcon,
  mobility: WindIcon,
  stretching: WindIcon,
  warmup: SunIcon,
  cooldown: SnowflakeIcon
};

function getRoutineToolSummary(routine) {
  const flat = flattenRoutineItems(routine);
  const seen = new Map();
  for (const iv of flat) {
    for (const badge of getIntervalToolBadges(iv)) {
      if (badge.enabled && !seen.has(badge.type)) {
        seen.set(badge.type, badge);
      }
    }
  }
  return [...seen.values()];
}

export default function Library({ showToast }) {
  const { t, config } = useConfig();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeLibTab = searchParams.get('tab') === 'community' ? 'community' : 'official';
  const setActiveLibTab = (nextTab) => {
    setSearchParams(nextTab === 'community' ? { tab: 'community' } : {}, { replace: true });
  };

  const [search, setSearch] = useState('');
  const [discipline, setDiscipline] = useState(() => config?.focusProfile || 'all');
  const [category, setCategory] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [durationFilter, setDurationFilter] = useState('all');
  const [intervalTypeFilter, setIntervalTypeFilter] = useState('all');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [previewRoutine, setPreviewRoutine] = useState(null);
  const [cloningId, setCloningId] = useState(null);

  const activeAdvancedCount =
    (difficulty !== 'all' ? 1 : 0) +
    (durationFilter !== 'all' ? 1 : 0) +
    (intervalTypeFilter !== 'all' ? 1 : 0);

  useEffect(() => {
    if (config?.focusProfile) {
      setDiscipline(config.focusProfile);
      setCategory('all');
    }
  }, [config?.focusProfile]);

  const visibleCategories = useMemo(() => {
    if (discipline === 'all') return LIBRARY_CATEGORIES;
    return LIBRARY_CATEGORIES.filter((cat) => cat.discipline === discipline);
  }, [discipline]);

  const disciplineCount = useMemo(() => {
    const counts = { all: LIBRARY_ROUTINES.length, fitness: 0, music: 0, focus: 0 };
    for (const r of LIBRARY_ROUTINES) {
      const d = getRoutineDiscipline(r);
      counts[d] = (counts[d] || 0) + 1;
    }
    return counts;
  }, []);

  const filtered = useMemo(() => {
    return LIBRARY_ROUTINES.filter((r) => {
      if (discipline !== 'all' && getRoutineDiscipline(r) !== discipline) return false;
      if (category !== 'all' && r.category !== category) return false;
      if (difficulty !== 'all' && r.difficulty !== difficulty) return false;

      const stats = getRoutineStats(r);
      if (durationFilter === 'short' && stats.totalSeconds >= 600) return false;
      if (durationFilter === 'medium' && (stats.totalSeconds < 600 || stats.totalSeconds > 1500)) return false;
      if (durationFilter === 'long' && stats.totalSeconds <= 1500) return false;

      if (intervalTypeFilter !== 'all') {
        const flat = flattenRoutineItems(r);
        if (!flat.some((iv) => iv.type === intervalTypeFilter)) return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        const inName = r.name.toLowerCase().includes(q);
        const inDesc = (r.description || '').toLowerCase().includes(q);
        const inTags = (r.tags || []).some((tg) => tg.toLowerCase().includes(q));
        if (!inName && !inDesc && !inTags) return false;
      }

      return true;
    });
  }, [discipline, category, difficulty, durationFilter, intervalTypeFilter, search]);

  const handleCloneToMyRoutines = async (libRoutine) => {
    setCloningId(libRoutine.id);
    try {
      const existing = await getRoutines();
      const unique = resolveUniqueRoutineName(libRoutine.name, existing);
      const created = await createRoutine({
        ...libRoutine,
        name: unique.name,
        imported: true,
        sourceLibraryId: libRoutine.id,
        visibility: 'private'
      });
      if (showToast) {
        showToast(t('Lib.ClonedSuccess') || `"${created.name}" added to My Routines!`, 'success');
      }
      navigate(`/edit/${created.id}`);
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    } finally {
      setCloningId(null);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <BookIcon size={26} style={{ color: 'var(--primary-text)' }} />
            <span>{t('Lib.Title') || 'Routine Library'}</span>
          </h1>
          <p className="page-subtitle">
            {activeLibTab === 'community'
              ? (t('Community.Subtitle') || 'Discover, try, and clone routines shared by JSCTrainer creators')
              : (t('Lib.Subtitle') || 'Curated interval workouts ready to run or customize in your library')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6 }} role="tablist" aria-label={t('Lib.Title') || 'Library'}>
          <button
            type="button"
            role="tab"
            aria-selected={activeLibTab === 'official'}
            className={`period-pill ${activeLibTab === 'official' ? 'active' : ''}`}
            onClick={() => setActiveLibTab('official')}
          >
            <BookIcon size={14} />
            <span>{t('Lib.TabOfficial') || 'Official'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeLibTab === 'community'}
            className={`period-pill ${activeLibTab === 'community' ? 'active' : ''}`}
            onClick={() => setActiveLibTab('community')}
          >
            <GlobeIcon size={14} />
            <span>{t('Lib.TabCommunity') || 'Community'}</span>
          </button>
        </div>
      </div>

      {activeLibTab === 'community' ? (
        <CommunityLibraryTab showToast={showToast} initialDiscipline={config?.focusProfile || 'all'} />
      ) : (
      <>
      {/* Discipline Switcher (Fitness / Music / Mobility & Focus) */}
      <div className="library-discipline-bar" role="tablist" aria-label={t('Focus.ActiveLabel') || 'Focus'}>
        {LIBRARY_DISCIPLINES.map((disc) => (
          <button
            key={disc.id}
            type="button"
            role="tab"
            aria-selected={discipline === disc.id}
            className={`discipline-tab-btn${discipline === disc.id ? ' active' : ''}`}
            onClick={() => {
              setDiscipline(disc.id);
              setCategory('all');
            }}
          >
            <span aria-hidden="true">{disc.icon}</span>
            <span>{t(disc.labelKey) || disc.defaultLabel}</span>
            <span className="discipline-tab-count">{disciplineCount[disc.id] ?? 0}</span>
          </button>
        ))}
      </div>

      {/* Category Pills */}
      {visibleCategories.length > 1 && (
        <div className="library-category-pills">
          <button
            type="button"
            className={`period-pill ${category === 'all' ? 'active' : ''}`}
            onClick={() => setCategory('all')}
          >
            {t('Common.All') || 'All'} ({disciplineCount[discipline] ?? LIBRARY_ROUTINES.length})
          </button>
          {visibleCategories.map((cat) => {
            const CatIcon = CATEGORY_ICONS[cat.id] || ZapIcon;
            return (
              <button
                key={cat.id}
                type="button"
                className={`period-pill ${category === cat.id ? 'active' : ''}`}
                onClick={() => setCategory(cat.id)}
              >
                <CatIcon size={14} />
                <span>{t(cat.labelKey) || cat.defaultLabel}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Search + Collapsible Filters */}
      <div className="card" style={{ marginBottom: 18, padding: 12 }}>
        <div className="library-search-row">
          <input
            id="lib-search"
            name="search"
            type="text"
            className="form-input"
            style={{ flex: '1 1 220px' }}
            aria-label={t('Lib.SearchPlaceholder') || 'Search routines'}
            placeholder={t('Lib.SearchPlaceholder') || 'Search by name or description...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="button"
            className={`btn btn-sm ${showAdvancedFilters || activeAdvancedCount > 0 ? 'btn-primary' : 'btn-ghost'}`}
            aria-expanded={showAdvancedFilters}
            onClick={() => setShowAdvancedFilters((s) => !s)}
          >
            <FilterIcon size={14} />
            <span>
              {t('Lib.FiltersBtn') || 'Filters'}
              {activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
            </span>
          </button>
        </div>

        {showAdvancedFilters && (
        <div className="library-advanced-filters">
          <select id="lib-difficulty" name="difficulty" aria-label={t('CreateEdit.Difficulty') || 'Difficulty'} className="form-select" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="all">{t('Lib.AllLevels') || 'All Levels'}</option>
            <option value="beginner">{t('Difficulty.Beginner') || 'Beginner'}</option>
            <option value="intermediate">{t('Difficulty.Intermediate') || 'Intermediate'}</option>
            <option value="advanced">{t('Difficulty.Advanced') || 'Advanced'}</option>
          </select>
          <select id="lib-duration" name="duration" aria-label={t('Lib.AnyDuration') || 'Duration'} className="form-select" value={durationFilter} onChange={(e) => setDurationFilter(e.target.value)}>
            <option value="all">{t('Lib.AnyDuration') || 'Any Duration'}</option>
            <option value="short">&lt; 10 min</option>
            <option value="medium">10 – 25 min</option>
            <option value="long">&gt; 25 min</option>
          </select>
          <select id="lib-type" name="intervalType" aria-label={t('Lib.AllTypes') || 'Interval Type'} className="form-select" value={intervalTypeFilter} onChange={(e) => setIntervalTypeFilter(e.target.value)}>
            <option value="all">{t('Lib.AllTypes') || 'All Types'}</option>
            {(config?.intervalTypes || []).map((it) => (
              <option key={it.value} value={it.value}>{it.label}</option>
            ))}
          </select>
        </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">🔍</div>
          <p>{t('Lib.NoMatches') || 'No library routines match those filters.'}</p>
        </div>
      ) : (
        <div className="play-grid">
          {filtered.map((r) => {
            const stats = getRoutineStats(r);
            const toolBadges = getRoutineToolSummary(r);
            return (
              <div className="play-card" key={r.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div className="play-card-name" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span aria-hidden="true">{r.icon}</span>
                    <span>{r.name}</span>
                  </div>
                  <span className="section-level-badge" style={{ textTransform: 'capitalize' }}>
                    {t(`Difficulty.${r.difficulty.charAt(0).toUpperCase()}${r.difficulty.slice(1)}`) || r.difficulty}
                  </span>
                </div>
                <p style={{ fontSize: '.85rem', color: 'var(--text-2)', lineHeight: 1.4, margin: '4px 0 8px' }}>
                  {r.description}
                </p>
                {toolBadges.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                    {toolBadges.map((tb) => (
                      <span
                        key={tb.key}
                        className="interval-image-badge"
                        style={{ color: tb.color, borderColor: `${tb.color}44`, fontSize: '.74rem' }}
                      >
                        {tb.icon} {tb.text}
                      </span>
                    ))}
                  </div>
                )}
                <div className="play-card-meta">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <ClockIcon size={13} /> {stats.formattedDuration}
                  </span>
                  {stats.sectionCount > 0 && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <FolderIcon size={13} /> {stats.sectionCount}
                    </span>
                  )}
                  <span>{stats.intervalCount} {t('Manage.IntervalCount')}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-glow btn-sm"
                    onClick={() => navigate(`/playback/lib:${r.id}`)}
                  >
                    <PlayIcon size={14} />
                    <span>{t('PlayToday.Start')}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setPreviewRoutine(r)}
                  >
                    <EyeIcon size={14} />
                    <span>{t('Lib.Preview') || 'Details'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={cloningId === r.id}
                    onClick={() => handleCloneToMyRoutines(r)}
                  >
                    <CopyIcon size={14} />
                    <span>{cloningId === r.id ? '...' : (t('Lib.CloneCustomize') || 'Clone & Edit')}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewRoutine && (
        <Modal
          title={previewRoutine.name}
          subtitle={`${previewRoutine.category.toUpperCase()} · ${t(`Difficulty.${previewRoutine.difficulty.charAt(0).toUpperCase()}${previewRoutine.difficulty.slice(1)}`) || previewRoutine.difficulty} · ${getRoutineStats(previewRoutine).formattedDuration}`}
          size="md"
          onClose={() => setPreviewRoutine(null)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPreviewRoutine(null)}>
                {t('CreateEdit.Cancel')}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => handleCloneToMyRoutines(previewRoutine)}>
                <CopyIcon size={15} />
                <span>{t('Lib.CloneCustomize') || 'Clone & Edit'}</span>
              </button>
              <button type="button" className="btn btn-glow" onClick={() => navigate(`/playback/lib:${previewRoutine.id}`)}>
                <PlayIcon size={15} />
                <span>{t('PlayToday.Start')}</span>
              </button>
            </>
          }
        >
          <div className="modal-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            <p style={{ color: 'var(--text-2)', marginBottom: 10 }}>{previewRoutine.description}</p>
            {previewRoutine.instructions && (
              <div className="card" style={{ padding: 10, marginBottom: 14, fontSize: '.85rem' }}>
                <strong>{t('Lib.Instructions') || 'Instructions'}:</strong> {previewRoutine.instructions}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {flattenRoutineItems(previewRoutine).slice(0, 20).map((iv, idx) => (
                <div key={iv.id + idx} className="routine-row" style={{ padding: '8px 12px' }}>
                  <span style={{ fontWeight: 600, fontSize: '.85rem' }}>
                    {idx + 1}. {iv.description || iv.type}
                  </span>
                  <span style={{ fontSize: '.82rem', color: 'var(--primary-text)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {iv.unit === 'minutes' ? `${iv.duration}m` : `${iv.duration}s`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
      </>
      )}
      <AdBanner placement="library" />
    </div>
  );
}
