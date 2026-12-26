import test from 'node:test';
import assert from 'node:assert/strict';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    }
  };
}

globalThis.localStorage = createMemoryStorage();
globalThis.window = {
  addEventListener() {},
  dispatchEvent() {}
};

const api = await import('../../client/src/api.js');

test('api.updateSectionTemplate cascades updates to direct routines, parent templates, and indirect routines', async () => {
  globalThis.localStorage.clear();
  api.setAuthSession(null);

  const childTpl = await api.saveSectionAsTemplate({
    name: 'Child Core',
    description: 'v1',
    category: 'hiit',
    repetitions: 2,
    restBetweenRepsSec: 10,
    restAfterSectionSec: 15,
    items: [
      { itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Plank v1' }
    ]
  });

  const parentTpl = await api.saveSectionAsTemplate({
    name: 'Parent Circuit',
    description: 'Includes child',
    category: 'hiit',
    repetitions: 1,
    restBetweenRepsSec: 0,
    restAfterSectionSec: 0,
    items: [
      { itemType: 'interval', duration: 30, unit: 'seconds', type: 'warmup', description: 'Jog' },
      {
        itemType: 'section',
        name: childTpl.name,
        description: childTpl.description,
        repetitions: childTpl.repetitions,
        restBetweenRepsSec: childTpl.restBetweenRepsSec,
        restAfterSectionSec: childTpl.restAfterSectionSec,
        sourceTemplateId: childTpl.id,
        sourceTemplateVersion: childTpl.version,
        items: childTpl.items
      }
    ]
  });

  const directRoutine = await api.createRoutine({
    name: 'Direct Routine',
    items: [
      {
        itemType: 'section',
        name: childTpl.name,
        description: childTpl.description,
        repetitions: childTpl.repetitions,
        restBetweenRepsSec: childTpl.restBetweenRepsSec,
        restAfterSectionSec: childTpl.restAfterSectionSec,
        sourceTemplateId: childTpl.id,
        sourceTemplateVersion: childTpl.version,
        items: childTpl.items
      }
    ]
  });

  const indirectRoutine = await api.createRoutine({
    name: 'Indirect Routine',
    items: [
      {
        itemType: 'section',
        name: parentTpl.name,
        description: parentTpl.description,
        repetitions: parentTpl.repetitions,
        restBetweenRepsSec: parentTpl.restBetweenRepsSec,
        restAfterSectionSec: parentTpl.restAfterSectionSec,
        sourceTemplateId: parentTpl.id,
        sourceTemplateVersion: parentTpl.version,
        items: parentTpl.items
      }
    ]
  });

  const affected = await api.getRoutinesLinkedToTemplate(childTpl.id);
  assert.deepEqual(affected.map((r) => r.id).sort(), [directRoutine.id, indirectRoutine.id].sort());

  await api.updateSectionTemplate(childTpl.id, {
    name: 'Child Core v2',
    description: 'v2',
    category: 'hiit',
    repetitions: 4,
    restBetweenRepsSec: 25,
    restAfterSectionSec: 40,
    propagateToRoutines: true,
    items: [
      { itemType: 'interval', duration: 45, unit: 'seconds', type: 'work', description: 'Hollow Hold v2' }
    ]
  });

  const reloadedDirect = await api.getRoutine(directRoutine.id);
  assert.equal(reloadedDirect.items[0].name, 'Child Core v2');
  assert.equal(reloadedDirect.items[0].repetitions, 4);
  assert.equal(reloadedDirect.items[0].items[0].duration, 45);
  assert.equal(reloadedDirect.items[0].items[0].description, 'Hollow Hold v2');

  const reloadedParent = await api.getSectionTemplate(parentTpl.id);
  assert.equal(reloadedParent.items[1].name, 'Child Core v2');
  assert.equal(reloadedParent.items[1].items[0].description, 'Hollow Hold v2');

  const reloadedIndirect = await api.getRoutine(indirectRoutine.id);
  assert.equal(reloadedIndirect.items[0].items[1].name, 'Child Core v2');
  assert.equal(reloadedIndirect.items[0].items[1].repetitions, 4);
  assert.equal(reloadedIndirect.items[0].items[1].items[0].description, 'Hollow Hold v2');
});

test('api.syncNow does not clobber cascaded routine updates when a GET sync is already in flight', async () => {
  globalThis.localStorage.clear();
  api.setAuthSession({
    token: 'fake-jwt-token',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u_test_race', email: 'test@example.com', name: 'Test User' }
  });

  const tpl = {
    id: 'tpl-race-1',
    name: 'Warmup v1',
    description: '',
    category: 'warmup',
    repetitions: 1,
    restBetweenRepsSec: 0,
    restAfterSectionSec: 0,
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    items: [{ id: 'iv-1', itemType: 'interval', duration: 20, unit: 'seconds', type: 'warmup', description: 'Old Warmup' }]
  };

  const routine = {
    id: 'r-race-1',
    name: 'Race Routine',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    items: [
      {
        id: 'sec-1',
        itemType: 'section',
        name: 'Warmup v1',
        repetitions: 1,
        restBetweenRepsSec: 0,
        restAfterSectionSec: 0,
        sourceTemplateId: 'tpl-race-1',
        sourceTemplateVersion: 1,
        items: [{ id: 'r-iv-1', itemType: 'interval', duration: 20, unit: 'seconds', type: 'warmup', description: 'Old Warmup' }]
      }
    ]
  };

  globalThis.localStorage.setItem('rt_u_test_race_section_templates', JSON.stringify([tpl]));
  globalThis.localStorage.setItem('rt_u_test_race_routines', JSON.stringify([routine]));
  globalThis.localStorage.setItem('rt_u_test_race_sessions', JSON.stringify([]));
  globalThis.localStorage.setItem('rt_u_test_race_config', JSON.stringify({ language: 'es', version: 1 }));
  globalThis.localStorage.setItem('rt_u_test_race_sync_meta', JSON.stringify({ pendingChanges: 0 }));

  let resolveSlowGet;
  const slowGetPromise = new Promise((resolve) => {
    resolveSlowGet = resolve;
  });

  const serverState = {
    routines: [routine],
    sectionTemplates: [tpl],
    sessions: [],
    config: { language: 'es', version: 1 }
  };

  let postCount = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'GET') {
      await slowGetPromise;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          serverTime: new Date().toISOString(),
          routines: JSON.parse(JSON.stringify(serverState.routines)),
          sectionTemplates: JSON.parse(JSON.stringify(serverState.sectionTemplates)),
          sessions: [],
          config: serverState.config,
          conflicts: []
        })
      };
    }
    postCount += 1;
    const body = JSON.parse(opts.body);
    serverState.routines = body.routines;
    serverState.sectionTemplates = body.sectionTemplates;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        serverTime: new Date().toISOString(),
        routines: JSON.parse(JSON.stringify(serverState.routines)),
        sectionTemplates: JSON.parse(JSON.stringify(serverState.sectionTemplates)),
        sessions: [],
        config: serverState.config,
        conflicts: []
      })
    };
  };

  try {
    // 1. Start a background GET sync (like getRoutines() / getSectionTemplates() on page load)
    const bgGet = api.syncNow({ forcePush: false, retryCount: 0 });

    // 2. While that GET is still in flight, user updates the template (cascading to routine!)
    const updatePromise = api.updateSectionTemplate('tpl-race-1', {
      name: 'Warmup v2',
      description: 'Updated',
      category: 'warmup',
      repetitions: 3,
      restBetweenRepsSec: 15,
      restAfterSectionSec: 20,
      propagateToRoutines: true,
      items: [{ itemType: 'interval', duration: 60, unit: 'seconds', type: 'warmup', description: 'New Warmup v2' }]
    });

    // 3. Now the stale GET resolves with old v1 data!
    resolveSlowGet();
    await Promise.all([bgGet, updatePromise]);

    // 4. Both server AND localStorage MUST have the cascaded v2 routine, NOT the stale v1 routine!
    assert.ok(postCount >= 1, 'Expected a POST /api/sync push after in-flight GET completed');
    const localRoutines = JSON.parse(globalThis.localStorage.getItem('rt_u_test_race_routines'));
    assert.equal(localRoutines[0].items[0].name, 'Warmup v2');
    assert.equal(localRoutines[0].items[0].repetitions, 3);
    assert.equal(localRoutines[0].items[0].items[0].description, 'New Warmup v2');
    assert.equal(serverState.routines[0].items[0].name, 'Warmup v2');
    assert.equal(serverState.routines[0].items[0].items[0].description, 'New Warmup v2');
  } finally {
    globalThis.fetch = origFetch;
    api.setAuthSession(null);
  }
});

test('api.deleteSectionTemplate unlinks deleted child template from both routines and parent templates', async () => {
  globalThis.localStorage.clear();
  api.setAuthSession(null);

  const childTpl = await api.saveSectionAsTemplate({
    name: 'Child Block',
    items: [{ itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Burpees' }]
  });

  const parentTpl = await api.saveSectionAsTemplate({
    name: 'Parent Block',
    items: [
      {
        itemType: 'section',
        name: childTpl.name,
        sourceTemplateId: childTpl.id,
        sourceTemplateVersion: childTpl.version,
        items: childTpl.items
      }
    ]
  });

  const routine = await api.createRoutine({
    name: 'Test Routine',
    items: [
      {
        itemType: 'section',
        name: childTpl.name,
        sourceTemplateId: childTpl.id,
        sourceTemplateVersion: childTpl.version,
        items: childTpl.items
      }
    ]
  });

  await api.deleteSectionTemplate(childTpl.id);

  const reloadedParent = await api.getSectionTemplate(parentTpl.id);
  assert.equal(reloadedParent.items[0].sourceTemplateId, undefined);
  assert.equal(reloadedParent.items[0].items[0].description, 'Burpees');

  const reloadedRoutine = await api.getRoutine(routine.id);
  assert.equal(reloadedRoutine.items[0].sourceTemplateId, undefined);
  assert.equal(reloadedRoutine.items[0].items[0].description, 'Burpees');
});

test('api.updateSectionTemplate preserves completionMode manual when saving and cascading to routines', async () => {
  globalThis.localStorage.clear();
  api.setAuthSession(null);

  const tpl = await api.saveSectionAsTemplate({
    name: 'Repetition Drill',
    items: [
      { itemType: 'interval', duration: 30, unit: 'seconds', completionMode: 'timed', type: 'work', description: 'Scales' }
    ]
  });

  const routine = await api.createRoutine({
    name: 'Guitar Practice',
    items: [
      {
        itemType: 'section',
        name: tpl.name,
        sourceTemplateId: tpl.id,
        sourceTemplateVersion: tpl.version,
        items: tpl.items
      }
    ]
  });

  await api.updateSectionTemplate(tpl.id, {
    name: 'Repetition Drill',
    propagateToRoutines: true,
    items: [
      { itemType: 'interval', duration: 30, unit: 'seconds', completionMode: 'manual', type: 'work', description: 'Scales (manual)' }
    ]
  });

  const reloadedTpl = await api.getSectionTemplate(tpl.id);
  assert.equal(reloadedTpl.items[0].completionMode, 'manual');

  const reloadedRoutine = await api.getRoutine(routine.id);
  assert.equal(reloadedRoutine.items[0].items[0].completionMode, 'manual');
  assert.equal(reloadedRoutine.items[0].items[0].description, 'Scales (manual)');
});
