import React, { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getSessions, deleteSession } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import {
  computeTrackingAnalytics,
  buildMonthCalendarCells,
  toLocalDateKey
} from '../utils/trackingStats';
import {
  getProgressableRoutines,
  computeRoutineProgressionSeries
} from '../utils/sessionProgression';
import {
  buildSessionsExportPackage,
  exportSessionsToCSV,
  downloadTextFile
} from '../utils/routineTransfer';
import AdBanner from '../components/AdBanner';
import Modal from '../components/Modal';
import {
  DownloadIcon,
  DumbbellIcon,
  ClockIcon,
  ChartIcon,
  FlameIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EditIcon,
  CheckIcon,
  TrashIcon,
  CloseIcon,
  TargetIcon,
  TrendingUpIcon,
  CalendarIcon,
  TrophyIcon,
  ZapIcon,
  UsersIcon
} from '../components/Icons';

function formatDuration(sec) {
  if (!sec) return '0m';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m === 0 && sec > 0) return `${sec}s`;
  return `${m}m`;
}

const GOAL_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export default function Tracking({ showToast }) {
  const { t, config, saveConfig } = useConfig();
  const [searchParams, setSearchParams] = useSearchParams();
  const [allSessions, setAllSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const validPeriods = ['day', 'week', 'month', 'year', 'last7', 'global'];
  const rawPeriod = searchParams.get('period');
  const period = validPeriods.includes(rawPeriod) ? rawPeriod : 'global';
  const setPeriod = (nextPeriod) => {
    setSearchParams(nextPeriod === 'global' ? {} : { period: nextPeriod }, { replace: true });
  };
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDayKey, setSelectedDayKey] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [editingGoals, setEditingGoals] = useState(false);
  const [sessionGoal, setSessionGoal] = useState(config?.weeklySessionGoal ?? 3);
  const [minutesGoal, setMinutesGoal] = useState(config?.weeklyMinutesGoal ?? 90);
  const [daysGoal, setDaysGoal] = useState(config?.trainingDaysGoal || ['mon', 'wed', 'fri']);
  const [selectedProgKey, setSelectedProgKey] = useState('');

  useEffect(() => {
    setSessionGoal(config?.weeklySessionGoal ?? 3);
    setMinutesGoal(config?.weeklyMinutesGoal ?? 90);
    setDaysGoal(config?.trainingDaysGoal || ['mon', 'wed', 'fri']);
  }, [config]);

  useEffect(() => {
    setLoading(true);
    getSessions(null, null)
      .then(setAllSessions)
      .catch(() => showToast('Failed to load sessions', 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  const periodSessions = useMemo(() => {
    const now = new Date();
    let fromDate = null;
    if (period === 'day') {
      fromDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    } else if (period === 'week') {
      const day = now.getDay() || 7;
      fromDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (day - 1), 0, 0, 0, 0);
    } else if (period === 'month') {
      fromDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    } else if (period === 'year') {
      fromDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    } else if (period === 'last7') {
      fromDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7, 0, 0, 0, 0);
    }

    return allSessions.filter((s) => {
      if (selectedDayKey) {
        return toLocalDateKey(s.completedAt) === selectedDayKey;
      }
      if (!fromDate) return true;
      return new Date(s.completedAt) >= fromDate;
    });
  }, [allSessions, period, selectedDayKey]);

  const locale = config?.language === 'es' ? 'es-ES' : 'en-US';
  const analytics = useMemo(() => computeTrackingAnalytics(allSessions, new Date(), locale), [allSessions, locale]);
  const periodStats = useMemo(() => computeTrackingAnalytics(periodSessions, new Date(), locale), [periodSessions, locale]);

  const calendarCells = useMemo(
    () => buildMonthCalendarCells(calMonth.year, calMonth.month, allSessions),
    [calMonth, allSessions]
  );

  const progressableRoutines = useMemo(() => getProgressableRoutines(allSessions), [allSessions]);
  const activeProgKey = useMemo(() => {
    if (selectedProgKey && progressableRoutines.some((r) => r.key === selectedProgKey)) {
      return selectedProgKey;
    }
    return progressableRoutines[0]?.key || '';
  }, [selectedProgKey, progressableRoutines]);

  const progressionSeries = useMemo(
    () => computeRoutineProgressionSeries(allSessions, activeProgKey, 12),
    [allSessions, activeProgKey]
  );

  const groupedSessions = useMemo(() => {
    const groups = {};
    periodSessions.forEach((s) => {
      const date = new Date(s.completedAt).toLocaleDateString(locale, {
        weekday: 'long',
        month: 'long',
        day: 'numeric'
      });
      if (!groups[date]) groups[date] = [];
      groups[date].push(s);
    });
    return groups;
  }, [periodSessions, locale]);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId) return;
    try {
      await deleteSession(confirmDeleteId);
      setAllSessions((prev) => prev.filter((s) => s.id !== confirmDeleteId));
      showToast(t('Tracking.SessionDeleted'), 'success');
    } catch {
      showToast(t('Toast.ErrorGeneric'), 'error');
    } finally {
      setConfirmDeleteId(null);
    }
  };

  const handleSaveGoals = async () => {
    await saveConfig({
      weeklySessionGoal: Math.max(1, Number(sessionGoal) || 3),
      weeklyMinutesGoal: Math.max(5, Number(minutesGoal) || 90),
      trainingDaysGoal: daysGoal
    });
    setEditingGoals(false);
    showToast(t('Toast.SuccessRoutineUpdated'), 'success');
  };

  const toggleGoalDay = (d) => {
    setDaysGoal((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const shiftMonth = (delta) => {
    setCalMonth((prev) => {
      const dt = new Date(prev.year, prev.month + delta, 1);
      return { year: dt.getFullYear(), month: dt.getMonth() };
    });
  };

  const weekMinutes = Math.round(analytics.weekDurationSec / 60);
  const sessPct = Math.min(100, Math.round((analytics.weekSessions / Math.max(1, sessionGoal)) * 100));
  const minPct = Math.min(100, Math.round((weekMinutes / Math.max(1, minutesGoal)) * 100));
  const maxWeeklyBar = Math.max(1, ...analytics.weeklyEvolution.map((w) => w.minutes));
  const maxMonthlyBar = Math.max(1, ...analytics.monthlyEvolution.map((m) => m.minutes));

  const periods = [
    { id: 'day', label: t('Tracking.PeriodDay') },
    { id: 'week', label: t('Tracking.PeriodWeek') },
    { id: 'month', label: t('Tracking.PeriodMonth') },
    { id: 'year', label: t('Tracking.PeriodYear') },
    { id: 'last7', label: t('Tracking.PeriodLast7') },
    { id: 'global', label: t('Tracking.PeriodGlobal') }
  ];

  const monthTitle = new Date(calMonth.year, calMonth.month, 1).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric'
  });

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Tracking.Title')}</h1>
          <p className="page-subtitle">{t('Tracking.Subtitle')}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={allSessions.length === 0}
            onClick={() => downloadTextFile(JSON.stringify(buildSessionsExportPackage(allSessions), null, 2), 'jsctrainer_history.json')}
          >
            <DownloadIcon size={15} />
            <span>JSON</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={allSessions.length === 0}
            onClick={() => downloadTextFile(exportSessionsToCSV(allSessions), 'jsctrainer_history.csv', 'text/csv;charset=utf-8;')}
          >
            <DownloadIcon size={15} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Period Filter */}
      <div className="period-bar">
        {periods.map((p) => (
          <button
            key={p.id}
            className={`period-pill ${period === p.id && !selectedDayKey ? 'active' : ''}`}
            onClick={() => { setSelectedDayKey(null); setPeriod(p.id); }}
          >
            {p.label}
          </button>
        ))}
        {selectedDayKey && (
          <button type="button" className="period-pill active" onClick={() => setSelectedDayKey(null)}>
            <CalendarIcon size={14} />
            <span>{selectedDayKey}</span>
            <CloseIcon size={13} />
          </button>
        )}
      </div>

      {/* Stats Grid */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon" style={{ color: 'var(--success)' }}><DumbbellIcon size={24} /></div>
          <div className="stat-value">{periodStats.totalSessions}</div>
          <div className="stat-label">{t('Tracking.TotalSessions')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ color: 'var(--info)' }}><ClockIcon size={24} /></div>
          <div className="stat-value">{formatDuration(periodStats.totalDurationSec)}</div>
          <div className="stat-label">{t('Tracking.TotalTime')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ color: 'var(--primary-text)' }}><ChartIcon size={24} /></div>
          <div className="stat-value">{formatDuration(periodStats.avgDurationSec)}</div>
          <div className="stat-label">{t('Tracking.AvgDuration')}</div>
        </div>
        <div className="stat-card">
          {period !== 'global' && (
            <span
              className="section-level-badge"
              style={{ position: 'absolute', top: 10, right: 10, fontSize: '.66rem' }}
            >
              {t('Tracking.GlobalBadge') || 'All-time'}
            </span>
          )}
          <div className="stat-icon" style={{ color: 'var(--warn)' }}><FlameIcon size={24} /></div>
          <div className="stat-value">{analytics.currentStreak}</div>
          <div className="stat-label">{t('Tracking.Streak')} ({t('Tracking.BestStreak') || 'Best'}: {analytics.bestStreak})</div>
        </div>
      </div>

      {/* Weekly Goals Card */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ fontSize: '1.1rem', margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <TargetIcon size={18} style={{ color: 'var(--primary-text)' }} />
            <span>{t('Tracking.WeeklyGoals') || 'Weekly Goals'}</span>
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingGoals((e) => !e)}>
            {editingGoals ? (
              <span>{t('CreateEdit.Cancel')}</span>
            ) : (
              <>
                <EditIcon size={14} />
                <span>{t('Tracking.EditGoals') || 'Customize'}</span>
              </>
            )}
          </button>
        </div>

        {editingGoals ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-row">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="goal-sessions">{t('Tracking.SessionsPerWeek') || 'Sessions / week'}</label>
                <input id="goal-sessions" name="weeklySessionGoal" type="number" min={1} max={21} className="form-input" value={sessionGoal} onChange={(e) => setSessionGoal(e.target.value)} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="goal-minutes">{t('Tracking.MinutesPerWeek') || 'Minutes / week'}</label>
                <input id="goal-minutes" name="weeklyMinutesGoal" type="number" min={5} max={2000} className="form-input" value={minutesGoal} onChange={(e) => setMinutesGoal(e.target.value)} />
              </div>
            </div>
            <div>
              <span className="form-label" style={{ display: 'block', marginBottom: 6 }}>{t('Tracking.TargetDays') || 'Target Training Days'}</span>
              <div className="day-picker">
                {GOAL_DAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={daysGoal.includes(d)}
                    className={`day-chip${daysGoal.includes(d) ? ' selected' : ''}`}
                    onClick={() => toggleGoalDay(d)}
                  >
                    {t(`Common.Day_${d}`) || d.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveGoals}>
                <CheckIcon size={15} />
                <span>{t('Config.Save')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="form-row" style={{ gap: 16 }}>
            <div>
              <div className="progress-label">
                <span>{t('Tracking.SessionsThisWeek') || 'Sessions this week'}: {analytics.weekSessions}/{sessionGoal}</span>
                <span>{sessPct}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill overall" style={{ width: `${sessPct}%` }} />
              </div>
            </div>
            <div>
              <div className="progress-label">
                <span>{t('Tracking.MinutesThisWeek') || 'Minutes this week'}: {weekMinutes}/{minutesGoal}m</span>
                <span>{minPct}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill section-fill" style={{ width: `${minPct}%` }} />
              </div>
            </div>
          </div>
        )}
        <p style={{ fontSize: '.82rem', color: 'var(--text-3)', marginTop: 10 }}>
          {analytics.weekSessions >= sessionGoal
            ? (t('Tracking.GoalMetMsg') || 'Awesome consistency — you reached your weekly target!')
            : (t('Tracking.GoalEncouragement') || 'Every completed session builds momentum at your own pace.')}
        </p>
      </div>

      {/* Calendar + Evolution Grid */}
      <div className="form-row" style={{ gap: 16, marginBottom: 20, alignItems: 'start' }}>
        {/* Monthly Activity Calendar */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <button type="button" className="icon-btn" aria-label={t('Common.PrevMonth') || 'Previous month'} onClick={() => shiftMonth(-1)}>
              <ChevronLeftIcon size={16} />
            </button>
            <strong style={{ textTransform: 'capitalize' }}>{monthTitle}</strong>
            <button type="button" className="icon-btn" aria-label={t('Common.NextMonth') || 'Next month'} onClick={() => shiftMonth(1)}>
              <ChevronRightIcon size={16} />
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, textAlign: 'center', fontSize: '.74rem', color: 'var(--text-3)', marginBottom: 6 }}>
            {GOAL_DAYS.map((dk) => <div key={dk}>{t(`Common.DayInitial_${dk}`) || dk.charAt(0).toUpperCase()}</div>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} />;
              const active = cell.count > 0;
              const isSelected = selectedDayKey === cell.dateKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDayKey(isSelected ? null : cell.dateKey)}
                  title={
                    active
                      ? `${cell.count} ${cell.count === 1 ? (t('Common.SessionSingular') || 'session') : (t('Common.SessionPlural') || 'sessions')} · ${formatDuration(cell.totalSec)}`
                      : cell.dateKey
                  }
                  style={{
                    padding: '6px 2px',
                    borderRadius: 8,
                    border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border)',
                    background: active ? 'rgba(99,102,241,0.22)' : 'var(--surface-2)',
                    color: active ? 'var(--text)' : 'var(--text-3)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    fontSize: '.78rem'
                  }}
                >
                  <span style={{ fontWeight: active ? 700 : 400 }}>{cell.day}</span>
                  <span style={{ fontSize: '.65rem', color: 'var(--primary-text)', minHeight: 12 }}>
                    {active ? `${cell.count}×` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Weekly & Monthly Evolution */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h3 style={{ fontSize: '.98rem', marginBottom: 8, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <TrendingUpIcon size={16} style={{ color: 'var(--primary-text)' }} />
              <span>{t('Tracking.WeeklyEvolution') || 'Weekly Evolution (min)'}</span>
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8, alignItems: 'end', height: 90 }}>
              {analytics.weeklyEvolution.map((w, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                  <span style={{ fontSize: '.68rem', color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>{w.minutes}m</span>
                  <div style={{ width: '100%', maxWidth: 26, height: `${Math.max(4, Math.round((w.minutes / maxWeeklyBar) * 58))}px`, background: 'var(--primary)', borderRadius: 6 }} />
                  <span style={{ fontSize: '.66rem', color: 'var(--text-3)', marginTop: 4 }}>{w.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 style={{ fontSize: '.98rem', marginBottom: 8, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <CalendarIcon size={16} style={{ color: 'var(--primary-text)' }} />
              <span>{t('Tracking.MonthlyEvolution') || 'Monthly Evolution (min)'}</span>
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8, alignItems: 'end', height: 90 }}>
              {analytics.monthlyEvolution.map((m, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                  <span style={{ fontSize: '.68rem', color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>{m.minutes}m</span>
                  <div style={{ width: '100%', maxWidth: 26, height: `${Math.max(4, Math.round((m.minutes / maxMonthlyBar) * 58))}px`, background: 'var(--accent, #2dd4bf)', borderRadius: 6 }} />
                  <span style={{ fontSize: '.66rem', color: 'var(--text-3)', marginTop: 4, textTransform: 'capitalize' }}>{m.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Top Routines & Activity Breakdown */}
      {(analytics.topRoutines.length > 0 || analytics.topActivities.length > 0) && (
        <div className="form-row" style={{ gap: 16, marginBottom: 20 }}>
          <div className="card">
            <h3 style={{ fontSize: '.98rem', marginBottom: 10, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <TrophyIcon size={16} style={{ color: 'var(--warn)' }} />
              <span>{t('Tracking.TopRoutines') || 'Most Used Routines'}</span>
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {analytics.topRoutines.map((r) => (
                <div key={r.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.86rem' }}>
                  <span>{r.name}</span>
                  <strong style={{ color: 'var(--primary-text)', fontVariantNumeric: 'tabular-nums' }}>{r.count}×</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h3 style={{ fontSize: '.98rem', marginBottom: 10, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <ZapIcon size={16} style={{ color: 'var(--primary-text)' }} />
              <span>{t('Tracking.TimeByActivity') || 'Time by Category / Activity'}</span>
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {analytics.topActivities.map((a) => (
                <div key={a.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.86rem' }}>
                  <span style={{ textTransform: 'capitalize' }}>{a.name}</span>
                  <strong style={{ color: 'var(--primary-text)', fontVariantNumeric: 'tabular-nums' }}>{formatDuration(a.durationSec)} ({a.count})</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Routine BPM & Reps Progression Tracker */}
      {progressableRoutines.length > 0 && progressionSeries.points.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <div>
              <h3 style={{ fontSize: '1.02rem', margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <TrendingUpIcon size={17} style={{ color: 'var(--primary-text)' }} />
                <span>{t('Tracking.ProgressionTitle') || 'Routine Progression (BPM & Reps)'}</span>
              </h3>
              <p style={{ fontSize: '.8rem', color: 'var(--text-3)', margin: '3px 0 0' }}>
                {t('Tracking.ProgressionSubtitle') || 'Real performance trend across sessions with metronome or rep counter'}
              </p>
            </div>
            {progressableRoutines.length > 1 && (
              <select
                aria-label={t('Tracking.SelectRoutine') || 'Routine'}
                className="form-select"
                style={{ maxWidth: 260, fontSize: '.86rem' }}
                value={activeProgKey}
                onChange={(e) => setSelectedProgKey(e.target.value)}
              >
                {progressableRoutines.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.routineName} ({r.count})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="form-row" style={{ gap: 16 }}>
            {progressionSeries.hasBpm && (
              <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
                  <span style={{ fontSize: '.84rem', fontWeight: 600 }}>🥁 {t('Tracking.BpmEvolution') || 'Peak BPM per session'}</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.8rem', fontVariantNumeric: 'tabular-nums' }}>
                    <span>{t('Tracking.BestBpm') || 'Best BPM'}: <strong>{progressionSeries.bestBpm}</strong></span>
                    {progressionSeries.bpmDelta !== 0 && (
                      <span
                        className="victory-delta-pill"
                        style={{
                          color: progressionSeries.bpmDelta > 0 ? '#10b981' : '#f59e0b',
                          background: progressionSeries.bpmDelta > 0 ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)'
                        }}
                      >
                        {progressionSeries.bpmDelta > 0 ? `+${progressionSeries.bpmDelta}` : progressionSeries.bpmDelta}
                      </span>
                    )}
                  </div>
                </div>
                <div className="progression-bar-grid">
                  {progressionSeries.points
                    .filter((pt) => pt.maxBpm !== null)
                    .map((pt, idx) => {
                      const barH = Math.max(10, Math.round((pt.maxBpm / Math.max(1, progressionSeries.bestBpm)) * 66));
                      return (
                        <div key={pt.sessionId || idx} className="progression-bar-col">
                          <span style={{ fontSize: '.68rem', color: 'var(--text-2)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{pt.maxBpm}</span>
                          <div style={{ width: '100%', maxWidth: 26, height: `${barH}px`, background: 'var(--primary)', borderRadius: 6, marginTop: 3 }} />
                          <span style={{ fontSize: '.66rem', color: 'var(--text-3)', marginTop: 4 }}>{pt.label}</span>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {progressionSeries.hasReps && (
              <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
                  <span style={{ fontSize: '.84rem', fontWeight: 600 }}>🔢 {t('Tracking.RepsEvolution') || 'Reps per session'}</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.8rem', fontVariantNumeric: 'tabular-nums' }}>
                    <span>{t('Tracking.BestReps') || 'Best Total Reps'}: <strong>{progressionSeries.bestReps}</strong></span>
                    {progressionSeries.repsDelta !== 0 && (
                      <span
                        className="victory-delta-pill"
                        style={{
                          color: progressionSeries.repsDelta > 0 ? '#10b981' : '#f59e0b',
                          background: progressionSeries.repsDelta > 0 ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)'
                        }}
                      >
                        {progressionSeries.repsDelta > 0 ? `+${progressionSeries.repsDelta}` : progressionSeries.repsDelta}
                      </span>
                    )}
                  </div>
                </div>
                <div className="progression-bar-grid">
                  {progressionSeries.points
                    .filter((pt) => pt.totalReps !== null)
                    .map((pt, idx) => {
                      const barH = Math.max(10, Math.round((pt.totalReps / Math.max(1, progressionSeries.bestReps)) * 66));
                      return (
                        <div key={pt.sessionId || idx} className="progression-bar-col">
                          <span style={{ fontSize: '.68rem', color: 'var(--text-2)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{pt.totalReps}</span>
                          <div style={{ width: '100%', maxWidth: 26, height: `${barH}px`, background: 'var(--accent, #2dd4bf)', borderRadius: 6, marginTop: 3 }} />
                          <span style={{ fontSize: '.66rem', color: 'var(--text-3)', marginTop: 4 }}>{pt.label}</span>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <h2 style={{ fontSize: '1.2rem', marginBottom: '16px' }}>{t('Tracking.History')}</h2>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="skeleton skeleton-row" />
          <div className="skeleton skeleton-row" />
          <div className="skeleton skeleton-row" />
        </div>
      ) : periodSessions.length === 0 ? (
        <div className="empty-state" style={{ padding: '40px 20px' }}>
          <div className="empty-icon">📈</div>
          <p style={{ fontWeight: 600, color: 'var(--text)' }}>{t('Tracking.NoSessions')}</p>
          <p style={{ fontSize: '.9rem' }}>{t('Tracking.NoSessionsHint')}</p>
        </div>
      ) : (
        Object.entries(groupedSessions).map(([date, dateSessions]) => (
          <div key={date} className="session-group">
            <div className="session-group-date">{date}</div>
            {dateSessions.map((s) => (
              <div key={s.id} className="session-row">
                <div className="session-color-dot" style={{ color: s.status === 'partial' ? '#f59e0b' : 'var(--primary)', backgroundColor: 'currentColor' }} />
                <div className="session-info">
                  <div className="session-name" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span>{s.routineName}</span>
                    {s.sessionType === 'stopwatch' && (
                      <span className="section-level-badge" style={{ color: '#38bdf8' }}>
                        ⏱️ {t('Stopwatch.Badge') || 'Stopwatch'}
                      </span>
                    )}
                    {s.overtimeTotalSec > 0 && (
                      <span className="section-level-badge" style={{ color: '#10b981' }}>
                        +{formatDuration(s.overtimeTotalSec)} {t('Playback.OvertimeShort') || 'extra'}
                      </span>
                    )}
                    {s.status === 'partial' && (
                      <span className="section-level-badge" style={{ color: '#f59e0b' }}>{t('Tracking.Partial') || 'Partial'}</span>
                    )}
                  </div>
                  <div className="session-meta">
                    {s.activity && <span style={{ color: 'var(--primary-text)', fontWeight: 500 }}>{s.activity}</span>}
                    <span>{s.completedIntervals ?? s.intervalCount} {t('Tracking.Intervals')}</span>
                    {s.skippedIntervals > 0 && <span>({s.skippedIntervals} {t('Playback.Skipped') || 'skipped'})</span>}
                    {s.performance?.bpmSummary?.maxBpm > 0 && (
                      <span style={{ color: 'var(--primary-text)', fontWeight: 600 }}>🥁 {s.performance.bpmSummary.maxBpm} BPM</span>
                    )}
                    {s.performance?.repSummary?.totalReps > 0 && (
                      <span style={{ color: 'var(--success)', fontWeight: 600 }}>🔢 {s.performance.repSummary.totalReps}</span>
                    )}
                    <span>{formatDuration(s.totalDurationSec)}</span>
                    <span>{new Date(s.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  {s.notes && <div style={{ fontSize: '.8rem', color: 'var(--text-3)', marginTop: 4 }}>📝 {s.notes}</div>}
                </div>
                <div className="session-actions">
                  <button
                    type="button"
                    className="icon-btn danger"
                    title={t('Hint.DeleteSession') || 'Delete Session'}
                    aria-label={t('Hint.DeleteSession') || 'Delete Session'}
                    onClick={() => setConfirmDeleteId(s.id)}
                  >
                    <TrashIcon size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))
      )}

      {confirmDeleteId && (
        <Modal
          title={t('Manage.Delete')}
          size="sm"
          onClose={() => setConfirmDeleteId(null)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDeleteId(null)}>{t('CreateEdit.Cancel')}</button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmDelete}>{t('Manage.Delete')}</button>
            </>
          }
        >
          <div className="modal-body">
            <p className="confirm-text">{t('Tracking.DeleteConfirm')}</p>
          </div>
        </Modal>
      )}
      {/* Contextual bridge to Social Weekly Rankings */}
      <div
        className="card"
        style={{
          marginTop: 22,
          padding: '16px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <TrophyIcon size={22} style={{ color: 'var(--warn)', flexShrink: 0 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '.95rem' }}>
              {t('Tracking.CompareRankingTitle') || 'Compare your week with friends'}
            </div>
            <div style={{ fontSize: '.82rem', color: 'var(--text-2)' }}>
              {t('Tracking.CompareRankingDesc') || 'Check the Weekly Friends Ranking and cheer each other’s sessions.'}
            </div>
          </div>
        </div>
        <Link to="/social?tab=rankings" className="btn btn-primary btn-sm">
          <UsersIcon size={15} />
          <span>{t('Tracking.CompareRankingBtn') || 'Weekly Rankings'}</span>
        </Link>
      </div>

      <AdBanner placement="history" />
    </div>
  );
}
