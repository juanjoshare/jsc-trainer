/**
 * Post-Session Performance Capture, Live BPM Persistence & Peak-End Celebration Utilities
 */
import {
  TOOL_TYPES,
  getActiveMetronomeTool,
  getToolByType,
  clampBpm,
  computeRoundMetronomeBpm
} from './intervalTools.js';
import { computeTrackingAnalytics } from './trackingStats.js';

/**
 * Collects metronome BPM adjustments and rep counter totals from a completed/partial playback run.
 * When an interval repeats across multiple section rounds, the last round's effective BPM is kept
 * as the target BPM update for that underlying interval ID.
 */
export function collectSessionPerformance({ queue = [], bpmOverrides = {}, repCountsByIdx = {} } = {}) {
  const bpmByIntervalId = new Map();
  const repEntries = [];
  let totalReps = 0;

  queue.forEach((iv, idx) => {
    if (!iv || iv.isAutoRest) return;

    const metro = getActiveMetronomeTool(iv);
    if (metro) {
      const baseBpm = clampBpm(metro.config?.bpm ?? 120);
      const roundBpm = computeRoundMetronomeBpm(metro.config, iv.roundIndex || 1);
      const hasOverride = Object.prototype.hasOwnProperty.call(bpmOverrides || {}, idx);
      const usedBpm = clampBpm(hasOverride ? bpmOverrides[idx] : roundBpm);
      const intervalId = iv.id;
      const label = (iv.description || iv.sectionName || iv.type || 'Interval').trim();

      const existing = bpmByIntervalId.get(intervalId);
      if (!existing || hasOverride || usedBpm > existing.usedBpm) {
        bpmByIntervalId.set(intervalId, {
          intervalId,
          label,
          baseBpm,
          usedBpm,
          manualOverride: Boolean(hasOverride) || Boolean(existing?.manualOverride)
        });
      }
    }

    const repCount = Number((repCountsByIdx || {})[idx] || 0);
    if (repCount > 0) {
      const rc = getToolByType(iv, TOOL_TYPES.REP_COUNTER);
      const unitLabel = rc?.config?.unitLabel || 'reps';
      const label = (iv.description || iv.type || 'Interval').trim();
      repEntries.push({
        intervalId: iv.id,
        label,
        count: repCount,
        unitLabel
      });
      totalReps += repCount;
    }
  });

  const bpmIntervals = [...bpmByIntervalId.values()];
  const bpmUpdates = bpmIntervals
    .filter((entry) => entry.manualOverride && entry.usedBpm !== entry.baseBpm)
    .map((entry) => ({
      intervalId: entry.intervalId,
      label: entry.label,
      oldBpm: entry.baseBpm,
      newBpm: entry.usedBpm,
      delta: entry.usedBpm - entry.baseBpm
    }));

  let bpmSummary = null;
  if (bpmIntervals.length > 0) {
    const bpms = bpmIntervals.map((e) => e.usedBpm);
    const maxBpm = Math.max(...bpms);
    const minBpm = Math.min(...bpms);
    const avgBpm = Math.round(bpms.reduce((sum, v) => sum + v, 0) / bpms.length);
    bpmSummary = {
      avgBpm,
      maxBpm,
      minBpm,
      intervals: bpmIntervals
    };
  }

  const repSummary =
    repEntries.length > 0
      ? {
          totalReps,
          entries: repEntries
        }
      : null;

  return {
    bpmUpdates,
    bpmSummary,
    repSummary
  };
}

/**
 * Recursively applies live BPM updates to matching interval IDs inside routine.items
 * without mutating the original tree.
 */
export function applyBpmUpdatesToRoutineItems(items = [], bpmUpdates = []) {
  if (!Array.isArray(items) || !Array.isArray(bpmUpdates) || bpmUpdates.length === 0) {
    return { items: Array.isArray(items) ? items : [], updatedCount: 0 };
  }

  const updateMap = new Map();
  for (const u of bpmUpdates) {
    if (u && u.intervalId && Number.isFinite(Number(u.newBpm))) {
      updateMap.set(u.intervalId, clampBpm(u.newBpm));
    }
  }
  if (updateMap.size === 0) {
    return { items, updatedCount: 0 };
  }

  let updatedCount = 0;

  function walk(list) {
    return list.map((item) => {
      if (!item) return item;
      if (item.itemType === 'section') {
        return {
          ...item,
          items: walk(Array.isArray(item.items) ? item.items : [])
        };
      }

      const targetBpm = updateMap.get(item.id);
      if (targetBpm === undefined || !Array.isArray(item.tools)) {
        return item;
      }

      let intervalChanged = false;
      const nextTools = item.tools.map((tool) => {
        if (tool && tool.type === TOOL_TYPES.METRONOME && tool.enabled !== false) {
          const currentBpm = clampBpm(tool.config?.bpm ?? 120);
          if (currentBpm !== targetBpm) {
            intervalChanged = true;
            return {
              ...tool,
              config: {
                ...(tool.config || {}),
                bpm: targetBpm
              }
            };
          }
        }
        return tool;
      });

      if (intervalChanged) {
        updatedCount += 1;
        return {
          ...item,
          tools: nextTools
        };
      }
      return item;
    });
  }

  const nextItems = walk(items);
  return { items: nextItems, updatedCount };
}

function getSessionRoutineKey(session) {
  if (!session) return '';
  return session.routineId || (session.routineName ? `name:${session.routineName.trim().toLowerCase()}` : '');
}

/**
 * Computes Peak-End celebration insights right after finishing a session:
 * - Current & best streak (and whether a new best streak was just set)
 * - Weekly session & minutes goal progress (and whether goal was just reached)
 * - Routine session count & new BPM / Reps personal records
 */
export function computeSessionCelebration({
  previousSessions = [],
  currentSession = null,
  config = {},
  now = new Date()
} = {}) {
  const safePrev = Array.isArray(previousSessions)
    ? previousSessions.filter((s) => s && (!currentSession?.id || s.id !== currentSession.id))
    : [];

  const allSessions = currentSession ? [...safePrev, currentSession] : safePrev;

  const prevAnalytics = computeTrackingAnalytics(safePrev, now);
  const nextAnalytics = computeTrackingAnalytics(allSessions, now);

  const weeklySessionGoal = Math.max(1, Number(config?.weeklySessionGoal) || 3);
  const weeklyMinutesGoal = Math.max(5, Number(config?.weeklyMinutesGoal) || 90);
  const weekMinutes = Math.round(nextAnalytics.weekDurationSec / 60);
  const weekGoalPct = Math.min(100, Math.round((nextAnalytics.weekSessions / weeklySessionGoal) * 100));
  const weekMinutesPct = Math.min(100, Math.round((weekMinutes / weeklyMinutesGoal) * 100));

  const weekGoalReachedJustNow =
    nextAnalytics.weekSessions >= weeklySessionGoal && prevAnalytics.weekSessions < weeklySessionGoal;

  const isNewBestStreak =
    nextAnalytics.currentStreak >= 2 &&
    nextAnalytics.currentStreak >= nextAnalytics.bestStreak &&
    nextAnalytics.currentStreak > prevAnalytics.bestStreak;

  const currentKey = getSessionRoutineKey(currentSession);
  const matchingPrev = currentKey
    ? safePrev.filter((s) => getSessionRoutineKey(s) === currentKey)
    : [];
  const routineSessionCount = matchingPrev.length + (currentSession ? 1 : 0);

  let bpmRecord = null;
  const curMaxBpm = Number(currentSession?.performance?.bpmSummary?.maxBpm || 0);
  if (curMaxBpm > 0) {
    const prevBpms = matchingPrev
      .map((s) => Number(s?.performance?.bpmSummary?.maxBpm || 0))
      .filter((v) => v > 0);
    const previousMaxBpm = prevBpms.length > 0 ? Math.max(...prevBpms) : 0;
    const isNewRecord = previousMaxBpm > 0 && curMaxBpm > previousMaxBpm;
    bpmRecord = {
      isNewRecord,
      currentMaxBpm: curMaxBpm,
      previousMaxBpm,
      delta: previousMaxBpm > 0 ? curMaxBpm - previousMaxBpm : 0
    };
  }

  let repsRecord = null;
  const curTotalReps = Number(currentSession?.performance?.repSummary?.totalReps || 0);
  if (curTotalReps > 0) {
    const prevReps = matchingPrev
      .map((s) => Number(s?.performance?.repSummary?.totalReps || 0))
      .filter((v) => v > 0);
    const previousMaxReps = prevReps.length > 0 ? Math.max(...prevReps) : 0;
    const isNewRecord = previousMaxReps > 0 && curTotalReps > previousMaxReps;
    repsRecord = {
      isNewRecord,
      currentTotalReps: curTotalReps,
      previousMaxReps,
      delta: previousMaxReps > 0 ? curTotalReps - previousMaxReps : 0
    };
  }

  let headlineKey = 'completed';
  if (bpmRecord?.isNewRecord) {
    headlineKey = 'new_bpm_record';
  } else if (repsRecord?.isNewRecord) {
    headlineKey = 'new_reps_record';
  } else if (weekGoalReachedJustNow) {
    headlineKey = 'weekly_goal_reached';
  } else if (isNewBestStreak) {
    headlineKey = 'new_streak_record';
  } else if (allSessions.length === 1) {
    headlineKey = 'first_session';
  } else if (nextAnalytics.currentStreak >= 2) {
    headlineKey = 'streak_active';
  }

  return {
    currentStreak: nextAnalytics.currentStreak,
    bestStreak: nextAnalytics.bestStreak,
    isNewBestStreak,
    weekSessions: nextAnalytics.weekSessions,
    weeklySessionGoal,
    weekGoalPct,
    weekGoalReachedJustNow,
    weekMinutes,
    weeklyMinutesGoal,
    weekMinutesPct,
    routineSessionCount,
    bpmRecord,
    repsRecord,
    headlineKey
  };
}

/**
 * Lists unique routines that have at least one session with BPM or Reps recorded,
 * ordered by most recently trained.
 */
export function getProgressableRoutines(sessions = []) {
  const byKey = new Map();
  const sortedDesc = [...(sessions || [])].sort(
    (a, b) => new Date(b?.completedAt || 0) - new Date(a?.completedAt || 0)
  );

  for (const s of sortedDesc) {
    const hasBpm = Number(s?.performance?.bpmSummary?.maxBpm || 0) > 0;
    const hasReps = Number(s?.performance?.repSummary?.totalReps || 0) > 0;
    if (!hasBpm && !hasReps) continue;

    const key = getSessionRoutineKey(s);
    if (!key) continue;

    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        routineId: s.routineId || null,
        routineName: s.routineName || 'Routine',
        hasBpm,
        hasReps,
        count: 1,
        latestAt: s.completedAt
      });
    } else {
      const entry = byKey.get(key);
      entry.count += 1;
      entry.hasBpm = entry.hasBpm || hasBpm;
      entry.hasReps = entry.hasReps || hasReps;
    }
  }

  return [...byKey.values()];
}

/**
 * Builds a chronological progression series (last 12 sessions) for a given routine key.
 */
export function computeRoutineProgressionSeries(sessions = [], routineKey, limit = 12) {
  if (!routineKey) {
    return { points: [], bpmDelta: 0, repsDelta: 0, bestBpm: 0, bestReps: 0, hasBpm: false, hasReps: false };
  }

  const matching = (sessions || [])
    .filter((s) => {
      if (!s) return false;
      const key = getSessionRoutineKey(s);
      const hasData =
        Number(s?.performance?.bpmSummary?.maxBpm || 0) > 0 ||
        Number(s?.performance?.repSummary?.totalReps || 0) > 0;
      return hasData && (key === routineKey || s.routineId === routineKey);
    })
    .sort((a, b) => new Date(a.completedAt || 0) - new Date(b.completedAt || 0))
    .slice(-Math.max(1, limit));

  const points = matching.map((s) => {
    const dt = new Date(s.completedAt);
    const label = Number.isNaN(dt.getTime()) ? '' : `${dt.getMonth() + 1}/${dt.getDate()}`;
    return {
      sessionId: s.id,
      completedAt: s.completedAt,
      label,
      maxBpm: Number(s?.performance?.bpmSummary?.maxBpm || 0) || null,
      avgBpm: Number(s?.performance?.bpmSummary?.avgBpm || 0) || null,
      totalReps: Number(s?.performance?.repSummary?.totalReps || 0) || null,
      durationSec: Number(s.totalDurationSec || 0)
    };
  });

  const bpmVals = points.map((p) => p.maxBpm).filter((v) => v !== null);
  const repVals = points.map((p) => p.totalReps).filter((v) => v !== null);

  const bestBpm = bpmVals.length > 0 ? Math.max(...bpmVals) : 0;
  const bestReps = repVals.length > 0 ? Math.max(...repVals) : 0;
  const bpmDelta = bpmVals.length >= 2 ? bpmVals[bpmVals.length - 1] - bpmVals[0] : 0;
  const repsDelta = repVals.length >= 2 ? repVals[repVals.length - 1] - repVals[0] : 0;

  return {
    points,
    bpmDelta,
    repsDelta,
    bestBpm,
    bestReps,
    hasBpm: bpmVals.length > 0,
    hasReps: repVals.length > 0
  };
}
