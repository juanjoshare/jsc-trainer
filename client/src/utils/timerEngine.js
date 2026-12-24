import { intervalToSeconds } from './routineCalculations.js';

export const TIMER_STATUS = {
  IDLE: 'idle',
  PREP: 'prep',
  RUNNING: 'running',
  PAUSED: 'paused',
  DONE: 'done'
};

export function createTimerState(queue, options = {}) {
  const safeQueue = Array.isArray(queue) ? queue : [];
  const prepSec = Math.max(0, Number(options.prepSec) || 0);
  const firstDurMs = safeQueue.length > 0 ? intervalToSeconds(safeQueue[0]) * 1000 : 0;

  return {
    queue: safeQueue,
    status: TIMER_STATUS.IDLE,
    prePauseStatus: null,
    currentIdx: 0,
    prepTotalMs: prepSec * 1000,
    prepRemainingMs: prepSec * 1000,
    intervalDurationMs: firstDurMs,
    intervalRemainingMs: firstDurMs,
    manualElapsedMs: 0,
    elapsedTotalMs: 0,
    skippedCount: 0,
    completedCount: 0,
    lastAnchorMs: null,
    lastWarningSecond: null
  };
}

export function startTimerState(state, nowMs) {
  if (!state.queue.length) return state;
  if (state.prepTotalMs > 0) {
    return {
      ...state,
      status: TIMER_STATUS.PREP,
      prepRemainingMs: state.prepTotalMs,
      lastAnchorMs: nowMs,
      lastWarningSecond: null
    };
  }
  return {
    ...state,
    status: TIMER_STATUS.RUNNING,
    lastAnchorMs: nowMs,
    lastWarningSecond: null
  };
}

export function pauseTimerState(state, nowMs) {
  if (state.status !== TIMER_STATUS.RUNNING && state.status !== TIMER_STATUS.PREP) {
    return state;
  }
  const advanced = advanceTimerState(state, nowMs);
  if (advanced.state.status === TIMER_STATUS.DONE) return advanced.state;
  return {
    ...advanced.state,
    prePauseStatus: advanced.state.status,
    status: TIMER_STATUS.PAUSED,
    lastAnchorMs: null
  };
}

export function resumeTimerState(state, nowMs) {
  if (state.status !== TIMER_STATUS.PAUSED) return state;
  return {
    ...state,
    status: state.prePauseStatus === TIMER_STATUS.PREP ? TIMER_STATUS.PREP : TIMER_STATUS.RUNNING,
    prePauseStatus: null,
    lastAnchorMs: nowMs
  };
}

export function restartCurrentInterval(state, nowMs) {
  if (!state.queue.length || state.status === TIMER_STATUS.DONE) return state;
  const durMs = intervalToSeconds(state.queue[state.currentIdx]) * 1000;
  return {
    ...state,
    intervalDurationMs: durMs,
    intervalRemainingMs: durMs,
    manualElapsedMs: 0,
    lastAnchorMs: state.status === TIMER_STATUS.RUNNING ? nowMs : state.lastAnchorMs,
    lastWarningSecond: null
  };
}

export function jumpToInterval(state, targetIdx, nowMs, { markSkipped = false, markCompleted = false } = {}) {
  if (!state.queue.length) return state;
  if (targetIdx >= state.queue.length) {
    return {
      ...state,
      status: TIMER_STATUS.DONE,
      intervalRemainingMs: 0,
      manualElapsedMs: 0,
      skippedCount: state.skippedCount + (markSkipped ? 1 : 0),
      completedCount: state.completedCount + (markCompleted ? 1 : 0),
      lastAnchorMs: null
    };
  }
  const clampedIdx = Math.max(0, targetIdx);
  const durMs = intervalToSeconds(state.queue[clampedIdx]) * 1000;
  return {
    ...state,
    status: state.status === TIMER_STATUS.PREP ? TIMER_STATUS.RUNNING : state.status,
    currentIdx: clampedIdx,
    intervalDurationMs: durMs,
    intervalRemainingMs: durMs,
    manualElapsedMs: 0,
    skippedCount: state.skippedCount + (markSkipped ? 1 : 0),
    completedCount: state.completedCount + (markCompleted ? 1 : 0),
    lastAnchorMs: state.status === TIMER_STATUS.RUNNING || state.status === TIMER_STATUS.PREP ? nowMs : null,
    lastWarningSecond: null
  };
}

/**
 * Advances timer using real elapsed delta (nowMs - lastAnchorMs).
 * Handles arbitrary main-thread lag, rapid short intervals, and background suspension
 * without skipping state consistency or accumulating drift.
 */
export function advanceTimerState(state, nowMs, preChangeWarningSec = 3) {
  const events = [];
  if (state.status !== TIMER_STATUS.RUNNING && state.status !== TIMER_STATUS.PREP) {
    return { state, events };
  }

  const anchor = state.lastAnchorMs ?? nowMs;
  let deltaMs = Math.max(0, nowMs - anchor);
  let next = { ...state, lastAnchorMs: nowMs };

  if (next.status === TIMER_STATUS.PREP) {
    if (deltaMs < next.prepRemainingMs) {
      next.prepRemainingMs -= deltaMs;
      const secCeil = Math.ceil(next.prepRemainingMs / 1000);
      if (secCeil > 0 && secCeil <= 10 && secCeil !== next.lastWarningSecond) {
        next.lastWarningSecond = secCeil;
        events.push({ type: 'countdown_tick', seconds: secCeil });
      }
      return { state: next, events };
    }

    deltaMs -= next.prepRemainingMs;
    next.prepRemainingMs = 0;
    next.status = TIMER_STATUS.RUNNING;
    next.lastWarningSecond = null;
    events.push({ type: 'interval_start', index: next.currentIdx, interval: next.queue[next.currentIdx] });
  }

  // Consume delta across one or more intervals accurately
  while (deltaMs > 0 && next.status === TIMER_STATUS.RUNNING) {
    const curIv = next.queue[next.currentIdx];
    if (curIv?.completionMode === 'manual') {
      // Manual-completion interval: count up indefinitely until user explicitly completes/advances
      next.manualElapsedMs = (next.manualElapsedMs || 0) + deltaMs;
      next.elapsedTotalMs += deltaMs;
      deltaMs = 0;
      break;
    }

    if (deltaMs < next.intervalRemainingMs) {
      next.intervalRemainingMs -= deltaMs;
      next.elapsedTotalMs += deltaMs;
      deltaMs = 0;

      const secCeil = Math.ceil(next.intervalRemainingMs / 1000);
      if (preChangeWarningSec > 0 && secCeil > 0 && secCeil <= preChangeWarningSec && secCeil !== next.lastWarningSecond) {
        next.lastWarningSecond = secCeil;
        events.push({ type: 'pre_change_tick', seconds: secCeil, index: next.currentIdx });
      }
    } else {
      const consumed = next.intervalRemainingMs;
      next.elapsedTotalMs += consumed;
      deltaMs -= consumed;
      next.completedCount += 1;

      const nextIdx = next.currentIdx + 1;
      if (nextIdx >= next.queue.length) {
        next.status = TIMER_STATUS.DONE;
        next.intervalRemainingMs = 0;
        next.lastAnchorMs = null;
        events.push({ type: 'complete' });
        break;
      }

      const prevIv = next.queue[next.currentIdx];
      const nextIv = next.queue[nextIdx];
      const nextDurMs = intervalToSeconds(nextIv) * 1000;
      next.currentIdx = nextIdx;
      next.intervalDurationMs = nextDurMs;
      next.intervalRemainingMs = nextDurMs;
      next.manualElapsedMs = 0;
      next.lastWarningSecond = null;

      events.push({
        type: 'interval_change',
        prevIndex: nextIdx - 1,
        index: nextIdx,
        prevInterval: prevIv,
        interval: nextIv
      });
    }
  }

  return { state: next, events };
}

