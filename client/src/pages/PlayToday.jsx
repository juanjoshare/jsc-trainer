import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getRoutines } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { getRoutineStats, flattenRoutineItems } from '../utils/routineCalculations';

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function getTodayKey() {
  return DAY_ORDER[(new Date().getDay() + 6) % 7];
}

export default function PlayToday() {
  const { t, config } = useConfig();
  const [routines, setRoutines] = useState([]);
  const [loading, setLoading] = useState(true);

  // Helper to resolve interval type to label and color
  const getTypeInfo = (typeVal) => {
    const found = config?.intervalTypes?.find((t) => t.value === typeVal);
    return found || { label: typeVal, color: 'var(--text-3)' };
  };

  useEffect(() => {
    getRoutines()
      .then((all) => {
        const today = getTodayKey();
        // Show routines that: have no schedule, OR include today in daysOfWeek
        const available = all.filter((r) => {
          if (!r.schedule || !r.schedule.daysOfWeek || r.schedule.daysOfWeek.length === 0) return true;
          return r.schedule.daysOfWeek.includes(today);
        });
        setRoutines(available);
      })
      .catch(() => setRoutines([]))
      .finally(() => setLoading(false));
  }, []);

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('PlayToday.Title')}</h1>
          <p className="page-subtitle">{todayLabel}</p>
        </div>
      </div>

      {loading && <p style={{ color: 'var(--text-2)', textAlign: 'center', padding: 60 }}>Loading…</p>}

      {!loading && routines.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon">🎯</div>
          <p>{t('PlayToday.NoRoutines')}</p>
          <Link to="/create" className="btn btn-primary">
            {t('Nav.Create')}
          </Link>
        </div>
      )}

      {!loading && routines.length > 0 && (
        <div className="play-grid">
          {routines.map((r) => {
            const stats = getRoutineStats(r);
            const flatIntervals = flattenRoutineItems(r);

            return (
              <div className="play-card" key={r.id}>
                <div className="play-card-name">{r.name}</div>
                <div className="play-card-meta">
                  {r.activity && <span style={{ color: 'var(--primary)', fontWeight: 500 }}>{r.activity}</span>}
                  <span>⏱ {stats.formattedDuration}</span>
                  {stats.sectionCount > 0 && (
                    <span>📁 {stats.sectionCount} {t('Manage.SectionCount')}</span>
                  )}
                  <span>{stats.intervalCount} {t('Manage.IntervalCount')}</span>
                  {r.schedule?.timeOfDay && <span>🕐 {r.schedule.timeOfDay}</span>}
                </div>
                <div className="play-card-intervals">
                  {flatIntervals.slice(0, 4).map((iv) => {
                    const tInfo = getTypeInfo(iv.type);
                    return (
                      <span
                        key={iv.id}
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
                    <span style={{ fontSize: '.8rem', color: 'var(--text-3)' }}>
                      +{flatIntervals.length - 4} more
                    </span>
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
    </div>
  );
}
