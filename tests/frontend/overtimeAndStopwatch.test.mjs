import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TIMER_STATUS,
  createTimerState,
  startTimerState,
  advanceTimerState,
  jumpToInterval,
  resolveIntervalMode
} from '../../client/src/utils/timerEngine.js';
import {
  STOPWATCH_STATUS,
  createStopwatchState,
  startStopwatch,
  pauseStopwatch,
  resumeStopwatch,
  recordStopwatchLap,
  finishStopwatch,
  getStopwatchElapsedMs,
  formatStopwatchClock,
  getActivityEmoji
} from '../../client/src/utils/stopwatchEngine.js';
import { normalizeItems } from '../../client/src/utils/routineCalculations.js';
import { computeTrackingAnalytics } from '../../client/src/utils/trackingStats.js';
import { isAdAllowedOnRoute } from '../../client/src/services/adsPolicy.js';

test('Confirm-advance (overtime) holds interval at 00:00, tracks real overtime, and logs actual per-interval duration', () => {
  const queue = [
    { id: 'iv1', duration: 10, unit: 'seconds', completionMode: 'confirm', type: 'work', description: 'Scales' },
    { id: 'iv2', duration: 5, unit: 'seconds', completionMode: 'timed', type: 'rest', description: 'Rest' }
  ];

  let state = createTimerState(queue, { prepSec: 0 });
  state = startTimerState(state, 0);

  // Advance 10s + 15s overtime = 25s total -> stays on iv1 in overtime!
  const res1 = advanceTimerState(state, 25000, 3);
  assert.equal(res1.state.status, TIMER_STATUS.RUNNING);
  assert.equal(res1.state.currentIdx, 0);
  assert.equal(res1.state.isOvertime, true);
  assert.equal(res1.state.intervalRemainingMs, 0);
  assert.equal(res1.state.overtimeMs, 15000);
  assert.equal(res1.state.overtimeTotalMs, 15000);
  assert.equal(res1.state.currentIntervalElapsedMs, 25000);
  assert.equal(res1.state.elapsedTotalMs, 25000);
  assert.ok(res1.events.some((e) => e.type === 'interval_target_reached'));

  // Advance another 5s while still in overtime -> does NOT re-emit target_reached, keeps accumulating real time
  const res2 = advanceTimerState(res1.state, 30000, 3);
  assert.equal(res2.events.length, 0);
  assert.equal(res2.state.overtimeMs, 20000);
  assert.equal(res2.state.currentIntervalElapsedMs, 30000);
  assert.equal(res2.state.elapsedTotalMs, 30000);

  // User confirms advance -> logs 30s actual (10s planned + 20s overtime) and moves cleanly to iv2
  const next = jumpToInterval(res2.state, 1, 30000, { markCompleted: true, markSkipped: false });
  assert.equal(next.currentIdx, 1);
  assert.equal(next.isOvertime, false);
  assert.equal(next.overtimeMs, 0);
  assert.equal(next.overtimeTotalMs, 20000);
  assert.equal(next.completedCount, 1);
  assert.equal(next.skippedCount, 0);
  assert.equal(next.intervalLog.length, 1);
  assert.deepEqual(next.intervalLog[0], {
    index: 0,
    intervalId: 'iv1',
    label: 'Scales',
    plannedSec: 10,
    actualSec: 30,
    overtimeSec: 20,
    skipped: false
  });
});

test('Routine-level manualAdvance upgrades timed intervals to confirm mode while keeping auto-rests strict', () => {
  const workIv = { id: 'w1', duration: 20, unit: 'seconds', completionMode: 'timed', type: 'work' };
  const autoRestIv = { id: 'r1', duration: 10, unit: 'seconds', completionMode: 'timed', type: 'rest', isAutoRest: true };

  assert.equal(resolveIntervalMode(workIv, false), 'timed');
  assert.equal(resolveIntervalMode(workIv, true), 'confirm');
  assert.equal(resolveIntervalMode(autoRestIv, true), 'timed');

  const norm = normalizeItems([{ id: 'c1', itemType: 'interval', duration: 45, unit: 'seconds', completionMode: 'confirm', type: 'work' }]);
  assert.equal(norm[0].completionMode, 'confirm');
});

test('Stopwatch engine tracks elapsed time without drift, supports pause/resume/laps, and feeds Tracking analytics', () => {
  let sw = createStopwatchState({ activityId: 'music', activityName: 'Music & Guitar' });
  assert.equal(sw.status, STOPWATCH_STATUS.IDLE);

  sw = startStopwatch(sw, 1000);
  assert.equal(getStopwatchElapsedMs(sw, 61000), 60000);

  sw = recordStopwatchLap(sw, 61000, 'Warmup');
  assert.equal(sw.laps.length, 1);
  assert.equal(sw.laps[0].splitMs, 60000);

  sw = pauseStopwatch(sw, 91000);
  assert.equal(sw.status, STOPWATCH_STATUS.PAUSED);
  assert.equal(getStopwatchElapsedMs(sw, 500000), 90000); // stays paused!

  sw = resumeStopwatch(sw, 500000);
  sw = recordStopwatchLap(sw, 530000, 'Solo');
  assert.equal(sw.laps.length, 2);
  assert.equal(sw.laps[1].totalMs, 120000);
  assert.equal(sw.laps[1].splitMs, 60000);

  sw = finishStopwatch(sw, 530000);
  assert.equal(sw.status, STOPWATCH_STATUS.DONE);
  assert.equal(formatStopwatchClock(sw.accumulatedMs), '02:00');
  assert.equal(formatStopwatchClock(3665000), '01:01:05');
  assert.equal(getActivityEmoji('music'), '🎸');
  assert.equal(isAdAllowedOnRoute('/stopwatch'), false);

  // Verify saved stopwatch session counts in Tracking analytics & activity breakdown
  const now = new Date(2026, 11, 26, 19, 30, 0);
  const analytics = computeTrackingAnalytics(
    [
      {
        id: 'sw_1',
        routineId: null,
        routineName: 'Music & Guitar',
        activity: 'music',
        sessionType: 'stopwatch',
        completedAt: now.toISOString(),
        totalDurationSec: 120
      }
    ],
    now
  );
  assert.equal(analytics.totalSessions, 1);
  assert.equal(analytics.totalDurationSec, 120);
  assert.equal(analytics.currentStreak, 1);
  assert.equal(analytics.topActivities[0].name, 'music');
  assert.equal(analytics.topActivities[0].durationSec, 120);
});
