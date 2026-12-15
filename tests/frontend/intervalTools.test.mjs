import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOOL_TYPES,
  createDefaultTool,
  normalizeIntervalTools,
  canonicalizeIntervalTools,
  cloneIntervalToolsFreshIds,
  getActiveMetronomeTool,
  getPrimaryMetronomeTool,
  getIntervalToolBadges,
  getPeriodicCueEvents,
  computePhaseState,
  pickNextReactionCue
} from '../../client/src/utils/intervalTools.js';
import { flattenRoutineItems, normalizeItems } from '../../client/src/utils/routineCalculations.js';
import {
  areSectionStructuresEqual,
  applyTemplateToRoutineTree,
  unlinkSectionAtPath
} from '../../client/src/utils/templateLinking.js';
import { exportRoutineToCSV, parseRoutineFromCSV } from '../../client/src/utils/csvRoutineHelper.js';

test('normalizeIntervalTools keeps tools optional and clamps metronome bounds', () => {
  assert.deepEqual(normalizeIntervalTools(undefined), []);
  assert.deepEqual(normalizeIntervalTools([]), []);

  const normalized = normalizeIntervalTools([
    {
      type: TOOL_TYPES.METRONOME,
      enabled: true,
      config: { bpm: 999, beatsPerBar: 0, sound: 'unknown', volume: 2, accentFirst: true }
    }
  ]);

  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].config.bpm, 260);
  assert.equal(normalized[0].config.beatsPerBar, 1);
  assert.equal(normalized[0].config.sound, 'woodblock');
  assert.equal(normalized[0].config.volume, 1);
});

test('getActiveMetronomeTool respects enabled flag while getPrimaryMetronomeTool sees muted config', () => {
  const tool = createDefaultTool(TOOL_TYPES.METRONOME, { bpm: 165, sound: 'click' });
  const interval = { id: 'iv-1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', tools: [{ ...tool, enabled: false }] };

  assert.equal(getActiveMetronomeTool(interval), null);
  assert.equal(getPrimaryMetronomeTool(interval).config.bpm, 165);
  assert.equal(getPrimaryMetronomeTool(interval).enabled, false);
});

test('flattenRoutineItems and CSV roundtrip preserve pre-configured interval tools cleanly', () => {
  const metro = createDefaultTool(TOOL_TYPES.METRONOME, { bpm: 176, beatsPerBar: 2, sound: 'click', accentFirst: true, volume: 0.8 });
  const routine = {
    name: 'Cadence Drills',
    items: [
      {
        id: 'sec-1',
        itemType: 'section',
        name: 'Sprint Block',
        repetitions: 2,
        restBetweenRepsSec: 15,
        items: [
          {
            id: 'iv-run',
            itemType: 'interval',
            duration: 30,
            unit: 'seconds',
            type: 'work',
            description: 'High knees',
            tools: [metro]
          }
        ]
      }
    ]
  };

  const normalized = normalizeItems(routine);
  assert.equal(normalized[0].items[0].tools[0].config.bpm, 176);

  const queue = flattenRoutineItems(routine);
  assert.equal(queue.length, 3); // work round 1, auto rest, work round 2
  assert.equal(queue[0].tools[0].config.bpm, 176);
  assert.deepEqual(queue[1].tools, []); // auto rest has no tools
  assert.equal(queue[2].tools[0].config.bpm, 176);

  const csv = exportRoutineToCSV(routine);
  const parsed = parseRoutineFromCSV(csv);
  assert.equal(parsed.items[0].items[0].tools[0].config.bpm, 176);
  assert.equal(parsed.items[0].items[0].tools[0].config.sound, 'click');
});

test('template linking detects interval tool edits and propagates/unlinks identically to other interval fields', () => {
  const tplTool = createDefaultTool(TOOL_TYPES.METRONOME, { bpm: 120, beatsPerBar: 4, sound: 'woodblock' });
  const template = {
    id: 'tpl-cadence',
    name: 'Jump Rope Block',
    repetitions: 3,
    restBetweenRepsSec: 15,
    restAfterSectionSec: 0,
    version: 1,
    items: [
      { id: 't-iv-1', itemType: 'interval', duration: 40, unit: 'seconds', type: 'work', description: 'Basic bounce', tools: [tplTool] }
    ]
  };

  // Freshly cloned section with different IDs matches template structurally
  const linkedSection = {
    id: 'sec-local',
    itemType: 'section',
    name: 'Jump Rope Block',
    repetitions: 3,
    restBetweenRepsSec: 15,
    restAfterSectionSec: 0,
    sourceTemplateId: 'tpl-cadence',
    sourceTemplateVersion: 1,
    items: [
      {
        id: 'local-iv-1',
        itemType: 'interval',
        duration: 40,
        unit: 'seconds',
        type: 'work',
        description: 'Basic bounce',
        tools: cloneIntervalToolsFreshIds([tplTool])
      }
    ]
  };

  assert.equal(areSectionStructuresEqual(linkedSection, template), true);
  assert.deepEqual(canonicalizeIntervalTools(linkedSection.items[0].tools), canonicalizeIntervalTools(template.items[0].tools));

  // Changing BPM in the routine's linked section breaks equality -> triggers confirmation dialog
  const editedBpmSection = {
    ...linkedSection,
    items: [
      {
        ...linkedSection.items[0],
        tools: [createDefaultTool(TOOL_TYPES.METRONOME, { bpm: 145, beatsPerBar: 4, sound: 'woodblock' })]
      }
    ]
  };
  assert.equal(areSectionStructuresEqual(editedBpmSection, template), false);

  // Propagating updated template (145 BPM) updates linked copy, leaves unlinked copy intact
  const updatedTemplate = {
    ...template,
    version: 2,
    items: [
      { ...template.items[0], tools: [createDefaultTool(TOOL_TYPES.METRONOME, { bpm: 145, beatsPerBar: 4, sound: 'woodblock' })] }
    ]
  };
  const unlinkedCopy = unlinkSectionAtPath([linkedSection], [0])[0];
  const { items: afterProp, changedCount } = applyTemplateToRoutineTree([linkedSection, unlinkedCopy], updatedTemplate);

  assert.equal(changedCount, 1);
  assert.equal(afterProp[0].items[0].tools[0].config.bpm, 145);
  assert.notEqual(afterProp[0].items[0].tools[0].id, updatedTemplate.items[0].tools[0].id);
  assert.equal(afterProp[1].items[0].tools[0].config.bpm, 120);
  assert.equal(afterProp[1].sourceTemplateId, undefined);
});

test('periodic_cue emits splits and 50% midpoint cues cleanly without duplicate collision', () => {
  const cfg = { intervalSec: 20, midpointEnabled: true, midpointLabel: 'Switch side' };
  // Interval length 60s -> splits at 20s, 40s, midpoint at 30s
  const ev1 = getPeriodicCueEvents(19900, 20050, 60, cfg);
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].kind, 'interval');
  assert.equal(ev1[0].stepSec, 20);

  const evMid = getPeriodicCueEvents(29900, 30050, 60, cfg);
  assert.equal(evMid.length, 1);
  assert.equal(evMid[0].kind, 'midpoint');
  assert.equal(evMid[0].label, 'Switch side');

  // When intervalSec=30 and duration=60, midpoint is at 30s -> only midpoint fires (no double cue)
  const evCollision = getPeriodicCueEvents(29900, 30050, 60, { intervalSec: 30, midpointEnabled: true });
  assert.equal(evCollision.length, 1);
  assert.equal(evCollision[0].kind, 'midpoint');
});

test('computePhaseState handles tempo_pacer and breathing_pacer multi-phase cycles', () => {
  // 3-1-2-0 -> 6s total cycle
  const pStart = computePhaseState([3, 1, 2, 0], 1500);
  assert.equal(pStart.cycleIndex, 1);
  assert.equal(pStart.phaseIndex, 0);
  assert.equal(pStart.phaseProgress, 0.5);

  const pHold = computePhaseState([3, 1, 2, 0], 3500);
  assert.equal(pHold.phaseIndex, 1);

  const pRep2Drive = computePhaseState([3, 1, 2, 0], 10500); // 6 + 4.5 = 10.5s -> cycle 2, phase 2
  assert.equal(pRep2Drive.cycleIndex, 2);
  assert.equal(pRep2Drive.phaseIndex, 2);

  // 4-7-8-0 breathing -> 19s total cycle, skips zero duration phases cleanly
  const bExhale = computePhaseState([4, 7, 8, 0], 12000);
  assert.equal(bExhale.cycleSec, 19);
  assert.equal(bExhale.phaseIndex, 2);
});

test('pickNextReactionCue, rep_counter normalization, and getIntervalToolBadges work for all tools', () => {
  const cue = pickNextReactionCue({ minSec: 2, maxSec: 6, commands: 'Jab, Cross, Slip' }, () => 0.5);
  assert.equal(cue.delayMs, 4000);
  assert.equal(cue.command, 'Cross');

  const interval = {
    id: 'iv-all',
    itemType: 'interval',
    duration: 60,
    unit: 'seconds',
    type: 'work',
    tools: [
      createDefaultTool(TOOL_TYPES.METRONOME, { bpm: 130 }),
      createDefaultTool(TOOL_TYPES.PERIODIC_CUE, { intervalSec: 15, midpointEnabled: true }),
      createDefaultTool(TOOL_TYPES.TEMPO_PACER, { phases: [3, 1, 2, 0] }),
      createDefaultTool(TOOL_TYPES.BREATHING_PACER, { phases: [4, 4, 4, 4] }),
      createDefaultTool(TOOL_TYPES.REACTION_CUE, { minSec: 2, maxSec: 4 }),
      createDefaultTool(TOOL_TYPES.REP_COUNTER, { unitLabel: 'Rounds', step: 1, target: 8 })
    ]
  };

  const badges = getIntervalToolBadges(interval);
  assert.equal(badges.length, 6);
  assert.deepEqual(badges.map((b) => b.text), ['130 BPM', '15s · 50%', '3-1-2-0', '4-4-4-4', '2-4s', '8 Rounds']);
});

