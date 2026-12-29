import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import { useAuth } from '../contexts/AuthContext';
import { getRoutines, getSessions } from '../api';
import { getRoutineStats } from '../utils/routineCalculations';
import { computeTrackingAnalytics, isRoutineScheduledOnDate } from '../utils/trackingStats';
import { LIBRARY_DISCIPLINES, getStarterRoutinesForFocus } from '../data/routineLibrary';
import AdBanner from '../components/AdBanner';
import {
  PlayIcon,
  PlusIcon,
  BookIcon,
  SettingsIcon,
  FlameIcon,
  CalendarIcon,
  ClockIcon,
  DumbbellIcon,
  StarIcon,
  EditIcon,
  ZapIcon,
  DownloadIcon
} from '../components/Icons';

function formatHoursMin(sec) {
  if (!sec) return '0m';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m === 0 && sec > 0) return `${sec}s`;
  return `${m}m`;
}

export default function Home({ pwaInstallPrompt, onInstallPwa, socialAlertCount = 0 }) {
  const { t, config, saveConfig } = useConfig();
  const { user } = useAuth();
  const [routines, setRoutines] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const focusProfile = config?.focusProfile || 'all';

  const handleSelectFocus = (nextFocus) => {
    if (nextFocus === focusProfile) return;
    saveConfig({ focusProfile: nextFocus });
  };

  useEffect(() => {
    Promise.all([
      getRoutines().catch(() => []),
      getSessions().catch(() => [])
    ]).then(([rList, sList]) => {
      setRoutines(rList);
      setSessions(sList);
      setLoading(false);
    });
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
        items.push({ routine: r, dayOffset: 0, dayLabel: t('Dash.Today') || 'Today', time: r.schedule?.timeOfDay || '' });
      } else if (isRoutineScheduledOnDate(r, tomorrow)) {
        items.push({ routine: r, dayOffset: 1, dayLabel: t('Dash.Tomorrow') || 'Tomorrow', time: r.schedule?.timeOfDay || '' });
      }
    }
    items.sort((a, b) => {
      if (a.dayOffset !== b.dayOffset) return a.dayOffset - b.dayOffset;
      return (a.time || '99:99').localeCompare(b.time || '99:99');
    });
    return items.slice(0, 4);
  }, [routines, t]);

  const starterPicks = useMemo(() => getStarterRoutinesForFocus(focusProfile), [focusProfile]);

  const primaryRoutine = upcomingScheduled[0]?.routine || favoriteRoutines[0] || recentRoutines[0] || routines[0];
  const weekGoal = config?.weeklySessionGoal ?? 3;
  const weekPct = Math.min(100, Math.round((analytics.weekSessions / Math.max(1, weekGoal)) * 100));
  const isFirstRun = !loading && routines.length === 0 && sessions.length === 0;

  return (
    <div className="page-container">
      {/* Greeting & Dominant Primary CTA */}
      <div
        className="card"
        style={{
          marginBottom: 20,
          background: 'linear-gradient(135deg, var(--primary-dim), rgba(45,212,191,0.08))',
          borderColor: 'var(--border-hover)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '.78rem', color: 'var(--primary-text)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em' }}>
              {t('Home.Badge')}
            </div>
            <h1 style={{ fontSize: 'clamp(1.4rem, 3.5vw, 2rem)', margin: '4px 0' }}>
              {isFirstRun
                ? (t('Dash.WelcomeTitle') || 'Welcome to JSCTrainer!')
                : (t('Dash.Greeting', { name: user?.name?.split(' ')[0] || 'Athlete' }) || `Ready to train, ${user?.name?.split(' ')[0] || 'Athlete'}?`)}
            </h1>
            <p style={{ color: 'var(--text-2)', fontSize: '.92rem', margin: 0 }}>
              {isFirstRun ? (t('Dash.WelcomeSubtitle') || t('Home.Subtitle')) : t('Home.Subtitle')}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {pwaInstallPrompt && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onInstallPwa}>
                <DownloadIcon size={15} />
                <span>{t('PWA.InstallApp') || 'Install App'}</span>
              </button>
            )}
            <Link to="/config" className="btn btn-ghost btn-sm">
              <SettingsIcon size={15} />
              <span>{t('Nav.Config')}</span>
            </Link>
          </div>
        </div>

        {/* Clear Single Primary CTA + Secondary Ghost CTAs */}
        <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
          <Link
            to={
              primaryRoutine
                ? `/playback/${primaryRoutine.id}`
                : isFirstRun && starterPicks[0]
                ? `/playback/lib:${starterPicks[0].id}`
                : '/play-today'
            }
            className="btn btn-glow btn-lg home-primary-cta"
          >
            <PlayIcon size={18} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {primaryRoutine
                ? `${t('Dash.StartNow') || 'Start Workout'}: ${primaryRoutine.name}`
                : isFirstRun && starterPicks[0]
                ? `${t('Dash.StartNow') || 'Start Workout'}: ${starterPicks[0].name}`
                : t('Home.PlayToday')}
            </span>
          </Link>
          <Link to="/stopwatch" className="btn btn-secondary btn-lg">
            <ClockIcon size={18} />
            <span>{t('Stopwatch.NavShort') || 'Stopwatch'}</span>
          </Link>
          <Link to="/create?quick=1" className="btn btn-ghost btn-lg">
            <ZapIcon size={18} />
            <span>{t('QuickBuilder.ShortCta') || 'Quick 10s Builder'}</span>
          </Link>
          <Link to="/create" className="btn btn-ghost btn-lg">
            <PlusIcon size={18} />
            <span>{t('Home.CreateRoutine')}</span>
          </Link>
          <Link to="/library" className="btn btn-ghost btn-lg">
            <BookIcon size={18} />
            <span>{t('Nav.Library') || 'Library'}</span>
          </Link>
          <Link to="/social" className="btn btn-ghost btn-lg">
            <span aria-hidden="true">👥</span>
            <span>{t('Social.ShortNav') || 'Social'}</span>
            {socialAlertCount > 0 && <span className="social-alert-badge">{socialAlertCount}</span>}
          </Link>
        </div>

        {/* Compact Discipline / Focus Switcher */}
        <div className="focus-bar-inline" role="group" aria-label={t('Focus.ActiveLabel') || 'Focus'}>
          <span className="focus-bar-label">{t('Focus.ActiveLabel') || 'Focus'}:</span>
          {LIBRARY_DISCIPLINES.map((disc) => {
            const active = focusProfile === disc.id;
            return (
              <button
                key={disc.id}
                type="button"
                aria-pressed={active}
                className={`focus-pill-btn${active ? ' active' : ''}`}
                onClick={() => handleSelectFocus(disc.id)}
              >
                <span aria-hidden="true">{disc.icon}</span>
                <span>{t(disc.labelKey) || disc.defaultLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <>
          <div className="stats-grid" style={{ marginBottom: 20 }}>
            <div className="skeleton skeleton-card" />
            <div className="skeleton skeleton-card" />
            <div className="skeleton skeleton-card" />
            <div className="skeleton skeleton-card" />
          </div>
          <div className="form-row" style={{ gap: 16 }}>
            <div className="skeleton skeleton-card" style={{ height: 180 }} />
            <div className="skeleton skeleton-card" style={{ height: 180 }} />
          </div>
        </>
      ) : isFirstRun ? (
        <>
          {/* Focus Profile Picker on First Run */}
          <div className="card" style={{ marginBottom: 18 }}>
            <h2 style={{ fontSize: '1.08rem', marginBottom: 4 }}>{t('Focus.PromptTitle') || 'What will you mainly use JSCTrainer for?'}</h2>
            <p style={{ fontSize: '.85rem', color: 'var(--text-2)', marginBottom: 14 }}>
              {t('Focus.PromptSubtitle') || 'We tailor your recommended starter routines and library filters (change anytime).'}
            </p>
            <div className="focus-cards-grid">
              {[
                { id: 'fitness', icon: '⚡', titleKey: 'Focus.Fitness', descKey: 'Focus.FitnessDesc' },
                { id: 'music', icon: '🎸', titleKey: 'Focus.Music', descKey: 'Focus.MusicDesc' },
                { id: 'focus', icon: '🌬️', titleKey: 'Focus.MobilityFocus', descKey: 'Focus.MobilityFocusDesc' }
              ].map((opt) => {
                const selected = focusProfile === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    className={`focus-choice-card${selected ? ' selected' : ''}`}
                    onClick={() => handleSelectFocus(selected ? 'all' : opt.id)}
                  >
                    <span className="focus-choice-icon" aria-hidden="true">{opt.icon}</span>
                    <strong>{t(opt.titleKey)}</strong>
                    <span>{t(opt.descKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Guided First-Run Onboarding Checklist */}
          <div className="card" style={{ marginBottom: 20 }}>
            <h2 style={{ fontSize: '1.08rem', marginBottom: 4 }}>{t('Dash.StarterPicks') || 'Recommended starter workouts'}</h2>
            <p style={{ fontSize: '.86rem', color: 'var(--text-2)', marginBottom: 14 }}>
              {t('Dash.WelcomeSubtitle')}
            </p>
            <div className="play-grid">
              {starterPicks.map((r) => {
                const stats = getRoutineStats(r);
                return (
                  <div key={r.id} className="play-card" style={{ padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div className="play-card-name" style={{ fontSize: '1rem' }}>{r.icon} {r.name}</div>
                      <span className="section-level-badge" style={{ textTransform: 'capitalize' }}>{r.difficulty}</span>
                    </div>
                    <p style={{ fontSize: '.84rem', color: 'var(--text-2)', margin: 0 }}>{r.description}</p>
                    <div className="play-card-meta">
                      <span>{stats.formattedDuration}</span>
                      <span>{stats.intervalCount} {t('Manage.IntervalCount')}</span>
                    </div>
                    <Link to={`/playback/lib:${r.id}`} className="btn btn-glow btn-sm" style={{ alignSelf: 'flex-start', marginTop: 'auto' }}>
                      <PlayIcon size={14} />
                      <span>{t('PlayToday.Start')}</span>
                    </Link>
                  </div>
                );
              })}
            </div>

            <div className="onboarding-checklist" style={{ marginTop: 18 }}>
              <div className="onboarding-step-card">
                <span className="onboarding-step-num">1</span>
                <strong style={{ fontSize: '.9rem' }}>{t('Dash.Step1Title')}</strong>
                <span style={{ fontSize: '.82rem', color: 'var(--text-2)' }}>{t('Dash.Step1Desc')}</span>
              </div>
              <div className="onboarding-step-card">
                <span className="onboarding-step-num">2</span>
                <strong style={{ fontSize: '.9rem' }}>{t('Dash.Step2Title')}</strong>
                <span style={{ fontSize: '.82rem', color: 'var(--text-2)' }}>{t('Dash.Step2Desc')}</span>
              </div>
              <div className="onboarding-step-card">
                <span className="onboarding-step-num">3</span>
                <strong style={{ fontSize: '.9rem' }}>{t('Dash.Step3Title')}</strong>
                <span style={{ fontSize: '.82rem', color: 'var(--text-2)' }}>{t('Dash.Step3Desc')}</span>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Weekly Activity Summary */}
          <div className="stats-grid" style={{ marginBottom: 20 }}>
            <div className="stat-card">
              <div className="stat-icon" style={{ color: 'var(--warn)' }}><FlameIcon size={24} /></div>
              <div className="stat-value">{analytics.currentStreak}</div>
              <div className="stat-label">{t('Tracking.Streak')}</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon" style={{ color: 'var(--primary-text)' }}><CalendarIcon size={24} /></div>
              <div className="stat-value">{analytics.weekSessions}/{weekGoal}</div>
              <div className="stat-label">{t('Tracking.SessionsThisWeek') || 'This Week'} ({weekPct}%)</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon" style={{ color: 'var(--info)' }}><ClockIcon size={24} /></div>
              <div className="stat-value">{formatHoursMin(analytics.totalDurationSec)}</div>
              <div className="stat-label">{t('Tracking.TotalTime')}</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon" style={{ color: 'var(--success)' }}><DumbbellIcon size={24} /></div>
              <div className="stat-value">{analytics.totalSessions}</div>
              <div className="stat-label">{t('Tracking.TotalSessions')}</div>
            </div>
          </div>

          {/* Upcoming Scheduled + Favorites Grid */}
          <div className="form-row" style={{ gap: 16, alignItems: 'start', marginBottom: 20 }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <CalendarIcon size={18} style={{ color: 'var(--primary-text)' }} />
                  <span>{t('Dash.Upcoming') || 'Upcoming Workouts'}</span>
                </h2>
                <Link to="/play-today" style={{ fontSize: '.82rem', color: 'var(--primary-text)', fontWeight: 600 }}>
                  {t('Dash.ViewAll') || 'View all'}
                </Link>
              </div>
              {upcomingScheduled.length === 0 ? (
                <p style={{ fontSize: '.86rem', color: 'var(--text-3)' }}>
                  {t('Dash.NoUpcoming') || 'No scheduled routines for today or tomorrow.'}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {upcomingScheduled.map((item) => (
                    <div key={item.routine.id} className="routine-row" style={{ padding: '10px 12px' }}>
                      <div className="routine-row-info">
                        <div style={{ fontWeight: 600, fontSize: '.92rem' }}>{item.routine.name}</div>
                        <div style={{ fontSize: '.78rem', color: 'var(--text-3)' }}>
                          {item.dayLabel}{item.time ? ` · ${item.time}` : ''} · {getRoutineStats(item.routine).formattedDuration}
                        </div>
                      </div>
                      <Link
                        to={`/playback/${item.routine.id}`}
                        className="btn btn-glow btn-sm"
                        aria-label={`${t('PlayToday.Start')} ${item.routine.name}`}
                      >
                        <PlayIcon size={14} />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <StarIcon size={18} filled style={{ color: 'var(--warn)' }} />
                  <span>{t('Dash.Favorites') || 'Favorite Routines'}</span>
                </h2>
                <Link to="/manage" style={{ fontSize: '.82rem', color: 'var(--primary-text)', fontWeight: 600 }}>
                  {t('Nav.Routines')}
                </Link>
              </div>
              {favoriteRoutines.length === 0 ? (
                <p style={{ fontSize: '.86rem', color: 'var(--text-3)' }}>
                  {t('Dash.NoFavorites') || 'Star a routine in My Routines to pin it here.'}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {favoriteRoutines.map((r) => (
                    <div key={r.id} className="routine-row" style={{ padding: '10px 12px' }}>
                      <div className="routine-row-info">
                        <div style={{ fontWeight: 600, fontSize: '.92rem' }}>{r.name}</div>
                        <div style={{ fontSize: '.78rem', color: 'var(--text-3)' }}>
                          {getRoutineStats(r).formattedDuration} · {getRoutineStats(r).intervalCount} {t('Manage.IntervalCount')}
                        </div>
                      </div>
                      <Link
                        to={`/playback/${r.id}`}
                        className="btn btn-glow btn-sm"
                        aria-label={`${t('PlayToday.Start')} ${r.name}`}
                      >
                        <PlayIcon size={14} />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recently Used Routines */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <ZapIcon size={18} style={{ color: 'var(--primary-text)' }} />
                <span>{t('Dash.RecentRoutines') || 'Recent & Quick Start'}</span>
              </h2>
              <Link to="/manage" style={{ fontSize: '.82rem', color: 'var(--primary-text)', fontWeight: 600 }}>
                {t('Home.ManageRoutines')}
              </Link>
            </div>
            {recentRoutines.length === 0 ? (
              <p style={{ fontSize: '.86rem', color: 'var(--text-3)' }}>{t('Manage.NoRoutines')}</p>
            ) : (
              <div className="play-grid">
                {recentRoutines.map((r) => {
                  const stats = getRoutineStats(r);
                  return (
                    <div key={r.id} className="play-card" style={{ padding: 14 }}>
                      <div className="play-card-name" style={{ fontSize: '1rem' }}>{r.name}</div>
                      <div className="play-card-meta">
                        <span>{stats.formattedDuration}</span>
                        <span>{stats.intervalCount} {t('Manage.IntervalCount')}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                        <Link to={`/playback/${r.id}`} className="btn btn-glow btn-sm">
                          <PlayIcon size={14} />
                          <span>{t('PlayToday.Start')}</span>
                        </Link>
                        <Link
                          to={`/edit/${r.id}`}
                          className="icon-btn"
                          aria-label={`${t('Manage.Edit')} ${r.name}`}
                          title={t('Manage.Edit')}
                        >
                          <EditIcon size={15} />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      <AdBanner placement="dashboard" />
    </div>
  );
}
