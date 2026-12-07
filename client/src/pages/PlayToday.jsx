import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getRoutines, updateRoutine } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { getRoutineStats, flattenRoutineItems } from '../utils/routineCalculations';
import { isRoutineScheduledOnDate, buildMonthCalendarCells } from '../utils/trackingStats';

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export default function PlayToday() {
  const { t, config } = useConfig();
  const [allRoutines, setAllRoutines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('today'); // 'today' | 'week' | 'month'
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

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

  const todayLabel = todayDate.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });

  const monthTitle = new Date(calMonth.year, calMonth.month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric'
  });

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('PlayToday.Title')}</h1>
          <p className="page-subtitle">{todayLabel}</p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'today', label: t('PlayToday.ViewToday') || 'Today' },
            { id: 'week', label: t('PlayToday.ViewWeek') || 'Weekly' },
            { id: 'month', label: t('PlayToday.ViewMonth') || 'Monthly' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`period-pill ${view === tab.id ? 'active' : ''}`}
              onClick={() => setView(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading && <p style={{ color: 'var(--text-2)', textAlign: 'center', padding: 60 }}>Loading…</p>}

      {!loading && view === 'today' && todayRoutines.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon">🎯</div>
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
                  {r.activity && <span style={{ color: 'var(--primary)', fontWeight: 500 }}>{r.activity}</span>}
                  <span>⏱ {stats.formattedDuration}</span>
                  {stats.sectionCount > 0 && <span>📁 {stats.sectionCount} {t('Manage.SectionCount')}</span>}
                  <span>{stats.intervalCount} {t('Manage.IntervalCount')}</span>
                  {r.schedule?.timeOfDay && <span>🕐 {r.schedule.timeOfDay}</span>}
                  {r.schedule?.reminderEnabled && <span>🔔</span>}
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
                          backgroundColor: `${tInfo.color}33`,
                          color: tInfo.color,
                          border: `1px solid ${tInfo.color}66`
                        }}
                      >
                        {tInfo.label}
                      </span>
                    );
                  })}
                  {flatIntervals.length > 4 && (
                    <span style={{ fontSize: '.8rem', color: 'var(--text-3)' }}>+{flatIntervals.length - 4} more</span>
                  )}
                </div>
                <Link to={`/playback/${r.id}`} className="btn btn-glow" style={{ alignSelf: 'flex-start' }}>
                  {t('PlayToday.Start')}
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {!loading && view === 'week' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {weeklyPlan.map((day) => (
            <div key={day.dayKey} className="card" style={{ padding: 14 }}>
              <div style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: '.85rem', color: 'var(--primary)', marginBottom: 8 }}>
                {day.dayKey}
              </div>
              {day.routines.length === 0 ? (
                <p style={{ fontSize: '.82rem', color: 'var(--text-3)', margin: 0 }}>—</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {day.routines.map((r) => (
                    <div key={r.id} className="routine-row" style={{ padding: '8px 12px' }}>
                      <div className="routine-row-info">
                        <strong>{r.schedule?.timeOfDay ? `${r.schedule.timeOfDay} · ` : ''}{r.name}</strong>
                        <span style={{ fontSize: '.78rem', color: 'var(--text-3)', marginLeft: 8 }}>
                          ⏱ {getRoutineStats(r).formattedDuration}
                        </span>
                      </div>
                      <div className="routine-row-actions">
                        <button type="button" className="btn btn-ghost btn-xs" onClick={() => toggleScheduleActive(r)}>
                          {r.schedule?.isActive === false ? '⏸' : '✅'}
                        </button>
                        <Link to={`/playback/${r.id}`} className="btn btn-glow btn-xs">▶</Link>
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
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setCalMonth((p) => { const d = new Date(p.year, p.month - 1, 1); return { year: d.getFullYear(), month: d.getMonth() }; })}
            >
              ◀
            </button>
            <strong style={{ textTransform: 'capitalize' }}>{monthTitle}</strong>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setCalMonth((p) => { const d = new Date(p.year, p.month + 1, 1); return { year: d.getFullYear(), month: d.getMonth() }; })}
            >
              ▶
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
            {monthCells.map((cell, idx) => {
              if (!cell) return <div key={`m-empty-${idx}`} />;
              const cellDate = new Date(calMonth.year, calMonth.month, cell.day);
              const scheduled = allRoutines.filter((r) => isRoutineScheduledOnDate(r, cellDate));
              return (
                <div
                  key={cell.dateKey}
                  style={{
                    minHeight: 74,
                    padding: 6,
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: scheduled.length ? 'rgba(99,102,241,0.12)' : 'var(--surface-2)',
                    fontSize: '.74rem'
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{cell.day}</div>
                  {scheduled.slice(0, 2).map((r) => (
                    <Link
                      key={r.id}
                      to={`/playback/${r.id}`}
                      style={{ display: 'block', color: 'var(--primary)', fontSize: '.7rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                      {r.schedule?.timeOfDay ? `${r.schedule.timeOfDay} ` : ''}{r.name}
                    </Link>
                  ))}
                  {scheduled.length > 2 && <span style={{ fontSize: '.68rem', color: 'var(--text-3)' }}>+{scheduled.length - 2}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
