/**
 * Pure Timestamp-Based Free Stopwatch Engine
 * Drift-free elapsed tracking, pause/resume, lap recording, and activity icon resolution.
 */

export const STOPWATCH_STATUS = {
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  DONE: 'done'
};

export function createStopwatchState(options = {}) {
  return {
    status: STOPWATCH_STATUS.IDLE,
    activityId: options.activityId || '',
    activityName: options.activityName || '',
    accumulatedMs: 0,
    startedAnchorMs: null,
    sessionStartedAtIso: null,
    laps: []
  };
}

export function getStopwatchElapsedMs(state, nowMs = Date.now()) {
  if (!state) return 0;
  if (state.status === STOPWATCH_STATUS.RUNNING && state.startedAnchorMs !== null) {
    return Math.max(0, (state.accumulatedMs || 0) + Math.max(0, nowMs - state.startedAnchorMs));
  }
  return Math.max(0, state.accumulatedMs || 0);
}

export function startStopwatch(state, nowMs = Date.now()) {
  return {
    ...state,
    status: STOPWATCH_STATUS.RUNNING,
    accumulatedMs: 0,
    startedAnchorMs: nowMs,
    sessionStartedAtIso: new Date(nowMs).toISOString(),
    laps: []
  };
}

export function pauseStopwatch(state, nowMs = Date.now()) {
  if (state.status !== STOPWATCH_STATUS.RUNNING) return state;
  const elapsed = getStopwatchElapsedMs(state, nowMs);
  return {
    ...state,
    status: STOPWATCH_STATUS.PAUSED,
    accumulatedMs: elapsed,
    startedAnchorMs: null
  };
}

export function resumeStopwatch(state, nowMs = Date.now()) {
  if (state.status !== STOPWATCH_STATUS.PAUSED) return state;
  return {
    ...state,
    status: STOPWATCH_STATUS.RUNNING,
    startedAnchorMs: nowMs
  };
}

export function recordStopwatchLap(state, nowMs = Date.now(), label = '') {
  if (state.status !== STOPWATCH_STATUS.RUNNING && state.status !== STOPWATCH_STATUS.PAUSED) {
    return state;
  }
  const totalMs = getStopwatchElapsedMs(state, nowMs);
  const prevTotalMs = state.laps.length > 0 ? state.laps[state.laps.length - 1].totalMs : 0;
  const splitMs = Math.max(0, totalMs - prevTotalMs);
  const nextLap = {
    index: state.laps.length + 1,
    totalMs,
    splitMs,
    label: String(label || '').trim()
  };
  return {
    ...state,
    laps: [...state.laps, nextLap]
  };
}

export function finishStopwatch(state, nowMs = Date.now()) {
  const finalMs = getStopwatchElapsedMs(state, nowMs);
  return {
    ...state,
    status: STOPWATCH_STATUS.DONE,
    accumulatedMs: finalMs,
    startedAnchorMs: null
  };
}

export function formatStopwatchClock(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function getActivityEmoji(activityIdOrName = '') {
  const key = String(activityIdOrName || '').toLowerCase();
  if (key.includes('hiit')) return '⚡';
  if (key.includes('tabata')) return '🔥';
  if (key.includes('box')) return '🥊';
  if (key.includes('strength') || key.includes('fuerza') || key.includes('gym') || key.includes('pesa')) return '🏋️';
  if (key.includes('cardio') || key.includes('run') || key.includes('corr') || key.includes('bici') || key.includes('cycl')) return '🏃';
  if (key.includes('music') || key.includes('guit') || key.includes('piano') || key.includes('drum') || key.includes('músic')) return '🎸';
  if (key.includes('focus') || key.includes('breath') || key.includes('resp') || key.includes('enfoq') || key.includes('estud')) return '🌬️';
  if (key.includes('mobil') || key.includes('stretch') || key.includes('yoga') || key.includes('estir')) return '🧘';
  if (key.includes('swim') || key.includes('natac')) return '🏊';
  return '⏱️';
}
