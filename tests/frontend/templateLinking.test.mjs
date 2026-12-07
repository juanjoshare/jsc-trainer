import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectLinkedSections,
  findRoutinesUsingTemplate,
  areSectionStructuresEqual,
  applyTemplateToRoutineTree,
  unlinkTemplateIdInTree,
  unlinkSectionAtPath,
  buildTemplatePayloadFromSection
} from '../../client/src/utils/templateLinking.js';
import { normalizeItems } from '../../client/src/utils/routineCalculations.js';

const sampleTemplate = {
  id: 'tpl-1',
  name: 'Core Circuit',
  description: 'Abs block',
  category: 'hiit',
  repetitions: 3,
  restBetweenRepsSec: 15,
  restAfterSectionSec: 30,
  version: 2,
  items: [
    { id: 't-iv-1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Plank', images: [] }
  ]
};

test('areSectionStructuresEqual ignores generated IDs and detects structural changes', () => {
  const linkedSection = {
    id: 'sec-local-1',
    itemType: 'section',
    name: 'Core Circuit',
    description: 'Abs block',
    repetitions: 3,
    restBetweenRepsSec: 15,
    restAfterSectionSec: 30,
    sourceTemplateId: 'tpl-1',
    sourceTemplateVersion: 2,
    items: [
      { id: 'local-iv-99', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Plank', images: [] }
    ]
  };

  assert.equal(areSectionStructuresEqual(linkedSection, sampleTemplate), true);

  const modified = { ...linkedSection, repetitions: 4 };
  assert.equal(areSectionStructuresEqual(modified, sampleTemplate), false);
});

test('applyTemplateToRoutineTree propagates changes only to matching linked sections', () => {
  const routine = {
    id: 'r-1',
    name: 'My Workout',
    items: [
      { id: 'free-1', itemType: 'interval', duration: 60, unit: 'seconds', type: 'warmup', description: 'Jog' },
      {
        id: 'sec-1',
        itemType: 'section',
        name: 'Old Name',
        repetitions: 1,
        sourceTemplateId: 'tpl-1',
        items: [{ id: 'old-iv', itemType: 'interval', duration: 10, unit: 'seconds', type: 'work', description: 'Old' }]
      },
      {
        id: 'sec-free',
        itemType: 'section',
        name: 'Free Block',
        repetitions: 2,
        items: [{ id: 'f-iv', itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Keep me' }]
      }
    ]
  };

  assert.equal(findRoutinesUsingTemplate([routine], 'tpl-1').length, 1);
  assert.equal(collectLinkedSections(routine.items).length, 1);

  const { items: nextItems, changedCount } = applyTemplateToRoutineTree(routine.items, sampleTemplate);
  assert.equal(changedCount, 1);
  assert.equal(nextItems[0].description, 'Jog');
  assert.equal(nextItems[1].name, 'Core Circuit');
  assert.equal(nextItems[1].repetitions, 3);
  assert.equal(nextItems[1].items[0].description, 'Plank');
  assert.equal(nextItems[1].sourceTemplateId, 'tpl-1');
  assert.equal(nextItems[2].name, 'Free Block');
});

test('unlinkSectionAtPath and unlinkTemplateIdInTree detach permanently while preserving intervals', () => {
  const items = [
    {
      id: 'sec-1',
      itemType: 'section',
      name: 'Core Circuit',
      sourceTemplateId: 'tpl-1',
      sourceTemplateVersion: 2,
      items: [{ id: 'iv-1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Plank' }]
    }
  ];

  const unlinkedOne = unlinkSectionAtPath(items, [0]);
  assert.equal(unlinkedOne[0].sourceTemplateId, undefined);
  assert.equal(unlinkedOne[0].items.length, 1);

  const { items: unlinkedAll, unlinkedCount } = unlinkTemplateIdInTree(items, 'tpl-1');
  assert.equal(unlinkedCount, 1);
  assert.equal(unlinkedAll[0].sourceTemplateId, undefined);
  assert.equal(unlinkedAll[0].items[0].description, 'Plank');

  const tplPayload = buildTemplatePayloadFromSection(items[0], sampleTemplate);
  assert.equal(tplPayload.category, 'hiit');
  assert.equal(tplPayload.items[0].description, 'Plank');
});

test('nested linked sections, selective unlink, array unlink IDs, and normalizeItems preservation', () => {
  const rawRoutine = {
    items: [
      {
        id: 'outer',
        itemType: 'section',
        name: 'Outer',
        items: [
          {
            id: 'inner-linked-1',
            itemType: 'section',
            name: 'Core Circuit',
            repetitions: 2,
            sourceTemplateId: 'tpl-1',
            sourceTemplateVersion: 1,
            items: [{ id: 'iv-a', itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Old A' }]
          },
          {
            id: 'inner-linked-2',
            itemType: 'section',
            name: 'Core Circuit Copy',
            repetitions: 2,
            sourceTemplateId: 'tpl-1',
            sourceTemplateVersion: 1,
            items: [{ id: 'iv-b', itemType: 'interval', duration: 25, unit: 'seconds', type: 'work', description: 'Keep B' }]
          }
        ]
      }
    ]
  };

  const normalized = normalizeItems(rawRoutine);
  assert.equal(normalized[0].items[0].sourceTemplateId, 'tpl-1');
  assert.equal(normalized[0].items[0].sourceTemplateVersion, 1);

  // Unlink only path [0, 1] permanently
  const afterSelectiveUnlink = unlinkSectionAtPath(normalized, [0, 1]);
  assert.equal(afterSelectiveUnlink[0].items[1].sourceTemplateId, undefined);
  assert.equal(afterSelectiveUnlink[0].items[0].sourceTemplateId, 'tpl-1');

  // Propagate template update -> updates [0, 0], leaves [0, 1] untouched
  const { items: afterProp, changedCount } = applyTemplateToRoutineTree(afterSelectiveUnlink, sampleTemplate);
  assert.equal(changedCount, 1);
  assert.equal(afterProp[0].items[0].items[0].description, 'Plank');
  assert.equal(afterProp[0].items[0].sourceTemplateVersion, 2);
  assert.equal(afterProp[0].items[1].items[0].description, 'Keep B');

  // Unlink via array of template IDs
  const { items: afterArrayUnlink, unlinkedCount } = unlinkTemplateIdInTree(afterProp, ['tpl-1', 'tpl-missing']);
  assert.equal(unlinkedCount, 1);
  assert.equal(afterArrayUnlink[0].items[0].sourceTemplateId, undefined);
});
