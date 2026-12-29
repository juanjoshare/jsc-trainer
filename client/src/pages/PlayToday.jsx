import React, { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getRoutines, updateRoutine } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { getRoutineStats, flattenRoutineItems } from '../utils/routineCalculations';
import { isRoutineScheduledOnDate, buildMonthCalendarCells, toLocalDateKey } from '../utils/trackingStats';
import { buildRoutineIcsCalendar } from '../utils/scheduleReminders';
import { downloadTextFile } from '../utils/routineTransfer';
import AdBanner from '../components/AdBanner';
import {
  PlayIcon,
  PauseIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  FolderIcon,
  CalendarIcon
} from '../components/Icons';

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export default function PlayToday() {
  const { t, config } = useConfig();
  const [searchParams, setSearchParams] = useSearchParams();
  const [allRoutines, setAllRoutines] = useState([]);
  const [loading, setLoading] = useState(true);
  const rawView = searchParams.get('view');
  const view = rawView === 'week' || rawView === 'month' ? rawView : 'today';
  const setView = (nextView) => {
    setSearchParams(nextView === 'today' ? {} : { view: nextView }, { replace: true });
  };
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedCalDateKey, setSelectedCalDateKey] = useState(() => toLocalDateKey(new Date()));

  const getTypeInfo = (typeVal) => {
    const found = config?.intervalTypes?.find((it) => it.value === typeVal);
    return found || { label: typeVal, color: 'var(--text-3)' };
  };

  useEffect(() => {
    getRoutines()
      .then(setAllRoutines)
      .catch(() => setAllRoutines([]))
      .finally(() => setLoading(false));
  }, []);

  const todayDate = new Date();
  const todayKey = toLocalDateKey(todayDate);

  const todayRoutines = useMemo(() => {
    const list = allRoutines.filter((r) => {
      if (!r.schedule || !r.schedule.daysOfWeek || r.schedule.daysOfWeek.length === 0) return true;
      return isRoutineScheduledOnDate(r, todayDate);
    });
    return list.sort((a, b) => (a.schedule?.timeOfDay || '99:99').localeCompare(b.schedule?.timeOfDay || '99:99'));
  }, [allRoutines]);

  const weeklyPlan = useMemo(() => {
    return DAY_ORDER.map((dayKey) => {
      const items = allRoutines
        .filter((r) => r.schedule?.isActive !== false && r.schedule?.daysOfWeek?.includes(dayKey))
        .sort((a, b) => (a.schedule?.timeOfDay || '99:99').localeCompare(b.schedule?.timeOfDay || '99:99'));
      return { dayKey, routines: items };
    });
  }, [allRoutines]);

  const monthCells = useMemo(
    () => buildMonthCalendarCells(calMonth.year, calMonth.month, []),
    [calMonth]
  );

  const selectedDayRoutines = useMemo(() => {
    if (!selectedCalDateKey) return [];
    const [y, m, d] = selectedCalDateKey.split('-').map(Number);
    if (!y || !m || !d) return [];
    const dt = new Date(y, m - 1, d);
    return allRoutines
      .filter((r) => isRoutineScheduledOnDate(r, dt))
      .sort((a, b) => (a.schedule?.timeOfDay || '99:99').localeCompare(b.schedule?.timeOfDay || '99:99'));
  }, [allRoutines, selectedCalDateKey]);

  const toggleScheduleActive = async (routine) => {
    if (!routine.schedule) return;
    const nextSched = { ...routine.schedule, isActive: routine.schedule.isActive === false };
    try {
      const updated = await updateRoutine(routine.id, { ...routine, schedule: nextSched });
      setAllRoutines((prev) => prev.map((r) => (r.id === routine.id ? updated : r)));
    } catch {
      // ignore
    }
  };

  const handleDownloadIcs = (routine) => {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const ics = buildRoutineIcsCalendar(routine, { appOrigin: origin, alarmMinutesBefore: 10 });
      const slug = (routine.name || 'routine').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      downloadTextFile(ics, `jsctrainer_${slug || 'reminder'}.ics`, 'text/calendar;charset=utf-8');
    } catch {
      // ignore
    }
  };

  const locale = config?.language === 'es' ? 'es-ES' : 'en-US';

  const todayLabel = todayDate.toLocaleDateString(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });

  const monthTitle = new Date(calMonth.year, calMonth.month, 1).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric'
  });

  const selectedDayFormatted = useMemo(() => {
    if (!selectedCalDateKey) return '';
    const [y, m, d] = selectedCalDateKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale, {
      weekday: 'long',
      month: 'short',
      day: 'numeric'
    });
  }, [selectedCalDateKey, locale]);

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('PlayToday.Title')}</h1>
          <p className="page-subtitle" style={{ textTransform: 'capitalize' }}>{todayLabel}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Link to="/stopwatch" className="btn btn-ghost btn-sm">
            <ClockIcon size={14} />
            <span>{t('Stopwatch.NavShort') || 'Stopwatch'}</span>
          </Link>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Schedule view">
          {[
            { id: 'today', label: t('PlayToday.ViewToday') || 'Today' },
            { id: 'week', label: t('PlayToday.ViewWeek') || 'Weekly' },
            { id: 'month', label: t('PlayToday.ViewMonth') || 'Monthly' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={view === tab.id}
              className={`period-pill ${view === tab.id ? 'active' : ''}`}
              onClick={() => setView(tab.id)}
            >
              {tab.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {loading && (
        <div className="play-grid">
          <div className="skeleton skeleton-card" style={{ height: 170 }} />
          <div className="skeleton skeleton-card" style={{ height: 170 }} />
          <div className="skeleton skeleton-card" style={{ height: 170 }} />
        </div>
      )}

      {!loading && view === 'today' && todayRoutines.length === 0 && (
        <div className="empty-state">
          <p>{t('PlayToday.NoRoutines')}</p>
          <Link to="/create" className="btn btn-primary">{t('Nav.Create')}</Link>
        </div>
      )}

      {!loading && view === 'today' && todayRoutines.length > 0 && (
        <div className="play-grid">
          {todayRoutines.map((r) => {
            const stats = getRoutineStats(r);
            const flatIntervals = flattenRoutineItems(r);
            return (
              <div className="play-card" key={r.id}>
                <div className="play-card-name">{r.name}</div>
                <div className="play-card-meta">
                  {r.activity && <span style={{ color: 'var(--primary-text)', fontWeight: 600 }}>{r.activity}</span>}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <ClockIcon size={13} /> {stats.formattedDuration}
                  </span>
                  {stats.sectionCount > 0 && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <FolderIcon size={13} /> {stats.sectionCount} {t('Manage.SectionCount')}
                    </span>
                  )}
                  <span>{stats.intervalCount} {t('Manage.IntervalCount')}</span>
                  {r.schedule?.timeOfDay && <span>{r.schedule.timeOfDay}</span>}
                </div>
                <div className="play-card-intervals">
                  {flatIntervals.slice(0, 4).map((iv, idx) => {
                    const tInfo = getTypeInfo(iv.type);
                    return (
                      <span
                        key={iv.id + idx}
                        className="type-badge"
                        style={{
                          marginRight: 4,
                          marginBottom: 4,
                          backgroundColor: `${tInfo.color}26`,
                          color: tInfo.color,
                          border: `1px solid ${tInfo.color}55`
                        }}
                      >
                        {tInfo.label}
                      </span>
                    );
                  })}
                  {flatIntervals.length > 4 && (
                    <span style={{ fontSize: '.8rem', color: 'var(--text-3)' }}>
                      +{flatIntervals.length - 4} {t('Common.More') || 'more'}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 'auto', flexWrap: 'wrap' }}>
                  <Link to={`/playback/${r.id}`} className="btn btn-glow">
                    <PlayIcon size={16} />
                    <span>{t('PlayToday.Start')}</span>
                  </Link>
                  {r.schedule?.daysOfWeek?.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleDownloadIcs(r)}
                      title={t('Schedule.ExportIcsHint') || 'Add recurring reminder to your calendar (.ics)'}
                    >
                      <CalendarIcon size={14} />
                      <span>{t('Schedule.AddReminder') || 'Reminder (.ics)'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && view === 'week' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {weeklyPlan.map((day) => (
            <div key={day.dayKey} className="card" style={{ padding: 14 }}>
              <div style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: '.85rem', color: 'var(--primary-text)', marginBottom: 8 }}>
                {t(`Common.Day_${day.dayKey}`) || day.dayKey}
              </div>
              {day.routines.length === 0 ? (
                <p style={{ fontSize: '.82rem', color: 'var(--text-3)', margin: 0 }}>—</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {day.routines.map((r) => (
                    <div key={r.id} className="routine-row" style={{ padding: '10px 12px' }}>
                      <div className="routine-row-info">
                        <strong>{r.schedule?.timeOfDay ? `${r.schedule.timeOfDay} · ` : ''}{r.name}</strong>
                        <span style={{ fontSize: '.78rem', color: 'var(--text-3)', marginLeft: 8 }}>
                          {getRoutineStats(r).formattedDuration}
                        </span>
                      </div>
                      <div className="routine-row-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => handleDownloadIcs(r)}
                          aria-label={t('Schedule.ExportIcsHint') || 'Add recurring reminder (.ics)'}
                          title={t('Schedule.ExportIcsHint') || 'Add recurring reminder (.ics)'}
                        >
                          <CalendarIcon size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => toggleScheduleActive(r)}
                          aria-label={r.schedule?.isActive === false ? 'Resume schedule' : 'Pause schedule'}
                          title={r.schedule?.isActive === false ? 'Resume schedule' : 'Pause schedule'}
                        >
                          {r.schedule?.isActive === false ? <PauseIcon size={14} /> : <CheckIcon size={14} style={{ color: 'var(--success)' }} />}
                        </button>
                        <Link
                          to={`/playback/${r.id}`}
                          className="btn btn-glow btn-sm"
                          aria-label={`${t('PlayToday.Start')} ${r.name}`}
                        >
                          <PlayIcon size={14} />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!loading && view === 'month' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('Common.PrevMonth') || 'Previous month'}
                onClick={() => setCalMonth((p) => { const d = new Date(p.year, p.month - 1, 1); return { year: d.getFullYear(), month: d.getMonth() }; })}
              >
                <ChevronLeftIcon size={16} />
              </button>
              <strong style={{ textTransform: 'capitalize' }}>{monthTitle}</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('Common.NextMonth') || 'Next month'}
                onClick={() => setCalMonth((p) => { const d = new Date(p.year, p.month + 1, 1); return { year: d.getFullYear(), month: d.getMonth() }; })}
              >
                <ChevronRightIcon size={16} />
              </button>
            </div>

            <div className="month-cal-headers">
              {DAY_ORDER.map((dk) => (
                <div key={dk}>{t(`Common.DayInitial_${dk}`) || dk.charAt(0).toUpperCase()}</div>
              ))}
            </div>

            <div className="month-cal-grid">
              {monthCells.map((cell, idx) => {
                if (!cell) return <div key={`m-empty-${idx}`} />;
                const cellDate = new Date(calMonth.year, calMonth.month, cell.day);
                const scheduled = allRoutines.filter((r) => isRoutineScheduledOnDate(r, cellDate));
                const isToday = cell.dateKey === todayKey;
                const isSelected = cell.dateKey === selectedCalDateKey;
                return (
                  <button
                    type="button"
                    key={cell.dateKey}
                    className={`month-cal-cell${scheduled.length ? ' has-items' : ''}${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`}
                    onClick={() => setSelectedCalDateKey(cell.dateKey)}
                    aria-pressed={isSelected}
                    aria-label={`${cell.dateKey}, ${t('Common.WorkoutsCount', { count: scheduled.length }) || `${scheduled.length} workouts`}`}
                  >
                    <div style={{ fontWeight: isToday || scheduled.length ? 700 : 500, color: isToday ? 'var(--success)' : 'inherit' }}>
                      {cell.day}
                    </div>
                    {scheduled.slice(0, 2).map((r) => (
                      <span key={r.id} className="month-cal-preview-label">
                        {r.name}
                      </span>
                    ))}
                    {scheduled.length > 0 && (
                      <div className="month-cal-dots">
                        {scheduled.slice(0, 4).map((r) => (
                          <span key={r.id} className="month-cal-dot" />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Workout List (mobile-friendly tap-to-inspect detail panel) */}
          <div className="card">
            <h2 style={{ fontSize: '1.02rem', marginBottom: 12, textTransform: 'capitalize' }}>
              {t('PlayToday.SelectedDayTitle', { date: selectedDayFormatted }) || `Workouts for ${selectedDayFormatted}`}
            </h2>
            {selectedDayRoutines.length === 0 ? (
              <p style={{ fontSize: '.86rem', color: 'var(--text-3)', margin: 0 }}>
                {t('PlayToday.NoScheduledDay') || 'No routines scheduled for this day.'}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {selectedDayRoutines.map((r) => (
                  <div key={r.id} className="routine-row" style={{ padding: '10px 14px' }}>
                    <div className="routine-row-info">
                      <div style={{ fontWeight: 600 }}>{r.name}</div>
                      <div style={{ fontSize: '.8rem', color: 'var(--text-3)' }}>
                        {r.schedule?.timeOfDay ? `${r.schedule.timeOfDay} · ` : ''}
                        {getRoutineStats(r).formattedDuration} · {getRoutineStats(r).intervalCount} {t('Manage.IntervalCount')}
                      </div>
                    </div>
                    <Link to={`/playback/${r.id}`} className="btn btn-glow btn-sm">
                      <PlayIcon size={14} />
                      <span>{t('PlayToday.Start')}</span>
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <AdBanner placement="dashboard" />
    </div>
  );
}
