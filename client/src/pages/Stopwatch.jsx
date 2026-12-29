import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import { createSession, updateSession, getSessions } from '../api';
import {
  STOPWATCH_STATUS,
  createStopwatchState,
  startStopwatch,
  pauseStopwatch,
  resumeStopwatch,
  recordStopwatchLap,
  finishStopwatch,
  getStopwatchElapsedMs,
  formatStopwatchClock,
  getActivityEmoji
} from '../utils/stopwatchEngine';
import { computeSessionCelebration } from '../utils/sessionProgression';
import { buildAchievementCardModel } from '../utils/socialCommunity';
import { shareOrDownloadAchievementCard } from '../utils/achievementCardCanvas';
import { playIntervalChange, playComplete, playCountdownTick } from '../sounds';
import { requestWakeLock, releaseWakeLock } from '../utils/wakeLockAndMedia';
import { adsService } from '../services/adsService';
import { trackProductEvent, ANALYTICS_EVENTS } from '../services/analyticsService';
import Modal from '../components/Modal';
import {
  PlayIcon,
  PauseIcon,
  SquareIcon,
  CheckIcon,
  PlusIcon,
  ClockIcon,
  FlameIcon,
  TargetIcon,
  ChartIcon,
  TrophyIcon,
  RotateCcwIcon,
  ArrowLeftIcon,
  VolumeIcon,
  VolumeOffIcon
} from '../components/Icons';

const LAST_ACTIVITY_STORAGE_KEY = 'rt_last_stopwatch_activity';

export default function Stopwatch({ showToast }) {
  const { config, saveConfig, t } = useConfig();
  const navigate = useNavigate();

  const activities = useMemo(() => {
    const list = Array.isArray(config?.activities) ? config.activities : [];
    return list.map((a) =>
      typeof a === 'string'
        ? { id: a.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, ''), name: a }
        : a
    );
  }, [config?.activities]);

  const [selectedActivityId, setSelectedActivityId] = useState(() => {
    try {
      const saved = localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return '';
  });

  useEffect(() => {
    if (!activities.length) return;
    const exists = activities.some((a) => a.id === selectedActivityId);
    if (!exists) {
      setSelectedActivityId(activities[0].id);
    }
  }, [activities, selectedActivityId]);

  const selectedActivity = useMemo(
    () => activities.find((a) => a.id === selectedActivityId) || activities[0] || { id: 'general', name: 'General' },
    [activities, selectedActivityId]
  );

  const [customTitle, setCustomTitle] = useState('');
  const [addingActivity, setAddingActivity] = useState(false);
  const [newActivityName, setNewActivityName] = useState('');
  const [muted, setMuted] = useState(false);

  const [swState, setSwState] = useState(() => createStopwatchState());
  const swRef = useRef(swState);
  swRef.current = swState;

  const [displayMs, setDisplayMs] = useState(0);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [savedSessionId, setSavedSessionId] = useState(null);
  const [sessionNotes, setSessionNotes] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [celebration, setCelebration] = useState(null);
  const [sharingCard, setSharingCard] = useState(false);

  const isRunning = swState.status === STOPWATCH_STATUS.RUNNING;
  const isPaused = swState.status === STOPWATCH_STATUS.PAUSED;
  const isActive = isRunning || isPaused;
  const isDone = swState.status === STOPWATCH_STATUS.DONE;

  const effectiveSoundVol = muted || config?.soundEnabled === false ? 0 : config?.soundVolume ?? 0.8;

  // Enforce strict zero-ads policy on stopwatch route
  useEffect(() => {
    adsService.syncRouteAndWorkoutState('/stopwatch', true);
    return () => {
      adsService.syncRouteAndWorkoutState('/', false);
      releaseWakeLock();
    };
  }, []);

  // Live 100ms clock updater (drift-free timestamp math)
  useEffect(() => {
    if (!isRunning) {
      setDisplayMs(getStopwatchElapsedMs(swRef.current, Date.now()));
      return undefined;
    }
    const tick = () => {
      setDisplayMs(getStopwatchElapsedMs(swRef.current, Date.now()));
    };
    tick();
    const id = setInterval(tick, 100);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        tick();
        if (config?.keepAwake !== false) requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isRunning, config?.keepAwake]);

  const handleSelectActivity = (actId) => {
    setSelectedActivityId(actId);
    try {
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, actId);
    } catch {
      // ignore
    }
  };

  const handleAddNewActivity = async (e) => {
    e.preventDefault();
    const clean = newActivityName.trim();
    if (!clean) return;
    const genId = clean.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '') || `act_${Date.now().toString(36)}`;
    const existing = activities.find((a) => a.id === genId || a.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      handleSelectActivity(existing.id);
      setNewActivityName('');
      setAddingActivity(false);
      return;
    }
    const nextActivities = [...activities, { id: genId, name: clean }];
    const ok = await saveConfig({ activities: nextActivities });
    if (ok) {
      handleSelectActivity(genId);
      setNewActivityName('');
      setAddingActivity(false);
      if (showToast) showToast(t('Stopwatch.ActivityAdded') || `"${clean}" added!`, 'success');
    }
  };

  const handleStart = useCallback(() => {
    const now = Date.now();
    const initial = startStopwatch(
      createStopwatchState({
        activityId: selectedActivity.id,
        activityName: selectedActivity.name
      }),
      now
    );
    swRef.current = initial;
    setSwState(initial);
    setDisplayMs(0);
    setSavedSessionId(null);
    setSessionNotes('');
    setNotesSaved(false);
    setCelebration(null);
    if (config?.keepAwake !== false) requestWakeLock();
    if (effectiveSoundVol > 0) playIntervalChange('bell', effectiveSoundVol);
    trackProductEvent(ANALYTICS_EVENTS.ROUTINE_STARTED, {
      category: selectedActivity.id || 'stopwatch',
      difficulty: 'custom',
      intervalCount: 1
    });
  }, [selectedActivity, config?.keepAwake, effectiveSoundVol]);

  const handlePause = useCallback(() => {
    const next = pauseStopwatch(swRef.current, Date.now());
    swRef.current = next;
    setSwState(next);
    setDisplayMs(next.accumulatedMs);
    releaseWakeLock();
  }, []);

  const handleResume = useCallback(() => {
    const next = resumeStopwatch(swRef.current, Date.now());
    swRef.current = next;
    setSwState(next);
    if (config?.keepAwake !== false) requestWakeLock();
  }, [config?.keepAwake]);

  const handleLap = useCallback(() => {
    const next = recordStopwatchLap(swRef.current, Date.now());
    swRef.current = next;
    setSwState(next);
    if (effectiveSoundVol > 0) playCountdownTick(effectiveSoundVol, false);
  }, [effectiveSoundVol]);

  const handleFinishAndSave = useCallback(() => {
    const now = Date.now();
    const finished = finishStopwatch(swRef.current, now);
    swRef.current = finished;
    setSwState(finished);
    setDisplayMs(finished.accumulatedMs);
    setShowExitConfirm(false);
    releaseWakeLock();

    if (effectiveSoundVol > 0) playComplete(effectiveSoundVol);

    const totalSec = Math.max(1, Math.round(finished.accumulatedMs / 1000));
    const completedAt = new Date(now).toISOString();
    const title = customTitle.trim() || finished.activityName || selectedActivity.name;
    const lapSummary =
      finished.laps.length > 0
        ? finished.laps
            .map((l) => `#${l.index} ${formatStopwatchClock(l.totalMs)} (+${formatStopwatchClock(l.splitMs)})`)
            .join(' · ')
        : '';

    const sessionPayload = {
      routineId: null,
      routineName: title,
      activity: finished.activityId || selectedActivity.id,
      sessionType: 'stopwatch',
      startedAt: finished.sessionStartedAtIso || completedAt,
      completedAt,
      totalDurationSec: totalSec,
      plannedDurationSec: totalSec,
      intervalCount: Math.max(1, finished.laps.length),
      completedIntervals: Math.max(1, finished.laps.length),
      skippedIntervals: 0,
      completedBlocks: 0,
      status: 'completed',
      notes: lapSummary
    };

    trackProductEvent(ANALYTICS_EVENTS.ROUTINE_COMPLETED, {
      category: sessionPayload.activity || 'stopwatch',
      difficulty: 'custom',
      durationSec: totalSec
    });
    adsService.recordCompletedWorkoutTransition();

    getSessions(null, null)
      .catch(() => [])
      .then((priorSessions) => {
        setCelebration(
          computeSessionCelebration({
            previousSessions: priorSessions,
            currentSession: { ...sessionPayload, id: '__pending__' },
            config
          })
        );
        return createSession(sessionPayload).then((saved) => {
          if (saved?.id) setSavedSessionId(saved.id);
          trackProductEvent(ANALYTICS_EVENTS.SESSION_SAVED, { status: 'completed', durationSec: totalSec });
          setCelebration(
            computeSessionCelebration({
              previousSessions: priorSessions,
              currentSession: saved || sessionPayload,
              config
            })
          );
        });
      })
      .catch((err) => console.error('Failed to save stopwatch session:', err));
  }, [customTitle, selectedActivity, effectiveSoundVol, config]);

  const handleReset = () => {
    releaseWakeLock();
    const fresh = createStopwatchState({
      activityId: selectedActivity.id,
      activityName: selectedActivity.name
    });
    swRef.current = fresh;
    setSwState(fresh);
    setDisplayMs(0);
    setShowExitConfirm(false);
    setSavedSessionId(null);
    setSessionNotes('');
    setNotesSaved(false);
    setCelebration(null);
  };

  const handleSaveNotes = async () => {
    if (!savedSessionId) return;
    try {
      const lapSummary =
        swState.laps.length > 0
          ? swState.laps
              .map((l) => `#${l.index} ${formatStopwatchClock(l.totalMs)} (+${formatStopwatchClock(l.splitMs)})`)
              .join(' · ')
          : '';
      const combined = [sessionNotes.trim(), lapSummary].filter(Boolean).join('\n');
      await updateSession(savedSessionId, { notes: combined });
      setNotesSaved(true);
    } catch {
      // ignore
    }
  };

  // Keyboard shortcuts while stopwatch is active
  useEffect(() => {
    if (!isActive) return undefined;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (swRef.current.status === STOPWATCH_STATUS.RUNNING) handlePause();
        else if (swRef.current.status === STOPWATCH_STATUS.PAUSED) handleResume();
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        handleLap();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isActive, handlePause, handleResume, handleLap]);

  // DONE VIEW — Peak-End Victory Card
  if (isDone) {
    const finalSec = Math.max(1, Math.round(displayMs / 1000));
    const displayName = customTitle.trim() || swState.activityName || selectedActivity.name;
    return (
      <div className="page-container" style={{ display: 'flex', justifyContent: 'center', paddingTop: 24 }}>
        <div className="complete-card" style={{ maxWidth: 560, width: '100%' }}>
          <div className="complete-emoji" aria-hidden="true">
            {getActivityEmoji(swState.activityId || swState.activityName)}
          </div>
          {celebration?.weekGoalReachedJustNow && (
            <div className="victory-badge">
              <TrophyIcon size={15} />
              <span>
                {t('Victory.Headline_weekly_goal_reached', {
                  done: celebration.weekSessions,
                  goal: celebration.weeklySessionGoal
                })}
              </span>
            </div>
          )}
          <h2 className="complete-title">{t('Stopwatch.SavedTitle') || 'Activity Tracked!'}</h2>
          <p className="complete-sub" style={{ marginBottom: 16 }}>
            <strong>{displayName}</strong> · ⏱️ {t('Stopwatch.Badge') || 'Stopwatch'}
          </p>

          {celebration && (
            <div className="victory-progress-strip">
              <div className="victory-strip-item">
                <div className="victory-strip-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <FlameIcon size={16} style={{ color: '#f59e0b' }} />
                    <span>{t('Victory.StreakLabel') || 'Current streak'}</span>
                  </span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{celebration.currentStreak}d</strong>
                </div>
                <div style={{ fontSize: '.76rem', color: 'var(--text-3)', textAlign: 'left' }}>
                  {t('Victory.BestStreak', { days: celebration.bestStreak }) || `Best: ${celebration.bestStreak}d`}
                </div>
              </div>
              <div className="victory-strip-item">
                <div className="victory-strip-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <TargetIcon size={16} style={{ color: 'var(--primary-text)' }} />
                    <span>{t('Victory.WeeklyGoal') || 'Weekly goal'}</span>
                  </span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {celebration.weekSessions}/{celebration.weeklySessionGoal}
                  </strong>
                </div>
                <div className="progress-track" style={{ height: 7, marginTop: 6 }}>
                  <div className="progress-fill overall" style={{ width: `${celebration.weekGoalPct}%` }} />
                </div>
              </div>
            </div>
          )}

          <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, margin: '14px 0' }}>
            <div className="stat-card" style={{ padding: 12 }}>
              <div className="stat-value" style={{ fontSize: '1.45rem', fontVariantNumeric: 'tabular-nums' }}>
                {formatStopwatchClock(finalSec * 1000)}
              </div>
              <div className="stat-label">{t('Playback.Elapsed') || 'Duration'}</div>
            </div>
            <div className="stat-card" style={{ padding: 12 }}>
              <div className="stat-value" style={{ fontSize: '1.45rem', fontVariantNumeric: 'tabular-nums' }}>
                {swState.laps.length}
              </div>
              <div className="stat-label">{t('Stopwatch.LapsLabel') || 'Laps'}</div>
            </div>
          </div>

          <div className="form-group" style={{ textAlign: 'left', marginBottom: 16 }}>
            <label className="form-label" htmlFor="sw-notes">{t('Playback.SessionNotes') || 'Session Notes (Optional)'}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="sw-notes"
                type="text"
                className="form-input"
                value={sessionNotes}
                onChange={(e) => {
                  setSessionNotes(e.target.value);
                  setNotesSaved(false);
                }}
                placeholder={t('Playback.SessionNotesPlaceholder') || 'How did this session feel?'}
              />
              {savedSessionId && (
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveNotes}>
                  {notesSaved ? '✓' : (t('CreateEdit.SaveRoutine') || 'Save')}
                </button>
              )}
            </div>
          </div>

          <div className="complete-actions">
            <button
              type="button"
              className="btn btn-glow btn-lg"
              disabled={sharingCard}
              onClick={async () => {
                setSharingCard(true);
                try {
                  const cardModel = buildAchievementCardModel({
                    title: displayName,
                    durationSec: finalSec,
                    streakDays: celebration?.currentStreak || 0,
                    weekSessions: celebration?.weekSessions || 0,
                    weekGoal: celebration?.weeklySessionGoal || 3,
                    lapsCount: swState.laps.length,
                    isStopwatch: true,
                    lang: config?.language || 'en'
                  });
                  await shareOrDownloadAchievementCard(cardModel, { theme: config?.theme || 'obsidian' });
                } catch {
                  // ignore
                } finally {
                  setSharingCard(false);
                }
              }}
            >
              <span>📸 {sharingCard ? '...' : (t('Achievement.ShareBtn') || 'Share Achievement')}</span>
            </button>
            <button type="button" className="btn btn-primary btn-lg" onClick={handleReset}>
              <RotateCcwIcon size={17} />
              <span>{t('Stopwatch.NewSession') || 'New Stopwatch'}</span>
            </button>
            <Link to="/tracking" className="btn btn-secondary btn-lg">
              <ChartIcon size={17} />
              <span>{t('Victory.ViewProgress') || 'View Progress'}</span>
            </Link>
            <Link to="/" className="btn btn-ghost btn-lg">
              {t('Nav.Home')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ACTIVE RUNNING / PAUSED VIEW
  if (isActive) {
    return (
      <div className="page-container" style={{ maxWidth: 680 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 10 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowExitConfirm(true)}
          >
            <ArrowLeftIcon size={16} />
            <span>{t('Playback.Exit') || 'Exit'}</span>
          </button>

          <span className="victory-badge" style={{ marginBottom: 0 }}>
            <span>{getActivityEmoji(swState.activityId || swState.activityName)}</span>
            <span>{customTitle.trim() || swState.activityName}</span>
          </span>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? (t('Playback.Unmute') || 'Unmute') : (t('Playback.Mute') || 'Mute')}
          >
            {muted ? <VolumeOffIcon size={18} /> : <VolumeIcon size={18} />}
          </button>
        </div>

        <div className="card" style={{ textAlign: 'center', padding: '36px 24px', marginBottom: 18 }}>
          <div
            className="playback-timer dynamic"
            style={{
              '--interval-color': isPaused ? '#f59e0b' : 'var(--primary)',
              fontSize: 'clamp(3.6rem, 12vw, 6rem)',
              fontVariantNumeric: 'tabular-nums'
            }}
          >
            {formatStopwatchClock(displayMs)}
          </div>
          <div className="playback-timer-label" style={{ marginBottom: 24 }}>
            {isPaused ? (t('Playback.Pause') || 'Paused') : (t('Stopwatch.Running') || 'Tracking activity time')}
          </div>

          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            {isRunning ? (
              <button type="button" className="btn btn-secondary btn-lg" onClick={handlePause} style={{ minWidth: 140 }}>
                <PauseIcon size={18} />
                <span>{t('Playback.Pause') || 'Pause'}</span>
              </button>
            ) : (
              <button type="button" className="btn btn-glow btn-lg" onClick={handleResume} style={{ minWidth: 140 }}>
                <PlayIcon size={18} />
                <span>{t('Playback.Resume') || 'Resume'}</span>
              </button>
            )}

            <button type="button" className="btn btn-ghost btn-lg" onClick={handleLap}>
              <ClockIcon size={18} />
              <span>{t('Stopwatch.LapBtn') || 'Lap'}</span>
            </button>

            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={handleFinishAndSave}
              style={{
                background: 'linear-gradient(135deg, #10b981, #059669)',
                borderColor: 'transparent',
                minWidth: 170
              }}
            >
              <CheckIcon size={18} />
              <span>{t('Stopwatch.FinishSave') || 'Finish & Save'}</span>
            </button>
          </div>
        </div>

        {swState.laps.length > 0 && (
          <div className="card">
            <h3 style={{ fontSize: '.96rem', marginBottom: 10 }}>
              {t('Stopwatch.LapsLabel') || 'Laps'} ({swState.laps.length})
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[...swState.laps].reverse().map((lap) => (
                <div key={lap.index} className="victory-bpm-row">
                  <span style={{ fontWeight: 700, color: 'var(--primary-text)' }}>
                    #{lap.index}
                  </span>
                  <span style={{ fontSize: '.82rem', color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>
                    +{formatStopwatchClock(lap.splitMs)}
                  </span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatStopwatchClock(lap.totalMs)}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {showExitConfirm && (
          <Modal
            title={t('Stopwatch.ExitTitle') || 'Stop stopwatch?'}
            size="sm"
            onClose={() => setShowExitConfirm(false)}
            closeLabel={t('Common.Close') || 'Close'}
            footer={
              <>
                <button type="button" className="btn btn-ghost" onClick={() => setShowExitConfirm(false)}>
                  {t('Playback.KeepTraining') || 'Keep going'}
                </button>
                <button type="button" className="btn btn-danger" onClick={handleReset}>
                  {t('Playback.DiscardSession') || 'Discard'}
                </button>
                <button type="button" className="btn btn-primary" onClick={handleFinishAndSave}>
                  <CheckIcon size={15} />
                  <span>{t('Stopwatch.FinishSave') || 'Finish & Save'}</span>
                </button>
              </>
            }
          >
            <div className="modal-body">
              <p className="confirm-text">
                {t('Stopwatch.ExitBody') || 'Save this tracked activity to your statistics or discard it?'}
              </p>
            </div>
          </Modal>
        )}
      </div>
    );
  }

  // IDLE VIEW — Tactile Activity Button Grid + 1-Tap Start
  return (
    <div className="page-container" style={{ maxWidth: 820 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <ClockIcon size={26} style={{ color: 'var(--primary-text)' }} />
            <span>{t('Stopwatch.Title') || 'Free Activity Stopwatch'}</span>
          </h1>
          <p className="page-subtitle">
            {t('Stopwatch.Subtitle') || 'Pick an activity, start the stopwatch, and track it directly in your stats & streaks.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => navigate('/play-today')}
        >
          <ArrowLeftIcon size={15} />
          <span>{t('Nav.Play') || 'Schedule'}</span>
        </button>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: '1.02rem', margin: 0 }}>
            {t('Stopwatch.PickActivity') || '1. Choose activity'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setAddingActivity((v) => !v)}
          >
            <PlusIcon size={14} />
            <span>{t('Config.AddActivity') || 'Add Activity'}</span>
          </button>
        </div>

        {addingActivity && (
          <form onSubmit={handleAddNewActivity} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <input
              type="text"
              className="form-input"
              value={newActivityName}
              maxLength={40}
              placeholder={t('Stopwatch.NewActivityPlaceholder') || 'e.g. Running, Piano, Yoga...'}
              onChange={(e) => setNewActivityName(e.target.value)}
              autoFocus
            />
            <button type="submit" className="btn btn-primary btn-sm">
              {t('IntervalModal.Add') || 'Add'}
            </button>
          </form>
        )}

        <div className="stopwatch-activity-grid" role="radiogroup" aria-label={t('Stopwatch.PickActivity') || 'Choose activity'}>
          {activities.map((act) => {
            const isSelected = selectedActivity.id === act.id;
            return (
              <button
                key={act.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`stopwatch-activity-btn${isSelected ? ' selected' : ''}`}
                onClick={() => handleSelectActivity(act.id)}
              >
                <span className="stopwatch-activity-emoji" aria-hidden="true">
                  {getActivityEmoji(act.id || act.name)}
                </span>
                <span className="stopwatch-activity-name">{act.name}</span>
                {isSelected && (
                  <span className="stopwatch-activity-check" aria-hidden="true">
                    <CheckIcon size={14} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" htmlFor="sw-custom-title">
            {t('Stopwatch.SessionTitleLabel') || '2. Optional session title'}
          </label>
          <input
            id="sw-custom-title"
            type="text"
            className="form-input"
            maxLength={80}
            value={customTitle}
            placeholder={`${selectedActivity.name} — ${t('Stopwatch.SessionTitlePlaceholder') || 'e.g. Free jam, Park run, Core...'}`}
            onChange={(e) => setCustomTitle(e.target.value)}
          />
        </div>

        <button
          type="button"
          className="btn btn-glow btn-lg"
          style={{ width: '100%', justifyContent: 'center', minHeight: 54, fontSize: '1.05rem' }}
          onClick={handleStart}
        >
          <PlayIcon size={20} />
          <span>
            {t('Stopwatch.StartBtn', { activity: selectedActivity.name }) || `Start Stopwatch · ${selectedActivity.name}`}
          </span>
        </button>
      </div>
    </div>
  );
}
