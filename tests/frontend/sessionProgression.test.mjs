import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectSessionPerformance,
  applyBpmUpdatesToRoutineItems,
  computeSessionCelebration,
  getProgressableRoutines,
  computeRoutineProgressionSeries
} from '../../client/src/utils/sessionProgression.js';
import { flattenRoutineItems } from '../../client/src/utils/routineCalculations.js';
import { TOOL_TYPES } from '../../client/src/utils/intervalTools.js';

function makeGuitarRoutine() {
  return {
    id: 'r_guitar_1',
    name: 'Guitar Technique 20m',
    activity: 'guitar',
    items: [
      {
        id: 'iv_warmup',
        itemType: 'interval',
        duration: 60,
        unit: 'seconds',
        type: 'warmup',
        description: 'Chromatic spider',
        tools: [
          {
            id: 't_metro_1',
            type: TOOL_TYPES.METRONOME,
            enabled: true,
            config: { bpm: 90, beatsPerBar: 4, sound: 'click', accentFirst: true, volume: 0.8 }
          }
        ]
      },
      {
        id: 'sec_scales',
        itemType: 'section',
        name: 'Pentatonic Speed',
        repetitions: 2,
        restBetweenRepsSec: 15,
        restAfterSectionSec: 0,
        items: [
          {
            id: 'iv_scale',
            itemType: 'interval',
            duration: 90,
            unit: 'seconds',
            type: 'work',
            description: 'Alternate picking 16ths',
            tools: [
              {
                id: 't_metro_2',
                type: TOOL_TYPES.METRONOME,
                enabled: true,
                config: { bpm: 100, beatsPerBar: 4, sound: 'woodblock', accentFirst: true, volume: 0.8 }
              },
              {
                id: 't_reps_1',
                type: TOOL_TYPES.REP_COUNTER,
                enabled: true,
                config: { targetReps: 10, unitLabel: 'runs' }
              }
            ]
          }
        ]
      }
    ]
  };
}

test('collectSessionPerformance captures live BPM adjustments and rep counts across repeated sections', () => {
  const routine = makeGuitarRoutine();
  const queue = flattenRoutineItems(routine);
  // Queue: [0] iv_warmup (90), [1] iv_scale round 1 (100), [2] auto-rest, [3] iv_scale round 2 (100)
  const bpmOverrides = {
    0: 95,
    1: 105,
    3: 112
  };
  const repCountsByIdx = {
    1: 8,
    3: 11
  };

  const perf = collectSessionPerformance({ queue, bpmOverrides, repCountsByIdx });

  assert.equal(perf.bpmUpdates.length, 2);
  assert.deepEqual(
    perf.bpmUpdates.map((u) => ({ id: u.intervalId, oldBpm: u.oldBpm, newBpm: u.newBpm, delta: u.delta })),
    [
      { id: 'iv_warmup', oldBpm: 90, newBpm: 95, delta: 5 },
      { id: 'iv_scale', oldBpm: 100, newBpm: 112, delta: 12 }
    ]
  );

  assert.ok(perf.bpmSummary);
  assert.equal(perf.bpmSummary.maxBpm, 112);
  assert.equal(perf.bpmSummary.minBpm, 95);
  assert.equal(perf.bpmSummary.avgBpm, Math.round((95 + 112) / 2));

  assert.ok(perf.repSummary);
  assert.equal(perf.repSummary.totalReps, 19);
  assert.equal(perf.repSummary.entries.length, 2);
});

test('applyBpmUpdatesToRoutineItems updates metronome BPM deeply across nested sections without mutating original', () => {
  const routine = makeGuitarRoutine();
  const updates = [
    { intervalId: 'iv_warmup', oldBpm: 90, newBpm: 95, delta: 5 },
    { intervalId: 'iv_scale', oldBpm: 100, newBpm: 112, delta: 12 }
  ];

  const { items: nextItems, updatedCount } = applyBpmUpdatesToRoutineItems(routine.items, updates);
  assert.equal(updatedCount, 2);
  assert.equal(nextItems[0].tools[0].config.bpm, 95);
  assert.equal(nextItems[1].items[0].tools[0].config.bpm, 112);
  // Original remains untouched
  assert.equal(routine.items[0].tools[0].config.bpm, 90);
  assert.equal(routine.items[1].items[0].tools[0].config.bpm, 100);
});

test('computeSessionCelebration detects new BPM record, weekly goal completion, and streak progress', () => {
  const now = new Date(2026, 11, 9, 18, 0, 0); // Wed Dec 9, 2026
  const priorSessions = [
    {
      id: 's1',
      routineId: 'r_guitar_1',
      routineName: 'Guitar Technique 20m',
      completedAt: new Date(2026, 11, 7, 18, 0, 0).toISOString(), // Mon
      totalDurationSec: 1200,
      performance: { bpmSummary: { maxBpm: 104, avgBpm: 98, minBpm: 90 } }
    },
    {
      id: 's2',
      routineId: 'r_guitar_1',
      routineName: 'Guitar Technique 20m',
      completedAt: new Date(2026, 11, 8, 18, 0, 0).toISOString(), // Tue
      totalDurationSec: 1200,
      performance: { bpmSummary: { maxBpm: 108, avgBpm: 100, minBpm: 90 } }
    }
  ];

  const currentSession = {
    id: 's3',
    routineId: 'r_guitar_1',
    routineName: 'Guitar Technique 20m',
    completedAt: now.toISOString(),
    totalDurationSec: 1200,
    performance: { bpmSummary: { maxBpm: 115, avgBpm: 105, minBpm: 95 } }
  };

  const cel = computeSessionCelebration({
    previousSessions: priorSessions,
    currentSession,
    config: { weeklySessionGoal: 3, weeklyMinutesGoal: 60 },
    now
  });

  assert.equal(cel.currentStreak, 3);
  assert.equal(cel.isNewBestStreak, true);
  assert.equal(cel.weekSessions, 3);
  assert.equal(cel.weeklySessionGoal, 3);
  assert.equal(cel.weekGoalReachedJustNow, true);
  assert.equal(cel.weekGoalPct, 100);
  assert.equal(cel.routineSessionCount, 3);
  assert.ok(cel.bpmRecord);
  assert.equal(cel.bpmRecord.isNewRecord, true);
  assert.equal(cel.bpmRecord.currentMaxBpm, 115);
  assert.equal(cel.bpmRecord.previousMaxBpm, 108);
  assert.equal(cel.bpmRecord.delta, 7);
  assert.equal(cel.headlineKey, 'new_bpm_record');
});

test('getProgressableRoutines and computeRoutineProgressionSeries return chronological BPM/Reps series', () => {
  const sessions = [
    {
      id: 's3',
      routineId: 'r_guitar_1',
      routineName: 'Guitar Technique 20m',
      completedAt: '2026-12-09T18:00:00.000Z',
      totalDurationSec: 1200,
      performance: { bpmSummary: { maxBpm: 116, avgBpm: 106 }, repSummary: { totalReps: 20 } }
    },
    {
      id: 's1',
      routineId: 'r_guitar_1',
      routineName: 'Guitar Technique 20m',
      completedAt: '2026-12-07T18:00:00.000Z',
      totalDurationSec: 1200,
      performance: { bpmSummary: { maxBpm: 100, avgBpm: 95 }, repSummary: { totalReps: 14 } }
    },
    {
      id: 's2',
      routineId: 'r_hiit',
      routineName: 'HIIT Quick',
      completedAt: '2026-12-08T18:00:00.000Z',
      totalDurationSec: 600
    }
  ];

  const routines = getProgressableRoutines(sessions);
  assert.equal(routines.length, 1);
  assert.equal(routines[0].key, 'r_guitar_1');

  const series = computeRoutineProgressionSeries(sessions, 'r_guitar_1');
  assert.equal(series.points.length, 2);
  assert.equal(series.points[0].maxBpm, 100);
  assert.equal(series.points[1].maxBpm, 116);
  assert.equal(series.bpmDelta, 16);
  assert.equal(series.repsDelta, 6);
  assert.equal(series.bestBpm, 116);
  assert.equal(series.bestReps, 20);
});
