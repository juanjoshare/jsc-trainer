import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateSocialHandle,
  inferDisciplineFromRoutine,
  sanitizeRoutineForCommunity,
  filterAndSortCommunityRoutines,
  buildAchievementCardModel
} from '../../client/src/utils/socialCommunity.js';
import { TOOL_TYPES } from '../../client/src/utils/intervalTools.js';

test('validateSocialHandle enforces format, strips leading @, and blocks reserved words', () => {
  assert.deepEqual(validateSocialHandle('@Juanjo_Gtr'), { valid: true, handle: 'juanjo_gtr', error: '' });
  assert.equal(validateSocialHandle('ab').valid, false);
  assert.equal(validateSocialHandle('ab').error, 'format');
  assert.equal(validateSocialHandle('bad space').valid, false);
  assert.equal(validateSocialHandle('admin').valid, false);
  assert.equal(validateSocialHandle('admin').error, 'reserved');
  assert.equal(validateSocialHandle('jsctrainer').valid, false);
});

test('sanitizeRoutineForCommunity strips private schedule/images/template links while keeping tools and stats', () => {
  const privateRoutine = {
    id: 'r_private_1',
    name: 'Guitar Speed Warmup',
    description: 'Daily shred drill',
    activity: 'music',
    difficulty: 'intermediate',
    tags: ['Guitar', 'Speed'],
    isFavorite: true,
    manualAdvance: true,
    coverImage: 'data:image/png;base64,HUGE',
    schedule: { daysOfWeek: ['mon', 'wed'], timeOfDay: '19:00' },
    items: [
      {
        id: 'sec_1',
        itemType: 'section',
        name: 'Ramp Block',
        repetitions: 3,
        restBetweenRepsSec: 15,
        restAfterSectionSec: 0,
        sourceTemplateId: 'tpl_secret',
        items: [
          {
            id: 'iv_1',
            itemType: 'interval',
            duration: 90,
            unit: 'seconds',
            completionMode: 'confirm',
            type: 'work',
            description: 'Alternate picking',
            images: [{ id: 'img1', dataUrl: 'data:image/jpeg;base64,PRIVATE' }],
            tools: [
              { id: 't1', type: TOOL_TYPES.METRONOME, enabled: true, config: { bpm: 100, rampBpmPerRound: 5 } }
            ]
          }
        ]
      }
    ]
  };

  assert.equal(inferDisciplineFromRoutine(privateRoutine), 'music');

  const sanitized = sanitizeRoutineForCommunity(privateRoutine);
  assert.equal(sanitized.sourceRoutineId, 'r_private_1');
  assert.equal(sanitized.discipline, 'music');
  assert.equal(sanitized.durationSec, 300); // 3*90 + 2*15
  assert.equal(sanitized.sectionCount, 1);
  assert.ok(sanitized.toolsSummary.includes('metronome'));

  // Private fields stripped
  assert.equal(sanitized.snapshot.schedule, undefined);
  assert.equal(sanitized.snapshot.isFavorite, undefined);
  assert.equal(sanitized.snapshot.coverImage, undefined);
  assert.equal(sanitized.snapshot.manualAdvance, true);
  assert.equal(sanitized.snapshot.items[0].sourceTemplateId, undefined);
  assert.deepEqual(sanitized.snapshot.items[0].items[0].images, []);
  assert.equal(sanitized.snapshot.items[0].items[0].completionMode, 'confirm');
});

test('filterAndSortCommunityRoutines filters by discipline/query and sorts by popular or recent', () => {
  const list = [
    { id: '1', title: 'HIIT Blast', discipline: 'fitness', authorHandle: 'alex', likesCount: 2, clonesCount: 1, updatedAt: '2026-12-29T10:00:00Z' },
    { id: '2', title: 'Guitar Scales', discipline: 'music', authorHandle: 'juanjo', likesCount: 10, clonesCount: 5, updatedAt: '2026-12-28T10:00:00Z' },
    { id: '3', title: 'Box Breath', discipline: 'focus', authorHandle: 'maya', likesCount: 5, clonesCount: 2, updatedAt: '2026-12-29T12:00:00Z' }
  ];

  const popular = filterAndSortCommunityRoutines(list, { sort: 'popular' });
  assert.equal(popular[0].id, '2');

  const recent = filterAndSortCommunityRoutines(list, { sort: 'recent' });
  assert.equal(recent[0].id, '3');

  const musicOnly = filterAndSortCommunityRoutines(list, { discipline: 'music', query: 'juanjo' });
  assert.equal(musicOnly.length, 1);
  assert.equal(musicOnly[0].id, '2');
});

test('buildAchievementCardModel produces localized stats for routine and stopwatch sessions', () => {
  const routineCard = buildAchievementCardModel({
    title: 'Guitar Speed 20m',
    durationSec: 1290,
    overtimeSec: 90,
    streakDays: 6,
    weekSessions: 4,
    weekGoal: 3,
    maxBpm: 125,
    badgeText: '¡Nuevo récord: 125 BPM!',
    lang: 'es',
    date: new Date(2026, 11, 29)
  });

  assert.equal(routineCard.kicker, 'RUTINA COMPLETADA');
  assert.equal(routineCard.stats[0].sub, '+1m 30s extra');
  assert.ok(routineCard.stats.some((s) => s.value === '125 BPM'));
  assert.ok(routineCard.stats.some((s) => s.value === '6 días'));

  const swCard = buildAchievementCardModel({
    title: 'Running',
    durationSec: 1800,
    lapsCount: 5,
    isStopwatch: true,
    lang: 'en',
    date: new Date(2026, 11, 29)
  });
  assert.equal(swCard.kicker, 'FREE SESSION COMPLETED');
  assert.ok(swCard.stats.some((s) => s.label === 'LAPS' && s.value === '5'));
});
