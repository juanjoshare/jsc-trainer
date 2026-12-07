import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toLocalDateKey,
  calculateLocalStreaks,
  computeTrackingAnalytics,
  buildMonthCalendarCells,
  isRoutineScheduledOnDate
} from '../../client/src/utils/trackingStats.js';

test('calculateLocalStreaks computes current and best streak using local dates', () => {
  const now = new Date(2026, 11, 7, 10, 0, 0); // Dec 7, 2026 local
  const sessions = [
    // Old 4-day streak (Nov 10..13)
    { completedAt: new Date(2026, 10, 10, 23, 30, 0).toISOString(), totalDurationSec: 300 },
    { completedAt: new Date(2026, 10, 11, 8, 0, 0).toISOString(), totalDurationSec: 300 },
    { completedAt: new Date(2026, 10, 12, 8, 0, 0).toISOString(), totalDurationSec: 300 },
    { completedAt: new Date(2026, 10, 13, 8, 0, 0).toISOString(), totalDurationSec: 300 },
    // Current 2-day streak (Dec 6 & Dec 7)
    { completedAt: new Date(2026, 11, 6, 22, 0, 0).toISOString(), totalDurationSec: 600 },
    { completedAt: new Date(2026, 11, 7, 9, 0, 0).toISOString(), totalDurationSec: 900 }
  ];

  const { currentStreak, bestStreak } = calculateLocalStreaks(sessions, now);
  assert.equal(currentStreak, 2);
  assert.equal(bestStreak, 4);
  assert.equal(toLocalDateKey(now), '2026-12-07');
});

test('computeTrackingAnalytics and buildMonthCalendarCells aggregate weekly/monthly data', () => {
  const now = new Date(2026, 11, 7, 10, 0, 0);
  const sessions = [
    { routineName: 'HIIT', activity: 'hiit', completedAt: new Date(2026, 11, 7, 9, 0, 0).toISOString(), totalDurationSec: 600 },
    { routineName: 'HIIT', activity: 'hiit', completedAt: new Date(2026, 11, 7, 18, 0, 0).toISOString(), totalDurationSec: 300 }
  ];
  const stats = computeTrackingAnalytics(sessions, now);
  assert.equal(stats.totalSessions, 2);
  assert.equal(stats.totalDurationSec, 900);
  assert.equal(stats.weekSessions, 2);
  assert.equal(stats.topRoutines[0].name, 'HIIT');
  assert.equal(stats.weeklyEvolution.length, 6);
  assert.equal(stats.monthlyEvolution.length, 6);

  const cells = buildMonthCalendarCells(2026, 11, sessions);
  const dec7 = cells.find((c) => c && c.day === 7);
  assert.equal(dec7.count, 2);
  assert.equal(dec7.totalSec, 900);
});

test('isRoutineScheduledOnDate respects isActive, daysOfWeek, startDate and endDate', () => {
  const routine = {
    schedule: {
      isActive: true,
      daysOfWeek: ['mon', 'wed'],
      startDate: '2026-12-01',
      endDate: '2026-12-31'
    }
  };
  // Dec 7, 2026 is Monday
  assert.equal(isRoutineScheduledOnDate(routine, new Date(2026, 11, 7)), true);
  // Dec 8, 2026 is Tuesday
  assert.equal(isRoutineScheduledOnDate(routine, new Date(2026, 11, 8)), false);
  // Disabled schedule
  assert.equal(isRoutineScheduledOnDate({ schedule: { ...routine.schedule, isActive: false } }, new Date(2026, 11, 7)), false);
});

