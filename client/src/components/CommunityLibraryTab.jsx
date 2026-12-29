import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import { createRoutine, getRoutines } from '../api';
import { LIBRARY_DISCIPLINES } from '../data/routineLibrary';
import {
  listCommunityRoutines,
  getCommunityRoutineDetail,
  toggleCommunityLike,
  recordCommunityClone,
  reportCommunityRoutine
} from '../services/socialApi';
import { filterAndSortCommunityRoutines } from '../utils/socialCommunity';
import { flattenRoutineItems, formatDuration } from '../utils/routineCalculations';
import { resolveUniqueRoutineName } from '../utils/routineTransfer';
import Modal from './Modal';
import { PlayIcon, EyeIcon, CopyIcon, ClockIcon, FolderIcon, RefreshIcon } from './Icons';

const TOOL_ICON_MAP = {
  metronome: '🥁',
  tablature: '🎸',
  breathing_pacer: '🌬️',
  tempo_pacer: '🏋️',
  periodic_cue: '🔔',
  reaction_cue: '⚡',
  rep_counter: '🔢'
};

export default function CommunityLibraryTab({ showToast, initialDiscipline = 'all' }) {
  const { t } = useConfig();
  const navigate = useNavigate();

  const [routines, setRoutines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [discipline, setDiscipline] = useState(initialDiscipline || 'all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('popular');
  const [cloningId, setCloningId] = useState(null);
  const [previewItem, setPreviewItem] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadCommunity = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listCommunityRoutines({ discipline: 'all', sort, limit: 80 });
      setRoutines(Array.isArray(data?.routines) ? data.routines : []);
    } catch (err) {
      setError(err.message || (t('Community.LoadError') || 'Could not load community routines.'));
    } finally {
      setLoading(false);
    }
  }, [sort, t]);

  useEffect(() => {
    loadCommunity();
  }, [loadCommunity]);

  const filtered = useMemo(
    () => filterAndSortCommunityRoutines(routines, { discipline, query, sort }),
    [routines, discipline, query, sort]
  );

  const handleLike = async (item) => {
    // Optimistic toggle
    setRoutines((prev) =>
      prev.map((r) =>
        r.id === item.id
          ? {
              ...r,
              likedByMe: !r.likedByMe,
              likesCount: Math.max(0, (r.likesCount || 0) + (r.likedByMe ? -1 : 1))
            }
          : r
      )
    );
    try {
      const res = await toggleCommunityLike(item.id);
      setRoutines((prev) =>
        prev.map((r) =>
          r.id === item.id ? { ...r, likedByMe: res.liked, likesCount: res.likesCount } : r
        )
      );
    } catch (err) {
      loadCommunity();
      if (showToast) showToast(err.message, 'error');
    }
  };

  const handleOpenPreview = async (item) => {
    setPreviewItem(item);
    if (item.snapshot) return;
    setPreviewLoading(true);
    try {
      const full = await getCommunityRoutineDetail(item.id);
      setPreviewItem(full);
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleClone = async (item) => {
    setCloningId(item.id);
    try {
      const full = item.snapshot ? item : await getCommunityRoutineDetail(item.id);
      if (!full?.snapshot) throw new Error('Routine snapshot unavailable.');
      const existing = await getRoutines();
      const unique = resolveUniqueRoutineName(full.title || full.snapshot.name, existing);
      const created = await createRoutine({
        ...full.snapshot,
        name: unique.name,
        imported: true,
        sourceCommunityId: full.id,
        visibility: 'private'
      });
      recordCommunityClone(full.id)
        .then((res) => {
          setRoutines((prev) =>
            prev.map((r) => (r.id === full.id ? { ...r, clonesCount: res.clonesCount } : r))
          );
        })
        .catch(() => {});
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

  const handleReport = async (item) => {
    try {
      await reportCommunityRoutine(item.id);
      if (showToast) showToast(t('Community.ReportThanks') || 'Report received. Thank you for helping keep the community clean.', 'success');
      setPreviewItem(null);
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    }
  };

  return (
    <div>
      {/* Discipline Filter Pills */}
      <div className="library-discipline-bar" role="tablist" aria-label={t('Focus.ActiveLabel') || 'Discipline'}>
        {LIBRARY_DISCIPLINES.map((disc) => (
          <button
            key={disc.id}
            type="button"
            role="tab"
            aria-selected={discipline === disc.id}
            className={`discipline-tab-btn${discipline === disc.id ? ' active' : ''}`}
            onClick={() => setDiscipline(disc.id)}
          >
            <span aria-hidden="true">{disc.icon}</span>
            <span>{t(disc.labelKey) || disc.defaultLabel}</span>
          </button>
        ))}
      </div>

      {/* Search + Sort Bar */}
      <div className="card" style={{ marginBottom: 18, padding: 14 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="form-input"
            style={{ flex: '1 1 220px' }}
            value={query}
            placeholder={t('Community.SearchPlaceholder') || 'Search by routine, tag, or @creator...'}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`period-pill ${sort === 'popular' ? 'active' : ''}`}
              onClick={() => setSort('popular')}
            >
              🔥 {t('Community.SortPopular') || 'Popular'}
            </button>
            <button
              type="button"
              className={`period-pill ${sort === 'recent' ? 'active' : ''}`}
              onClick={() => setSort('recent')}
            >
              🆕 {t('Community.SortRecent') || 'Recent'}
            </button>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={loadCommunity}
            title={t('Community.Refresh') || 'Refresh'}
            aria-label={t('Community.Refresh') || 'Refresh'}
          >
            <RefreshIcon size={15} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="play-grid">
          <div className="skeleton skeleton-card" style={{ height: 180 }} />
          <div className="skeleton skeleton-card" style={{ height: 180 }} />
          <div className="skeleton skeleton-card" style={{ height: 180 }} />
        </div>
      ) : error ? (
        <div className="empty-state">
          <div className="empty-icon">🌐</div>
          <p>{error}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={loadCommunity}>
            <RefreshIcon size={14} />
            <span>{t('Sync.Error') || 'Retry'}</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">🌍</div>
          <p style={{ fontWeight: 600, color: 'var(--text)' }}>
            {t('Community.EmptyTitle') || 'No community routines yet'}
          </p>
          <p style={{ fontSize: '.86rem' }}>
            {t('Community.EmptySubtitle') ||
              'Be the first! Open Share on any routine in My Routines and tap "Publish to Community".'}
          </p>
          <Link to="/manage" className="btn btn-primary btn-sm">
            {t('Nav.Routines')}
          </Link>
        </div>
      ) : (
        <div className="play-grid">
          {filtered.map((r) => (
            <div className="play-card" key={r.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div className="play-card-name" style={{ fontSize: '1.02rem' }}>{r.title}</div>
                <span className="section-level-badge" style={{ textTransform: 'capitalize' }}>
                  {t(`Difficulty.${(r.difficulty || 'intermediate').charAt(0).toUpperCase()}${(r.difficulty || 'intermediate').slice(1)}`) || r.difficulty}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '2px 0 6px' }}>
                <Link
                  to={`/profile/${encodeURIComponent(r.authorHandle || 'athlete')}`}
                  className="community-author-link"
                >
                  {r.authorPicture ? (
                    <img src={r.authorPicture} alt="" className="community-author-avatar" />
                  ) : (
                    <span className="community-author-avatar-fallback">
                      {(r.authorName || 'A').charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span>@{r.authorHandle || 'athlete'}</span>
                </Link>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    className={`community-like-btn${r.likedByMe ? ' liked' : ''}`}
                    onClick={() => handleLike(r)}
                    aria-pressed={Boolean(r.likedByMe)}
                    title={t('Community.Like') || 'Like'}
                  >
                    <span>{r.likedByMe ? '❤️' : '🤍'}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{r.likesCount || 0}</span>
                  </button>
                  <span style={{ fontSize: '.76rem', color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }} title={t('Community.Clones') || 'Clones'}>
                    📥 {r.clonesCount || 0}
                  </span>
                </div>
              </div>

              {r.description && (
                <p style={{ fontSize: '.84rem', color: 'var(--text-2)', lineHeight: 1.4, margin: '2px 0 8px' }}>
                  {r.description}
                </p>
              )}

              {Array.isArray(r.toolsSummary) && r.toolsSummary.length > 0 && (
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                  {r.toolsSummary.map((toolType) => (
                    <span key={toolType} className="interval-image-badge" style={{ fontSize: '.72rem' }}>
                      {TOOL_ICON_MAP[toolType] || '🛠️'} {toolType.replace('_', ' ')}
                    </span>
                  ))}
                </div>
              )}

              <div className="play-card-meta">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <ClockIcon size={13} /> {formatDuration(r.durationSec)}
                </span>
                {r.sectionCount > 0 && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <FolderIcon size={13} /> {r.sectionCount}
                  </span>
                )}
                <span>{r.intervalCount} {t('Manage.IntervalCount')}</span>
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-glow btn-sm"
                  onClick={() => navigate(`/playback/com:${r.id}`)}
                >
                  <PlayIcon size={14} />
                  <span>{t('PlayToday.Start')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleOpenPreview(r)}
                >
                  <EyeIcon size={14} />
                  <span>{t('Lib.Preview') || 'Details'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={cloningId === r.id}
                  onClick={() => handleClone(r)}
                >
                  <CopyIcon size={14} />
                  <span>{cloningId === r.id ? '...' : (t('Lib.CloneCustomize') || 'Clone & Edit')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewItem && (
        <Modal
          title={previewItem.title}
          subtitle={`@${previewItem.authorHandle || 'athlete'} · ${formatDuration(previewItem.durationSec)} · ❤️ ${previewItem.likesCount || 0}`}
          size="md"
          onClose={() => setPreviewItem(null)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: 8 }}>
              {!previewItem.isMine ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  style={{ color: 'var(--text-3)' }}
                  onClick={() => handleReport(previewItem)}
                >
                  🚩 {t('Community.Report') || 'Report'}
                </button>
              ) : <span />}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => handleClone(previewItem)}>
                  <CopyIcon size={14} />
                  <span>{t('Lib.CloneCustomize') || 'Clone & Edit'}</span>
                </button>
                <button type="button" className="btn btn-glow btn-sm" onClick={() => navigate(`/playback/com:${previewItem.id}`)}>
                  <PlayIcon size={14} />
                  <span>{t('PlayToday.Start')}</span>
                </button>
              </div>
            </div>
          }
        >
          <div className="modal-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            {previewItem.description && (
              <p style={{ color: 'var(--text-2)', marginBottom: 12 }}>{previewItem.description}</p>
            )}
            {previewLoading ? (
              <div className="skeleton skeleton-row" />
            ) : previewItem.snapshot ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {flattenRoutineItems(previewItem.snapshot).slice(0, 24).map((iv, idx) => (
                  <div key={iv.id + idx} className="routine-row" style={{ padding: '8px 12px' }}>
                    <span style={{ fontWeight: 600, fontSize: '.85rem' }}>
                      {idx + 1}. {iv.description || iv.type}
                    </span>
                    <span style={{ fontSize: '.82rem', color: 'var(--primary-text)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      {iv.completionMode === 'manual' ? '✋' : iv.unit === 'minutes' ? `${iv.duration}m` : `${iv.duration}s`}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </Modal>
      )}
    </div>
  );
}
