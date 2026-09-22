import React, { useState, useEffect, useMemo } from 'react';
import { getSessions, deleteSession } from '../api';
import { useConfig } from '../contexts/ConfigContext';

// Helper to format duration like "1h 20m" or "45m"
function formatDuration(sec) {
  if (!sec) return '0m';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

// Calculate streak (consecutive days with at least one session)
function calculateStreak(sessions) {
  if (!sessions.length) return 0;
  
  // Get unique dates sorted descending
  const dates = [...new Set(sessions.map(s => {
    const d = new Date(s.completedAt);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }))].sort().reverse();
  
  if (!dates.length) return 0;

  const todayStr = new Date().toISOString().split('T')[0];
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayStr = yesterdayDate.toISOString().split('T')[0];

  let streak = 0;
  let currentDateObj = new Date(dates[0]);

  // Streak only counts if they worked out today or yesterday
  if (dates[0] !== todayStr && dates[0] !== yesterdayStr) {
      return 0;
  }
  
  streak = 1;
  for (let i = 1; i < dates.length; i++) {
    const prevDateObj = new Date(dates[i]);
    const diffTime = Math.abs(currentDateObj - prevDateObj);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
    
    if (diffDays === 1) {
        streak++;
        currentDateObj = prevDateObj;
    } else {
        break; // Streak broken
    }
  }
  return streak;
}

export default function Tracking({ showToast }) {
  const { t } = useConfig();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('week'); // 'day', 'week', 'month', 'year', 'last7', 'global'

  useEffect(() => {
    fetchSessions();
  }, [period]);

  const fetchSessions = async () => {
    setLoading(true);
    try {
      const now = new Date();
      let fromDate;

      switch (period) {
        case 'day':
          fromDate = new Date(now.setHours(0, 0, 0, 0));
          break;
        case 'week':
          const day = now.getDay() || 7; // Get current day number, converting Sun. to 7
          if (day !== 1) now.setHours(-24 * (day - 1)); // start of week (Monday)
          fromDate = new Date(now.setHours(0, 0, 0, 0));
          break;
        case 'month':
          fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
          break;
        case 'year':
          fromDate = new Date(now.getFullYear(), 0, 1);
          break;
        case 'last7':
          fromDate = new Date();
          fromDate.setDate(fromDate.getDate() - 7);
          fromDate.setHours(0, 0, 0, 0);
          break;
        case 'global':
        default:
          fromDate = null;
      }

      const data = await getSessions(fromDate ? fromDate.toISOString() : null, null);
      setSessions(data);
    } catch (err) {
      console.error(err);
      showToast('Failed to load sessions', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(t('Tracking.DeleteConfirm'))) return;
    try {
      await deleteSession(id);
      setSessions(prev => prev.filter(s => s.id !== id));
      showToast(t('Tracking.SessionDeleted'), 'success');
    } catch (err) {
      showToast(t('Toast.ErrorGeneric'), 'error');
    }
  };

  const stats = useMemo(() => {
    const totalSessions = sessions.length;
    const totalDurationSec = sessions.reduce((sum, s) => sum + s.totalDurationSec, 0);
    const avgDurationSec = totalSessions ? Math.round(totalDurationSec / totalSessions) : 0;
    const streak = calculateStreak(sessions);

    return {
      totalSessions,
      totalDurationSec,
      avgDurationSec,
      streak
    };
  }, [sessions]);

  // Group sessions by date string
  const groupedSessions = useMemo(() => {
    const groups = {};
    sessions.forEach(s => {
      const date = new Date(s.completedAt).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
      if (!groups[date]) groups[date] = [];
      groups[date].push(s);
    });
    return groups;
  }, [sessions]);

  const periods = [
    { id: 'day', label: t('Tracking.PeriodDay') },
    { id: 'week', label: t('Tracking.PeriodWeek') },
    { id: 'month', label: t('Tracking.PeriodMonth') },
    { id: 'year', label: t('Tracking.PeriodYear') },
    { id: 'last7', label: t('Tracking.PeriodLast7') },
    { id: 'global', label: t('Tracking.PeriodGlobal') }
  ];

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Tracking.Title')}</h1>
          <p className="page-subtitle">{t('Tracking.Subtitle')}</p>
        </div>
      </div>

      <div className="period-bar">
        {periods.map(p => (
          <button
            key={p.id}
            className={`period-pill ${period === p.id ? 'active' : ''}`}
            onClick={() => setPeriod(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">🏋️</div>
          <div className="stat-value">{stats.totalSessions}</div>
          <div className="stat-label">{t('Tracking.TotalSessions')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">⏱</div>
          <div className="stat-value">{formatDuration(stats.totalDurationSec)}</div>
          <div className="stat-label">{t('Tracking.TotalTime')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">📊</div>
          <div className="stat-value">{formatDuration(stats.avgDurationSec)}</div>
          <div className="stat-label">{t('Tracking.AvgDuration')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">🔥</div>
          <div className="stat-value">{stats.streak}</div>
          <div className="stat-label">{t('Tracking.Streak')}</div>
        </div>
      </div>

      <h2 style={{ fontSize: '1.2rem', marginBottom: '16px' }}>{t('Tracking.History')}</h2>

      {loading ? (
        <p style={{ color: 'var(--text-2)', textAlign: 'center', padding: 40 }}>Loading...</p>
      ) : sessions.length === 0 ? (
        <div className="empty-state" style={{ padding: '40px 20px' }}>
          <div className="empty-icon">📈</div>
          <p style={{ fontWeight: 600, color: 'var(--text)' }}>{t('Tracking.NoSessions')}</p>
          <p style={{ fontSize: '.9rem' }}>{t('Tracking.NoSessionsHint')}</p>
        </div>
      ) : (
        Object.entries(groupedSessions).map(([date, dateSessions]) => (
          <div key={date} className="session-group">
            <div className="session-group-date">{date}</div>
            {dateSessions.map(s => (
              <div key={s.id} className="session-row">
                <div className="session-color-dot" style={{ color: 'var(--primary)', backgroundColor: 'currentColor' }} />
                <div className="session-info">
                  <div className="session-name">{s.routineName}</div>
                  <div className="session-meta">
                    {s.activity && <span style={{ color: 'var(--primary)', fontWeight: 500 }}>{s.activity}</span>}
                    <span>{s.intervalCount} {t('Tracking.Intervals')}</span>
                    <span>{formatDuration(s.totalDurationSec)}</span>
                    <span>{new Date(s.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                </div>
                <div className="session-actions">
                  <button 
                    className="icon-btn danger" 
                    title="Delete Session" 
                    onClick={() => handleDelete(s.id)}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
