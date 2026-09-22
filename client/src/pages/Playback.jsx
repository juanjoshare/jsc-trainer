import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { getRoutine, createSession } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { playIntervalChange, playComplete } from '../sounds';
import { flattenRoutineItems, intervalToSeconds, formatTimeMMSS, formatDuration } from '../utils/routineCalculations';

const STATUS = { IDLE: 'idle', RUNNING: 'running', PAUSED: 'paused', DONE: 'done' };

export default function Playback() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { config, t } = useConfig();

  // Build a lookup map from config interval types
  const typeMap = {};
  (config?.intervalTypes || []).forEach((it) => {
    typeMap[it.value] = it;
  });

  const resolveType = (typeValue) => {
    const def = typeMap[typeValue];
    return {
      label: def?.label || typeValue?.charAt(0).toUpperCase() + typeValue?.slice(1) || '—',
      color: def?.color || 'var(--text-2)'
    };
  };

  const [routine, setRoutine] = useState(null);
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState(STATUS.IDLE);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [elapsedTotal, setElapsedTotal] = useState(0);

  // Lightbox modal state for enlarged image
  const [activeLightboxImg, setActiveLightboxImg] = useState(null);

  // Visual flash state
  const [flash, setFlash] = useState(null); // null | { color, label }
  const flashTimerRef = useRef(null);

  const timerRef = useRef(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const currentIdxRef = useRef(currentIdx);
  currentIdxRef.current = currentIdx;
  const remainingRef = useRef(remaining);
  remainingRef.current = remaining;
  const queueRef = useRef(queue);
  queueRef.current = queue;

  // Show a visual flash for 2 seconds
  const showFlash = useCallback((color, customLabel) => {
    clearTimeout(flashTimerRef.current);
    setFlash({ color: color || 'var(--primary)', label: customLabel });
    flashTimerRef.current = setTimeout(() => setFlash(null), 2000);
  }, []);

  // Load
  useEffect(() => {
    getRoutine(id)
      .then((r) => {
        setRoutine(r);
        const flat = flattenRoutineItems(r);
        setQueue(flat);
        if (flat.length > 0) {
          setRemaining(intervalToSeconds(flat[0]));
        }
      })
      .catch(() => navigate('/play-today'))
      .finally(() => setLoading(false));
    return () => {
      clearInterval(timerRef.current);
      clearTimeout(flashTimerRef.current);
    };
  }, [id, navigate]);

  // Tick engine
  const tick = useCallback(() => {
    if (statusRef.current !== STATUS.RUNNING || !routine || queueRef.current.length === 0) return;

    setElapsedTotal((p) => p + 1);

    const newRemaining = remainingRef.current - 1;
    if (newRemaining <= 0) {
      // Advance
      const nextIdx = currentIdxRef.current + 1;
      const currentQueue = queueRef.current;

      if (nextIdx >= currentQueue.length) {
        // Done!
        clearInterval(timerRef.current);
        setStatus(STATUS.DONE);
        setRemaining(0);

        // Save the session!
        createSession({
          routineId: routine.id,
          routineName: routine.name,
          activity: routine.activity,
          totalDurationSec: elapsedTotal + 1,
          intervalCount: currentQueue.length
        }).catch((err) => console.error('Failed to save session:', err));

        playComplete();
        clearTimeout(flashTimerRef.current);
        setFlash({ color: 'var(--primary)', label: '🏆 ROUTINE COMPLETE!' });
        flashTimerRef.current = setTimeout(() => setFlash(null), 2500);
        return;
      }

      // Move to next interval
      const prevInterval = currentQueue[currentIdxRef.current];
      const nextInterval = currentQueue[nextIdx];
      setCurrentIdx(nextIdx);
      currentIdxRef.current = nextIdx;
      const nextDur = intervalToSeconds(nextInterval);
      setRemaining(nextDur);
      remainingRef.current = nextDur;

      playIntervalChange();
      const resolved = resolveType(nextInterval.type);

      // If transitioning to a new section, highlight section
      if (nextInterval.inSection && (!prevInterval?.inSection || prevInterval?.sectionId !== nextInterval.sectionId)) {
        const secLabel = nextInterval.sectionBreadcrumbText || nextInterval.sectionName;
        showFlash(resolved.color, `⚡ ${secLabel.toUpperCase()}: ${resolved.label.toUpperCase()}`);
      } else {
        showFlash(resolved.color, `NEXT: ${resolved.label.toUpperCase()}`);
      }
    } else {
      setRemaining(newRemaining);
      remainingRef.current = newRemaining;
    }
  }, [routine, showFlash, elapsedTotal]);

  const startTimer = useCallback(() => {
    clearInterval(timerRef.current);
    timerRef.current = setInterval(tick, 1000);
  }, [tick]);

  // Controls
  const handleStart = () => {
    if (!queue.length) return;
    setStatus(STATUS.RUNNING);
    statusRef.current = STATUS.RUNNING;
    const firstIv = queue[0];
    playIntervalChange();
    const resolved = resolveType(firstIv.type);
    if (firstIv.inSection) {
      const secLabel = firstIv.sectionBreadcrumbText || firstIv.sectionName;
      showFlash(resolved.color, `⚡ ${secLabel.toUpperCase()}: ${resolved.label.toUpperCase()}`);
    } else {
      showFlash(resolved.color, `GO: ${resolved.label.toUpperCase()}`);
    }
    startTimer();
  };

  const handlePause = () => {
    setStatus(STATUS.PAUSED);
    statusRef.current = STATUS.PAUSED;
    clearInterval(timerRef.current);
  };

  const handleResume = () => {
    setStatus(STATUS.RUNNING);
    statusRef.current = STATUS.RUNNING;
    startTimer();
  };

  const handleStop = () => {
    clearInterval(timerRef.current);
    clearTimeout(flashTimerRef.current);
    setFlash(null);
    setStatus(STATUS.IDLE);
    statusRef.current = STATUS.IDLE;
    setCurrentIdx(0);
    currentIdxRef.current = 0;
    setElapsedTotal(0);
    if (queue.length) {
      const d = intervalToSeconds(queue[0]);
      setRemaining(d);
      remainingRef.current = d;
    }
  };

  const handleRestart = () => {
    handleStop();
    setTimeout(() => handleStart(), 50);
  };

  // Keyboard shortcut for lightbox
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && activeLightboxImg) {
        setActiveLightboxImg(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeLightboxImg]);

  // Cleanup
  useEffect(() => () => {
    clearInterval(timerRef.current);
    clearTimeout(flashTimerRef.current);
  }, []);

  if (loading) {
    return (
      <div className="playback-container">
        <p style={{ color: 'var(--text-2)' }}>{t('Playback.Preparing')}</p>
      </div>
    );
  }

  if (!routine || queue.length === 0) return null;

  const current = queue[currentIdx];
  const currentDuration = current ? intervalToSeconds(current) : 1;
  const currentResolved = current ? resolveType(current.type) : { label: '—', color: 'var(--text-2)' };
  const currentImages = Array.isArray(current?.images) ? current.images : [];

  // Total Routine Duration
  const totalRoutineSec = queue.reduce((s, iv) => s + intervalToSeconds(iv), 0);

  // Overall Progress
  const elapsedPriorIntervals = queue.slice(0, currentIdx).reduce((s, iv) => s + intervalToSeconds(iv), 0);
  const overallElapsedSec = elapsedPriorIntervals + (currentDuration - remaining);
  const overallPct = totalRoutineSec > 0 ? Math.min(100, Math.round((overallElapsedSec / totalRoutineSec) * 100)) : 0;

  // Interval Progress
  const intervalPct = currentDuration > 0 ? Math.round(((currentDuration - remaining) / currentDuration) * 100) : 0;

  // Section Calculations (if current is in a section)
  let sectionElapsedSec = 0;
  let sectionTotalSec = 0;
  let sectionPct = 0;
  if (current?.inSection && current.sectionId) {
    const sectionIntervals = queue.filter((iv) => iv.sectionId === current.sectionId);
    sectionTotalSec = sectionIntervals.reduce((s, iv) => s + intervalToSeconds(iv), 0);
    const priorSectionIntervals = queue
      .slice(0, currentIdx)
      .filter((iv) => iv.sectionId === current.sectionId);
    const priorSecElapsed = priorSectionIntervals.reduce((s, iv) => s + intervalToSeconds(iv), 0);
    sectionElapsedSec = priorSecElapsed + (currentDuration - remaining);
    sectionPct = sectionTotalSec > 0 ? Math.min(100, Math.round((sectionElapsedSec / sectionTotalSec) * 100)) : 0;
  }

  // DONE state
  if (status === STATUS.DONE) {
    return (
      <div className="playback-container">
        <div className="complete-card">
          <div className="complete-emoji">🏆</div>
          <h2 className="complete-title">{t('Playback.Complete')}</h2>
          <p className="complete-sub">
            You finished <strong>{routine.name}</strong> in {formatTimeMMSS(elapsedTotal)}.
          </p>
          <p className="complete-sub" style={{ fontSize: '1.8rem', marginBottom: 12 }}>
            🎉 {t('Playback.GreatJob')} 🎉
          </p>
          <div className="complete-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={handleRestart}>
              🔁 Do it Again
            </button>
            <Link to="/play-today" className="btn btn-ghost btn-lg">
              {t('Playback.BackToMenu')}
            </Link>
            <Link to="/" className="btn btn-ghost btn-lg">
              {t('Nav.Home')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="playback-container">
      {/* Visual flash overlay */}
      {flash && (
        <div className="flash-overlay" style={{ background: `${flash.color}30` }}>
          <div className="flash-content">
            <span className="flash-label">{flash.label}</span>
          </div>
        </div>
      )}

      {/* Lightbox Modal for enlarged image viewing */}
      {activeLightboxImg && (
        <div className="lightbox-overlay" onClick={() => setActiveLightboxImg(null)}>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="lightbox-close"
              onClick={() => setActiveLightboxImg(null)}
              title="Close (Esc)"
            >
              ✕
            </button>
            <img
              src={activeLightboxImg.dataUrl}
              alt={activeLightboxImg.name || 'Enlarged exercise preview'}
              className="lightbox-image"
            />
            {activeLightboxImg.name && (
              <div className="lightbox-caption">{activeLightboxImg.name}</div>
            )}
          </div>
        </div>
      )}

      <div className="playback-card dynamic" style={{ '--interval-color': currentResolved.color }}>
        <div className="playback-routine-name">{routine.name}</div>
        {routine.description && (
          <div style={{ fontSize: '.85rem', color: 'var(--text-3)', marginBottom: '16px', lineHeight: 1.4 }}>
            {routine.description}
          </div>
        )}

        {/* Multi-Level Section Breadcrumbs Banner */}
        {current?.inSection && (
          <div className="playback-section-banner">
            <span className="playback-section-tag">
              📁 {current.sectionBreadcrumbText || current.sectionName}
            </span>
            {current.sectionIntervalIndex != null && current.sectionIntervalTotal != null && (
              <span className="playback-section-step">
                ({current.sectionIntervalIndex + 1}/{current.sectionIntervalTotal})
              </span>
            )}
            <span className="playback-section-sub">
              · {formatTimeMMSS(Math.max(0, sectionTotalSec - sectionElapsedSec))} {t('Playback.SectionRemaining')}
            </span>
          </div>
        )}

        <div className="playback-type-badge">
          <span
            className="type-badge dynamic"
            style={{
              '--interval-color': currentResolved.color,
              '--interval-color-alpha': `${currentResolved.color}26`,
              fontSize: '.9rem',
              padding: '5px 16px'
            }}
          >
            {currentResolved.label}
          </span>
        </div>

        <div className="playback-desc">{current?.description || '—'}</div>

        {/* Interactive Interval Images Grid (1 to 5 images) */}
        {currentImages.length > 0 && (
          <div className="playback-media-container">
            {currentImages.length === 1 ? (
              <div
                className="playback-hero-image-wrap"
                onClick={() => setActiveLightboxImg(currentImages[0])}
                title="Click to view full size"
              >
                <img
                  src={currentImages[0].dataUrl}
                  alt={currentImages[0].name || 'Exercise preview'}
                  className="playback-hero-img"
                />
                <span className="playback-zoom-indicator">🔍 Click to zoom</span>
              </div>
            ) : (
              <div className={`playback-image-grid count-${currentImages.length}`}>
                {currentImages.map((img, idx) => (
                  <div
                    key={img.id || idx}
                    className="playback-grid-thumb-card"
                    onClick={() => setActiveLightboxImg(img)}
                    title="Click to view full size"
                  >
                    <img src={img.dataUrl} alt={img.name || `Photo ${idx + 1}`} className="playback-grid-thumb-img" />
                    <span className="playback-grid-zoom-icon">🔍</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="playback-timer dynamic" style={{ '--interval-color': currentResolved.color }}>
          {formatTimeMMSS(remaining)}
        </div>
        <div className="playback-timer-label">
          {status === STATUS.PAUSED ? t('Playback.Pause') : status === STATUS.IDLE ? t('Playback.Ready') : 'Remaining'}
        </div>

        {/* Interval progress */}
        <div className="progress-section">
          <div className="progress-label">
            <span>{t('Playback.CurrentInterval')}</span>
            <span>{intervalPct}%</span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill dynamic"
              style={{ width: `${intervalPct}%`, '--interval-color': currentResolved.color }}
            />
          </div>
        </div>

        {/* Section progress (if within section) */}
        {current?.inSection && (
          <div className="progress-section">
            <div className="progress-label">
              <span>{t('Playback.SectionProgress')} ({current.sectionName})</span>
              <span>{sectionPct}%</span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill section-fill"
                style={{ width: `${sectionPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Overall progress */}
        <div className="progress-section">
          <div className="progress-label">
            <span>
              {t('Playback.Overall')} ({currentIdx + 1}/{queue.length})
            </span>
            <span>{overallPct}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill overall" style={{ width: `${overallPct}%` }} />
          </div>
        </div>

        <div className="playback-info">
          {t('Playback.Total')}: {formatDuration(totalRoutineSec)} · {t('Playback.Elapsed')}: {formatTimeMMSS(elapsedTotal)}
        </div>

        <div className="playback-controls">
          {status === STATUS.IDLE && (
            <button type="button" className="btn btn-glow btn-lg" onClick={handleStart}>
              ▶ {t('Playback.Start')}
            </button>
          )}
          {status === STATUS.RUNNING && (
            <>
              <button type="button" className="btn btn-ghost btn-lg" onClick={handlePause}>
                ⏸ {t('Playback.Pause')}
              </button>
              <button type="button" className="btn btn-danger btn-lg" onClick={handleStop}>
                ⏹ Stop
              </button>
            </>
          )}
          {status === STATUS.PAUSED && (
            <>
              <button type="button" className="btn btn-glow btn-lg" onClick={handleResume}>
                ▶ {t('Playback.Resume')}
              </button>
              <button type="button" className="btn btn-danger btn-lg" onClick={handleStop}>
                ⏹ Stop
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
