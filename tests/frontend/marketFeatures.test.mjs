import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuickRoutine, QUICK_BUILDER_MODES } from '../../client/src/utils/quickRoutineBuilder.js';
import { buildRoutineIcsCalendar, buildNativeReminderPayloads } from '../../client/src/utils/scheduleReminders.js';
import { computeRoundMetronomeBpm, getIntervalToolBadges, TOOL_TYPES } from '../../client/src/utils/intervalTools.js';
import {
  TIMER_STATUS,
  createTimerState,
  startTimerState,
  advanceTimerState,
  jumpToInterval
} from '../../client/src/utils/timerEngine.js';
import { validateRoutineStructure, flattenRoutineItems } from '../../client/src/utils/routineCalculations.js';
import { collectSessionPerformance } from '../../client/src/utils/sessionProgression.js';

test('Quick Routine Builder generates valid routines for all 4 presets', () => {
  assert.equal(QUICK_BUILDER_MODES.length, 4);

  for (const mode of QUICK_BUILDER_MODES) {
    const built = buildQuickRoutine(mode, {}, 'es');
    const errors = validateRoutineStructure(built);
    assert.deepEqual(errors, [], `Mode ${mode} should produce a valid routine`);
    const flat = flattenRoutineItems(built);
    assert.ok(flat.length >= 2, `Mode ${mode} should have multiple intervals`);
  }

  // Music ramp preset includes metronome with rampBpmPerRound
  const music = buildQuickRoutine('music_ramp', { startBpm: 95, rampBpmPerRound: 5, rounds: 4, rampMaxBpm: 115 }, 'en');
  const sec = music.items.find((i) => i.itemType === 'section');
  assert.equal(sec.repetitions, 4);
  const metro = sec.items[0].tools.find((t) => t.type === TOOL_TYPES.METRONOME);
  assert.equal(metro.config.bpm, 95);
  assert.equal(metro.config.rampBpmPerRound, 5);
  assert.equal(metro.config.rampMaxBpm, 115);
});

test('computeRoundMetronomeBpm auto-ramps BPM per section round with safety cap and badge', () => {
  const cfg = { bpm: 90, rampBpmPerRound: 5, rampMaxBpm: 102 };
  assert.equal(computeRoundMetronomeBpm(cfg, 1), 90);
  assert.equal(computeRoundMetronomeBpm(cfg, 2), 95);
  assert.equal(computeRoundMetronomeBpm(cfg, 3), 100);
  assert.equal(computeRoundMetronomeBpm(cfg, 4), 102); // capped at rampMaxBpm

  // Negative ramp (cool down tempo)
  assert.equal(computeRoundMetronomeBpm({ bpm: 120, rampBpmPerRound: -10, rampMaxBpm: 95 }, 4), 95);

  const badges = getIntervalToolBadges({
    tools: [{ id: 'm1', type: TOOL_TYPES.METRONOME, enabled: true, config: cfg }]
  });
  assert.equal(badges[0].text, '90 BPM (+5/r)');

  // Session progression records peak ramped BPM without falsely flagging manual override
  const built = buildQuickRoutine('music_ramp', { startBpm: 90, rampBpmPerRound: 5, rounds: 3, rampMaxBpm: 140, includeWarmup: false, includeCooldown: false }, 'en');
  const queue = flattenRoutineItems(built);
  const perf = collectSessionPerformance({ queue, bpmOverrides: {}, repCountsByIdx: {} });
  assert.equal(perf.bpmSummary.maxBpm, 100);
  assert.equal(perf.bpmUpdates.length, 0);
});

test('Manual completion intervals count up indefinitely until user explicitly advances', () => {
  const queue = [
    { id: 'm1', duration: 30, unit: 'seconds', completionMode: 'manual', type: 'work', description: '12 Pull-ups' },
    { id: 't2', duration: 10, unit: 'seconds', completionMode: 'timed', type: 'rest', description: 'Rest' }
  ];

  let state = createTimerState(queue, { prepSec: 0 });
  state = startTimerState(state, 0);

  // Advance 90 seconds (far past 30s estimate) -> stays on interval 0 and counts up
  const res = advanceTimerState(state, 90000, 3);
  assert.equal(res.state.status, TIMER_STATUS.RUNNING);
  assert.equal(res.state.currentIdx, 0);
  assert.equal(res.state.manualElapsedMs, 90000);
  assert.equal(res.state.elapsedTotalMs, 90000);
  assert.equal(res.events.length, 0);

  // User taps "Complete interval" -> moves to interval 1 cleanly without marking skipped
  const next = jumpToInterval(res.state, 1, 90000, { markCompleted: true, markSkipped: false });
  assert.equal(next.currentIdx, 1);
  assert.equal(next.completedCount, 1);
  assert.equal(next.skippedCount, 0);
  assert.equal(next.manualElapsedMs, 0);
});

test('Schedule reminders generate valid RFC 5545 .ics calendar and native reminder payloads', () => {
  const routine = {
    id: 'r_sched_1',
    name: 'Morning Guitar Ramp',
    description: 'Daily speed session',
    schedule: {
      isActive: true,
      daysOfWeek: ['mon', 'wed', 'fri'],
      timeOfDay: '08:30',
      endDate: '2027-06-01'
    },
    items: [{ id: '1', itemType: 'interval', duration: 10, unit: 'minutes', type: 'work', description: 'Scales' }]
  };

  const ics = buildRoutineIcsCalendar(routine, {
    appOrigin: 'http://192.168.0.177:8017',
    now: new Date(2026, 11, 24, 2, 0, 0),
    alarmMinutesBefore: 10
  });

  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('SUMMARY:JSCTrainer: Morning Guitar Ramp'));
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270601T235959Z'));
  assert.ok(ics.includes('TRIGGER:-PT10M'));
  assert.ok(ics.includes('http://192.168.0.177:8017/playback/r_sched_1'));

  const nativePayloads = buildNativeReminderPayloads([routine]);
  assert.equal(nativePayloads.length, 3);
  assert.equal(nativePayloads[0].hour, 8);
  assert.equal(nativePayloads[0].minute, 30);
});
