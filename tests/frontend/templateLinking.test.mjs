import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectLinkedSections,
  findRoutinesUsingTemplate,
  findRoutinesAffectedByTemplate,
  findTemplatesUsingTemplate,
  propagateTemplateCascade,
  linkSectionAtPath,
  remapTemplateIdsInTree,
  cloneItemsFreshIds,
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

test('linkSectionAtPath links a routine section to a saved template with exact structural equality', () => {
  const routineItems = [
    {
      id: 'sec-origin',
      itemType: 'section',
      name: 'Old Warmup',
      description: '',
      repetitions: 2,
      restBetweenRepsSec: 10,
      restAfterSectionSec: 15,
      items: [
        { id: 'iv-1', itemType: 'interval', duration: 45, unit: 'seconds', type: 'warmup', description: 'Jumping Jacks', images: [] }
      ]
    }
  ];

  const createdTemplate = {
    id: 'tpl-new-1',
    name: 'Standard Warmup',
    description: 'Pre-workout',
    repetitions: 2,
    restBetweenRepsSec: 10,
    restAfterSectionSec: 15,
    version: 1,
    items: [
      { id: 'tpl-iv-1', itemType: 'interval', duration: 45, unit: 'seconds', type: 'warmup', description: 'Jumping Jacks', images: [] }
    ]
  };

  const linkedItems = linkSectionAtPath(routineItems, [0], createdTemplate);
  assert.equal(linkedItems[0].sourceTemplateId, 'tpl-new-1');
  assert.equal(linkedItems[0].sourceTemplateVersion, 1);
  assert.equal(linkedItems[0].name, 'Standard Warmup');
  assert.equal(linkedItems[0].description, 'Pre-workout');
  assert.equal(areSectionStructuresEqual(linkedItems[0], createdTemplate), true);
  // Original array must not be mutated
  assert.equal(routineItems[0].sourceTemplateId, undefined);
});

test('cloneItemsFreshIds preserves nested sub-section names without (copy) suffix so inserted templates stay equal', () => {
  const multiLevelTemplate = {
    id: 'tpl-multi',
    name: 'Full Circuit',
    description: 'Two-level block',
    repetitions: 2,
    restBetweenRepsSec: 10,
    restAfterSectionSec: 20,
    version: 1,
    items: [
      {
        id: 'sub-1',
        itemType: 'section',
        name: 'Upper Body',
        description: '',
        repetitions: 1,
        restBetweenRepsSec: 0,
        restAfterSectionSec: 0,
        items: [
          { id: 'iv-1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Pushups', images: [] }
        ]
      }
    ]
  };

  const insertedSection = {
    id: 'inserted-sec-1',
    itemType: 'section',
    name: multiLevelTemplate.name,
    description: multiLevelTemplate.description,
    repetitions: multiLevelTemplate.repetitions,
    restBetweenRepsSec: multiLevelTemplate.restBetweenRepsSec,
    restAfterSectionSec: multiLevelTemplate.restAfterSectionSec,
    sourceTemplateId: multiLevelTemplate.id,
    sourceTemplateVersion: multiLevelTemplate.version,
    items: cloneItemsFreshIds(multiLevelTemplate.items)
  };

  assert.equal(insertedSection.items[0].name, 'Upper Body');
  assert.notEqual(insertedSection.items[0].id, 'sub-1');
  assert.equal(areSectionStructuresEqual(insertedSection, multiLevelTemplate), true);
});

test('propagateTemplateCascade cascades updates transitively from child template to parent template and all linked routines', () => {
  const childUpdated = {
    id: 'tpl-child',
    name: 'Core Finisher v2',
    description: 'Updated abs',
    repetitions: 4,
    restBetweenRepsSec: 20,
    restAfterSectionSec: 30,
    version: 3,
    items: [
      { id: 'c-iv-new', itemType: 'interval', duration: 45, unit: 'seconds', type: 'work', description: 'Hollow Hold', images: [] }
    ]
  };

  const parentTemplate = {
    id: 'tpl-parent',
    name: 'Full HIIT Block',
    description: 'Uses core finisher',
    repetitions: 1,
    restBetweenRepsSec: 0,
    restAfterSectionSec: 0,
    version: 1,
    items: [
      { id: 'p-iv-1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Burpees', images: [] },
      {
        id: 'p-sub-1',
        itemType: 'section',
        name: 'Core Finisher v1',
        description: 'Old abs',
        repetitions: 2,
        restBetweenRepsSec: 10,
        restAfterSectionSec: 15,
        sourceTemplateId: 'tpl-child',
        sourceTemplateVersion: 1,
        items: [
          { id: 'c-iv-old', itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Old Plank', images: [] }
        ]
      }
    ]
  };

  const routines = [
    {
      id: 'r-direct',
      name: 'Direct Child Routine',
      version: 1,
      items: [
        {
          id: 'r-d-sec',
          itemType: 'section',
          name: 'Core Finisher v1',
          repetitions: 2,
          sourceTemplateId: 'tpl-child',
          sourceTemplateVersion: 1,
          items: [{ id: 'old-1', itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Old Plank', images: [] }]
        }
      ]
    },
    {
      id: 'r-indirect',
      name: 'Indirect Via Parent Routine',
      version: 2,
      items: [
        {
          id: 'r-i-sec',
          itemType: 'section',
          name: 'Full HIIT Block',
          repetitions: 1,
          sourceTemplateId: 'tpl-parent',
          sourceTemplateVersion: 1,
          items: [
            { id: 'r-p-iv', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Burpees', images: [] },
            {
              id: 'r-p-sub',
              itemType: 'section',
              name: 'Core Finisher v1',
              repetitions: 2,
              // Even if nested sub-section inside routine did NOT carry sourceTemplateId (legacy insert),
              // propagating updated parent template must still update this routine!
              items: [{ id: 'old-2', itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Old Plank', images: [] }]
            }
          ]
        }
      ]
    },
    {
      id: 'r-unrelated',
      name: 'Unrelated Routine',
      version: 1,
      items: [{ id: 'u-iv', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Run', images: [] }]
    }
  ];

  const allTemplates = [childUpdated, parentTemplate];

  assert.deepEqual(
    findTemplatesUsingTemplate(allTemplates, 'tpl-child').map((t) => t.id),
    ['tpl-parent']
  );
  assert.deepEqual(
    findRoutinesAffectedByTemplate(routines, allTemplates, 'tpl-child').map((r) => r.id).sort(),
    ['r-direct', 'r-indirect']
  );

  const stampFn = (entity, prev) => ({ ...entity, version: (Number(prev?.version) || 1) + 1 });
  const cascade = propagateTemplateCascade({
    templates: allTemplates,
    routines,
    updatedTemplate: childUpdated,
    stampFn
  });

  assert.deepEqual(cascade.updatedTemplateIds, ['tpl-parent']);
  assert.deepEqual(cascade.updatedRoutineIds.sort(), ['r-direct', 'r-indirect']);

  const updatedParent = cascade.nextTemplates.find((t) => t.id === 'tpl-parent');
  assert.equal(updatedParent.version, 2);
  assert.equal(updatedParent.items[1].name, 'Core Finisher v2');
  assert.equal(updatedParent.items[1].repetitions, 4);
  assert.equal(updatedParent.items[1].items[0].description, 'Hollow Hold');

  const updatedDirect = cascade.nextRoutines.find((r) => r.id === 'r-direct');
  assert.equal(updatedDirect.version, 2);
  assert.equal(updatedDirect.items[0].name, 'Core Finisher v2');
  assert.equal(updatedDirect.items[0].repetitions, 4);
  assert.equal(updatedDirect.items[0].items[0].description, 'Hollow Hold');

  const updatedIndirect = cascade.nextRoutines.find((r) => r.id === 'r-indirect');
  assert.equal(updatedIndirect.version, 3);
  assert.equal(updatedIndirect.items[0].sourceTemplateVersion, 2);
  assert.equal(updatedIndirect.items[0].items[1].name, 'Core Finisher v2');
  assert.equal(updatedIndirect.items[0].items[1].repetitions, 4);
  assert.equal(updatedIndirect.items[0].items[1].items[0].description, 'Hollow Hold');
  assert.equal(updatedIndirect.items[0].items[1].sourceTemplateId, 'tpl-child');

  const untouched = cascade.nextRoutines.find((r) => r.id === 'r-unrelated');
  assert.equal(untouched.version, 1);
});

test('remapTemplateIdsInTree remaps sourceTemplateId across nested trees for backup import', () => {
  const items = [
    {
      id: 'sec-1',
      itemType: 'section',
      name: 'Outer',
      sourceTemplateId: 'old-tpl-a',
      items: [
        {
          id: 'sec-2',
          itemType: 'section',
          name: 'Inner',
          sourceTemplateId: 'old-tpl-b',
          items: []
        }
      ]
    }
  ];

  const remapped = remapTemplateIdsInTree(items, new Map([['old-tpl-a', 'new-tpl-a'], ['old-tpl-b', 'new-tpl-b']]));
  assert.equal(remapped[0].sourceTemplateId, 'new-tpl-a');
  assert.equal(remapped[0].items[0].sourceTemplateId, 'new-tpl-b');
});

test('propagateTemplateCascade handles cyclic template references safely without infinite loops', () => {
  const tplA = {
    id: 'tpl-a',
    name: 'Cycle A v2',
    repetitions: 1,
    version: 2,
    items: [
      {
        id: 'sec-b',
        itemType: 'section',
        name: 'Cycle B',
        sourceTemplateId: 'tpl-b',
        items: [{ id: 'iv-b', itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'B' }]
      }
    ]
  };
  const tplB = {
    id: 'tpl-b',
    name: 'Cycle B',
    repetitions: 1,
    version: 1,
    items: [
      {
        id: 'sec-a',
        itemType: 'section',
        name: 'Cycle A v1',
        sourceTemplateId: 'tpl-a',
        items: [{ id: 'iv-a', itemType: 'interval', duration: 10, unit: 'seconds', type: 'work', description: 'A old' }]
      }
    ]
  };

  const cascade = propagateTemplateCascade({
    templates: [tplA, tplB],
    routines: [],
    updatedTemplate: tplA
  });

  assert.deepEqual(cascade.updatedTemplateIds, ['tpl-b']);
  const updatedB = cascade.nextTemplates.find((t) => t.id === 'tpl-b');
  assert.equal(updatedB.items[0].name, 'Cycle A v2');
});
