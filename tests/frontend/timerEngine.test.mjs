import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TIMER_STATUS,
  createTimerState,
  startTimerState,
  pauseTimerState,
  resumeTimerState,
  restartCurrentInterval,
  jumpToInterval,
  advanceTimerState
} from '../../client/src/utils/timerEngine.js';

const sampleQueue = [
  { id: '1', duration: 10, unit: 'seconds', type: 'warmup', description: 'Warmup' },
  { id: '2', duration: 5, unit: 'seconds', type: 'work', description: 'Sprint' },
  { id: '3', duration: 5, unit: 'seconds', type: 'rest', description: 'Rest' }
];

test('timestamp-based timer handles prep countdown, pauses, and resumes without drift', () => {
  let state = createTimerState(sampleQueue, { prepSec: 3 });
  assert.equal(state.status, TIMER_STATUS.IDLE);

  state = startTimerState(state, 1000);
  assert.equal(state.status, TIMER_STATUS.PREP);
  assert.equal(state.prepRemainingMs, 3000);

  // Advance 2.2s into prep
  let res = advanceTimerState(state, 3200, 3);
  state = res.state;
  assert.equal(state.status, TIMER_STATUS.PREP);
  assert.equal(state.prepRemainingMs, 800);

  // Advance 1.8s -> finishes prep (800ms) and enters interval 0 with 1000ms elapsed
  res = advanceTimerState(state, 5000, 3);
  state = res.state;
  assert.equal(state.status, TIMER_STATUS.RUNNING);
  assert.equal(state.currentIdx, 0);
  assert.equal(state.intervalRemainingMs, 9000);
  assert.equal(state.elapsedTotalMs, 1000);
  assert.ok(res.events.some((e) => e.type === 'interval_start'));

  // Pause at 7000ms (2s later -> 7000ms left)
  state = pauseTimerState(state, 7000);
  assert.equal(state.status, TIMER_STATUS.PAUSED);
  assert.equal(state.intervalRemainingMs, 7000);

  // Sit paused for 60 seconds -> remaining stays 7000ms
  state = resumeTimerState(state, 67000);
  assert.equal(state.status, TIMER_STATUS.RUNNING);
  assert.equal(state.intervalRemainingMs, 7000);
});

test('handles long main-thread lag or background sleep across multiple intervals accurately', () => {
  let state = createTimerState(sampleQueue, { prepSec: 0 });
  state = startTimerState(state, 0);

  // Simulate 16 seconds passing in a single tick (consumes 10s warmup + 5s sprint + 1s into rest)
  const { state: next, events } = advanceTimerState(state, 16000, 3);
  assert.equal(next.status, TIMER_STATUS.RUNNING);
  assert.equal(next.currentIdx, 2);
  assert.equal(next.intervalRemainingMs, 4000);
  assert.equal(next.elapsedTotalMs, 16000);
  assert.equal(events.filter((e) => e.type === 'interval_change').length, 2);

  // Finish remaining 4 seconds
  const doneRes = advanceTimerState(next, 20000, 3);
  assert.equal(doneRes.state.status, TIMER_STATUS.DONE);
  assert.equal(doneRes.state.elapsedTotalMs, 20000);
  assert.ok(doneRes.events.some((e) => e.type === 'complete'));
});

test('supports restart, skip, and previous interval controls cleanly', () => {
  let state = createTimerState(sampleQueue, { prepSec: 0 });
  state = startTimerState(state, 0);
  state = advanceTimerState(state, 4000, 3).state;
  assert.equal(state.intervalRemainingMs, 6000);

  state = restartCurrentInterval(state, 4000);
  assert.equal(state.intervalRemainingMs, 10000);

  state = jumpToInterval(state, 1, 4000, { markSkipped: true });
  assert.equal(state.currentIdx, 1);
  assert.equal(state.skippedCount, 1);
  assert.equal(state.intervalRemainingMs, 5000);

  state = jumpToInterval(state, 0, 4000, { markSkipped: false });
  assert.equal(state.currentIdx, 0);
  assert.equal(state.intervalRemainingMs, 10000);
});

