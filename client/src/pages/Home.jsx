import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import { useAuth } from '../contexts/AuthContext';
import { getRoutines, getSessions } from '../api';
import { getRoutineStats } from '../utils/routineCalculations';
import { computeTrackingAnalytics, isRoutineScheduledOnDate } from '../utils/trackingStats';
import AdBanner from '../components/AdBanner';

function formatHoursMin(sec) {
  if (!sec) return '0m';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m === 0 && sec > 0) return `${sec}s`;
  return `${m}m`;
}

export default function Home({ pwaInstallPrompt, onInstallPwa }) {
  const { t, config } = useConfig();
  const { user } = useAuth();
  const [routines, setRoutines] = useState([]);
  const [sessions, setSessions] = useState([]);

  useEffect(() => {
    getRoutines().then(setRoutines).catch(() => {});
    getSessions().then(setSessions).catch(() => {});
  }, []);

  const analytics = useMemo(() => computeTrackingAnalytics(sessions), [sessions]);

  const favoriteRoutines = useMemo(
    () => routines.filter((r) => r.isFavorite).slice(0, 4),
    [routines]
  );

  const recentRoutines = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const s of sessions) {
      if (!s.routineId || seen.has(s.routineId)) continue;
      const found = routines.find((r) => r.id === s.routineId);
      if (found) {
        seen.add(found.id);
        list.push(found);
      }
      if (list.length >= 4) break;
    }
    if (list.length === 0) {
      return routines.slice(0, 4);
    }
    return list;
  }, [sessions, routines]);

  const upcomingScheduled = useMemo(() => {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const items = [];
    for (const r of routines) {
      if (isRoutineScheduledOnDate(r, today)) {
        items.push({ routine: r, dayLabel: t('Dash.Today') || 'Today', time: r.schedule?.timeOfDay || '' });
      } else if (isRoutineScheduledOnDate(r, tomorrow)) {
        items.push({ routine: r, dayLabel: t('Dash.Tomorrow') || 'Tomorrow', time: r.schedule?.timeOfDay || '' });
      }
    }
    return items.slice(0, 4);
  }, [routines, t]);

  const primaryRoutine = upcomingScheduled[0]?.routine || favoriteRoutines[0] || recentRoutines[0] || routines[0];
  const weekGoal = config?.weeklySessionGoal ?? 3;
  const weekPct = Math.min(100, Math.round((analytics.weekSessions / Math.max(1, weekGoal)) * 100));

  return (
    <div className="page-container">
      {/* Greeting & Profile Header */}
      <div className="card" style={{ marginBottom: 20, background: 'linear-gradient(135deg, rgba(108,99,255,0.18), rgba(45,212,191,0.08))', borderColor: 'rgba(108,99,255,0.35)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '.82rem', color: 'var(--primary)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em' }}>
              {t('Home.Badge')}
            </div>
            <h1 style={{ fontSize: 'clamp(1.4rem, 3.5vw, 2rem)', margin: '4px 0' }}>
              {t('Dash.Greeting', { name: user?.name?.split(' ')[0] || 'Athlete' }) || `Ready to train, ${user?.name?.split(' ')[0] || 'Athlete'}?`}
            </h1>
            <p style={{ color: 'var(--text-2)', fontSize: '.92rem', margin: 0 }}>{t('Home.Subtitle')}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {pwaInstallPrompt && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onInstallPwa}>
                📲 {t('PWA.InstallApp') || 'Install App'}
              </button>
            )}
            <Link to="/config" className="btn btn-ghost btn-sm">⚙️ {t('Nav.Config')}</Link>
          </div>
        </div>

        {/* Primary Action CTAs */}
        <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
          <Link
            to={primaryRoutine ? `/playback/${primaryRoutine.id}` : '/play-today'}
            className="btn btn-glow btn-lg"
          >
            ▶ {primaryRoutine ? `${t('Dash.StartNow') || 'Start Workout'}: ${primaryRoutine.name}` : t('Home.PlayToday')}
          </Link>
          <Link to="/create" className="btn btn-primary btn-lg">
            ✦ {t('Home.CreateRoutine')}
          </Link>
          <Link to="/library" className="btn btn-ghost btn-lg">
            📚 {t('Nav.Library') || 'Library'}
          </Link>
        </div>
      </div>

      {/* Weekly Activity Summary */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div className="stat-icon">🔥</div>
          <div className="stat-value">{analytics.currentStreak}</div>
          <div className="stat-label">{t('Tracking.Streak')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">📅</div>
          <div className="stat-value">{analytics.weekSessions}/{weekGoal}</div>
          <div className="stat-label">{t('Tracking.SessionsThisWeek') || 'This Week'} ({weekPct}%)</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">⏱</div>
          <div className="stat-value">{formatHoursMin(analytics.totalDurationSec)}</div>
          <div className="stat-label">{t('Tracking.TotalTime')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">🏋️</div>
          <div className="stat-value">{analytics.totalSessions}</div>
          <div className="stat-label">{t('Tracking.TotalSessions')}</div>
        </div>
      </div>

      {/* Upcoming Scheduled + Favorites + Recent Grid */}
      <div className="form-row" style={{ gap: 16, alignItems: 'start', marginBottom: 20 }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ fontSize: '1.05rem', margin: 0 }}>📅 {t('Dash.Upcoming') || 'Upcoming Workouts'}</h2>
            <Link to="/play-today" style={{ fontSize: '.82rem', color: 'var(--primary)' }}>{t('Dash.ViewAll') || 'View all'}</Link>
          </div>
          {upcomingScheduled.length === 0 ? (
            <p style={{ fontSize: '.85rem', color: 'var(--text-3)' }}>
              {t('Dash.NoUpcoming') || 'No scheduled routines for today or tomorrow.'}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {upcomingScheduled.map((item) => (
                <div key={item.routine.id} className="routine-row" style={{ padding: '8px 12px' }}>
                  <div className="routine-row-info">
                    <div style={{ fontWeight: 600, fontSize: '.92rem' }}>{item.routine.name}</div>
                    <div style={{ fontSize: '.78rem', color: 'var(--text-3)' }}>
                      {item.dayLabel}{item.time ? ` · ${item.time}` : ''} · ⏱ {getRoutineStats(item.routine).formattedDuration}
                    </div>
                  </div>
                  <Link to={`/playback/${item.routine.id}`} className="btn btn-glow btn-xs">▶</Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ fontSize: '1.05rem', margin: 0 }}>★ {t('Dash.Favorites') || 'Favorite Routines'}</h2>
            <Link to="/manage" style={{ fontSize: '.82rem', color: 'var(--primary)' }}>{t('Nav.Routines')}</Link>
          </div>
          {favoriteRoutines.length === 0 ? (
            <p style={{ fontSize: '.85rem', color: 'var(--text-3)' }}>
              {t('Dash.NoFavorites') || 'Star a routine in My Routines to pin it here.'}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {favoriteRoutines.map((r) => (
                <div key={r.id} className="routine-row" style={{ padding: '8px 12px' }}>
                  <div className="routine-row-info">
                    <div style={{ fontWeight: 600, fontSize: '.92rem' }}>{r.name}</div>
                    <div style={{ fontSize: '.78rem', color: 'var(--text-3)' }}>
                      ⏱ {getRoutineStats(r).formattedDuration} · {getRoutineStats(r).intervalCount} {t('Manage.IntervalCount')}
                    </div>
                  </div>
                  <Link to={`/playback/${r.id}`} className="btn btn-glow btn-xs">▶</Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recently Used Routines */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ fontSize: '1.05rem', margin: 0 }}>⚡ {t('Dash.RecentRoutines') || 'Recent & Quick Start'}</h2>
          <Link to="/manage" style={{ fontSize: '.82rem', color: 'var(--primary)' }}>{t('Home.ManageRoutines')}</Link>
        </div>
        {recentRoutines.length === 0 ? (
          <p style={{ fontSize: '.85rem', color: 'var(--text-3)' }}>{t('Manage.NoRoutines')}</p>
        ) : (
          <div className="play-grid">
            {recentRoutines.map((r) => {
              const stats = getRoutineStats(r);
              return (
                <div key={r.id} className="play-card" style={{ padding: 14 }}>
                  <div className="play-card-name" style={{ fontSize: '1rem' }}>{r.name}</div>
                  <div className="play-card-meta">
                    <span>⏱ {stats.formattedDuration}</span>
                    <span>{stats.intervalCount} {t('Manage.IntervalCount')}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <Link to={`/playback/${r.id}`} className="btn btn-glow btn-sm">▶ {t('PlayToday.Start')}</Link>
                    <Link to={`/edit/${r.id}`} className="btn btn-ghost btn-sm">✏️</Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AdBanner placement="dashboard" />
    </div>
  );
}
