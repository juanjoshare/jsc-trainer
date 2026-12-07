import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSectionDuration,
  calculateRoutineDuration,
  getRoutineStats,
  flattenRoutineItems,
  validateRoutineStructure,
  calculateSubtreeDepth
} from '../../client/src/utils/routineCalculations.js';
import { exportRoutineToCSV, parseRoutineFromCSV } from '../../client/src/utils/csvRoutineHelper.js';

test('calculates HIIT example routine with multiple rounds accurately', () => {
  const hiit = {
    name: 'Rutina HIIT',
    items: [
      { id: 'w1', itemType: 'interval', duration: 5, unit: 'minutes', type: 'warmup', description: 'Calentamiento' },
      {
        id: 'sec-a',
        itemType: 'section',
        name: 'Bloque A',
        repetitions: 4,
        restBetweenRepsSec: 0,
        restAfterSectionSec: 0,
        items: [
          { id: 'a1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Jumping jacks' },
          { id: 'a2', itemType: 'interval', duration: 20, unit: 'seconds', type: 'rest', description: 'Descanso' },
          { id: 'a3', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Burpees' },
          { id: 'a4', itemType: 'interval', duration: 30, unit: 'seconds', type: 'rest', description: 'Descanso' }
        ]
      },
      {
        id: 'sec-b',
        itemType: 'section',
        name: 'Bloque B',
        repetitions: 3,
        restBetweenRepsSec: 0,
        restAfterSectionSec: 0,
        items: [
          { id: 'b1', itemType: 'interval', duration: 40, unit: 'seconds', type: 'work', description: 'Sentadillas' },
          { id: 'b2', itemType: 'interval', duration: 20, unit: 'seconds', type: 'rest', description: 'Descanso' }
        ]
      },
      { id: 'c1', itemType: 'interval', duration: 5, unit: 'minutes', type: 'cooldown', description: 'Enfriamiento' }
    ]
  };

  // 300 + 4*(110) + 3*(60) + 300 = 1220s
  assert.equal(calculateRoutineDuration(hiit), 1220);
  const stats = getRoutineStats(hiit);
  assert.equal(stats.totalSeconds, 1220);
  assert.equal(stats.sectionCount, 2);
  // 1 + 4*4 + 3*2 + 1 = 24
  assert.equal(stats.intervalCount, 24);
});

test('calculates section duration and flattens repetitions with auto-rests', () => {
  const sec = {
    id: 's1',
    itemType: 'section',
    name: 'Circuit',
    repetitions: 3,
    restBetweenRepsSec: 15,
    restAfterSectionSec: 45,
    items: [
      { id: 'i1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Pushups' }
    ]
  };

  // 3 * 30 + (3-1)*15 + 45 = 90 + 30 + 45 = 165s
  assert.equal(calculateSectionDuration(sec), 165);
  const flat = flattenRoutineItems([sec]);
  // 3 work + 2 rest between + 1 rest after = 6
  assert.equal(flat.length, 6);
  assert.equal(flat[0].roundIndex, 1);
  assert.equal(flat[0].roundTotal, 3);
  assert.equal(flat[1].isAutoRest, true);
  assert.equal(flat[1].duration, 15);
  assert.equal(flat[5].isAutoRest, true);
  assert.equal(flat[5].duration, 45);
});

test('validates routine constraints and max 3 nesting levels', () => {
  const valid = {
    name: 'Valid',
    items: [{ id: '1', itemType: 'interval', duration: 10, unit: 'seconds', type: 'work' }]
  };
  assert.deepEqual(validateRoutineStructure(valid), []);

  const tooDeep = {
    name: 'Too Deep',
    items: [{
      id: 'l1', itemType: 'section', name: 'L1', items: [{
        id: 'l2', itemType: 'section', name: 'L2', items: [{
          id: 'l3', itemType: 'section', name: 'L3', items: [{
            id: 'l4', itemType: 'section', name: 'L4', items: [
              { id: 'iv', itemType: 'interval', duration: 10, unit: 'seconds', type: 'work' }
            ]
          }]
        }]
      }]
    }]
  };
  assert.equal(calculateSubtreeDepth(tooDeep), 4);
  assert.ok(validateRoutineStructure(tooDeep).length > 0);
});

test('CSV export and import roundtrip preserves repetitions, rests, notes, and metadata', () => {
  const routine = {
    name: 'CSV Roundtrip',
    description: 'Test desc',
    activity: 'hiit',
    difficulty: 'advanced',
    tags: ['HIIT', 'Home'],
    items: [
      {
        id: 's1',
        itemType: 'section',
        name: 'Block 1',
        repetitions: 3,
        restBetweenRepsSec: 20,
        restAfterSectionSec: 60,
        items: [
          {
            id: 'i1',
            itemType: 'interval',
            duration: 45,
            unit: 'seconds',
            type: 'work',
            description: 'Squats',
            notes: 'Keep chest up',
            repeatTarget: '20 reps',
            images: []
          }
        ]
      }
    ]
  };

  const csv = exportRoutineToCSV(routine);
  const parsed = parseRoutineFromCSV(csv);
  assert.equal(parsed.name, 'CSV Roundtrip');
  assert.equal(parsed.difficulty, 'advanced');
  assert.deepEqual(parsed.tags, ['HIIT', 'Home']);
  assert.equal(parsed.items[0].repetitions, 3);
  assert.equal(parsed.items[0].restBetweenRepsSec, 20);
  assert.equal(parsed.items[0].restAfterSectionSec, 60);
  assert.equal(parsed.items[0].items[0].notes, 'Keep chest up');
  assert.equal(parsed.items[0].items[0].repeatTarget, '20 reps');
});

