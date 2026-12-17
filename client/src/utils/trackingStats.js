/**
 * Local-timezone Activity Tracking, Streaks, Calendar, Evolution & Schedule Helpers
 */

export function toLocalDateKey(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalDateKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysToLocalKey(key, deltaDays) {
  const dt = parseLocalDateKey(key);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateKey(dt);
}

/**
 * Calculates current and best consecutive-day streaks using LOCAL dates only.
 */
export function calculateLocalStreaks(sessions = [], now = new Date()) {
  const uniqueKeys = [...new Set(sessions.map((s) => toLocalDateKey(s.completedAt)).filter(Boolean))].sort();
  if (uniqueKeys.length === 0) return { currentStreak: 0, bestStreak: 0 };

  let bestStreak = 1;
  let running = 1;
  for (let i = 1; i < uniqueKeys.length; i++) {
    const expectedNext = addDaysToLocalKey(uniqueKeys[i - 1], 1);
    if (uniqueKeys[i] === expectedNext) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 1;
    }
  }

  const todayKey = toLocalDateKey(now);
  const yesterdayKey = addDaysToLocalKey(todayKey, -1);
  const latestKey = uniqueKeys[uniqueKeys.length - 1];

  let currentStreak = 0;
  if (latestKey === todayKey || latestKey === yesterdayKey) {
    currentStreak = 1;
    for (let i = uniqueKeys.length - 2; i >= 0; i--) {
      if (addDaysToLocalKey(uniqueKeys[i], 1) === uniqueKeys[i + 1]) {
        currentStreak += 1;
      } else {
        break;
      }
    }
  }

  return { currentStreak, bestStreak };
}

export function getStartOfLocalWeek(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const day = d.getDay() || 7; // Mon=1..Sun=7
  d.setDate(d.getDate() - (day - 1));
  return d;
}

export function computeTrackingAnalytics(sessions = [], now = new Date(), locale = undefined) {
  const totalSessions = sessions.length;
  const totalDurationSec = sessions.reduce((sum, s) => sum + (Number(s.totalDurationSec) || 0), 0);
  const avgDurationSec = totalSessions > 0 ? Math.round(totalDurationSec / totalSessions) : 0;

  const weekStart = getStartOfLocalWeek(now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  let weekSessions = 0;
  let weekDurationSec = 0;
  let monthSessions = 0;
  let monthDurationSec = 0;

  const routineCounts = new Map();
  const activityCounts = new Map();
  const activityDurationSec = new Map();

  for (const s of sessions) {
    const dt = new Date(s.completedAt);
    const dur = Number(s.totalDurationSec) || 0;
    if (!Number.isNaN(dt.getTime())) {
      if (dt >= weekStart) {
        weekSessions += 1;
        weekDurationSec += dur;
      }
      if (dt >= monthStart) {
        monthSessions += 1;
        monthDurationSec += dur;
      }
    }

    const rName = s.routineName || 'Routine';
    routineCounts.set(rName, (routineCounts.get(rName) || 0) + 1);

    const act = s.activity || 'general';
    activityCounts.set(act, (activityCounts.get(act) || 0) + 1);
    activityDurationSec.set(act, (activityDurationSec.get(act) || 0) + dur);
  }

  const topRoutines = [...routineCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const topActivities = [...activityDurationSec.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, durationSec]) => ({
      name,
      durationSec,
      count: activityCounts.get(name) || 0
    }));

  // Last 6 weeks evolution
  const weeklyEvolution = [];
  for (let w = 5; w >= 0; w--) {
    const start = new Date(weekStart);
    start.setDate(start.getDate() - w * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const matching = sessions.filter((s) => {
      const d = new Date(s.completedAt);
      return d >= start && d < end;
    });
    weeklyEvolution.push({
      label: `${start.getMonth() + 1}/${start.getDate()}`,
      sessions: matching.length,
      minutes: Math.round(matching.reduce((acc, s) => acc + (Number(s.totalDurationSec) || 0), 0) / 60)
    });
  }

  // Last 6 months evolution
  const monthlyEvolution = [];
  for (let m = 5; m >= 0; m--) {
    const start = new Date(now.getFullYear(), now.getMonth() - m, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth() - m + 1, 1, 0, 0, 0, 0);
    const matching = sessions.filter((s) => {
      const d = new Date(s.completedAt);
      return d >= start && d < end;
    });
    monthlyEvolution.push({
      label: start.toLocaleDateString(locale, { month: 'short' }),
      sessions: matching.length,
      minutes: Math.round(matching.reduce((acc, s) => acc + (Number(s.totalDurationSec) || 0), 0) / 60)
    });
  }

  const { currentStreak, bestStreak } = calculateLocalStreaks(sessions, now);

  return {
    totalSessions,
    totalDurationSec,
    avgDurationSec,
    weekSessions,
    weekDurationSec,
    monthSessions,
    monthDurationSec,
    currentStreak,
    bestStreak,
    topRoutines,
    topActivities,
    weeklyEvolution,
    monthlyEvolution
  };
}

export function buildMonthCalendarCells(year, monthIndex, sessions = []) {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = (firstDay.getDay() + 6) % 7; // Mon=0..Sun=6
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const byDate = new Map();
  for (const s of sessions) {
    const key = toLocalDateKey(s.completedAt);
    if (!key) continue;
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(s);
  }

  const cells = [];
  for (let i = 0; i < startWeekday; i++) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const daySessions = byDate.get(dateKey) || [];
    const totalSec = daySessions.reduce((sum, s) => sum + (Number(s.totalDurationSec) || 0), 0);
    cells.push({
      day,
      dateKey,
      sessions: daySessions,
      count: daySessions.length,
      totalSec
    });
  }
  return cells;
}

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function isRoutineScheduledOnDate(routine, dateObj) {
  const sched = routine?.schedule;
  if (!sched || sched.isActive === false) return false;
  if (!Array.isArray(sched.daysOfWeek) || sched.daysOfWeek.length === 0) return false;

  const dateKey = toLocalDateKey(dateObj);
  if (sched.startDate && dateKey < sched.startDate) return false;
  if (sched.endDate && dateKey > sched.endDate) return false;

  const dayKey = DAY_KEYS[dateObj.getDay()];
  return sched.daysOfWeek.includes(dayKey);
}

