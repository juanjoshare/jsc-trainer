import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeLegacyUserKey,
  stampEntity,
  mergeCollections,
  filterActiveEntities,
  createSyncStatusStore
} from '../../client/src/utils/syncManager.js';

test('sanitizeLegacyUserKey normalizes emails consistently', () => {
  assert.equal(sanitizeLegacyUserKey('User.Name+1@Gmail.com'), 'user_name_1_gmail_com');
  assert.equal(sanitizeLegacyUserKey(''), 'guest');
});

test('mergeCollections preserves newer server version and reports conflict', () => {
  const server = [{ id: 'r1', name: 'Server v2', version: 2, updatedAt: '2026-12-01T12:00:00.000Z' }];
  const client = [
    { id: 'r1', name: 'Stale Client', version: 1, updatedAt: '2026-12-01T10:00:00.000Z' },
    { id: 'r2', name: 'New Offline', version: 1, updatedAt: '2026-12-01T12:05:00.000Z' }
  ];

  const { merged, conflicts } = mergeCollections(server, client);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((r) => r.id === 'r1').name, 'Server v2');
  assert.equal(merged.find((r) => r.id === 'r2').name, 'New Offline');
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].id, 'r1');
});

test('filterActiveEntities hides soft-deleted tombstones while preserving sync metadata', () => {
  const stamped = stampEntity({ id: 'r1', name: 'Test' }, null, '2026-12-01T10:00:00.000Z');
  assert.equal(stamped.version, 1);
  const active = filterActiveEntities([
    stamped,
    { id: 'r2', name: 'Deleted', deletedAt: '2026-12-01T11:00:00.000Z' }
  ]);
  assert.equal(active.length, 1);
  assert.equal(active[0].id, 'r1');
});

test('syncStatusStore notifies subscribers on state transitions', () => {
  const store = createSyncStatusStore();
  const seen = [];
  const unsub = store.subscribe((s) => seen.push(s.status));
  store.set({ status: 'syncing' });
  store.set({ status: 'synced', pendingChanges: 0 });
  unsub();
  assert.deepEqual(seen, ['idle', 'syncing', 'synced']);
});

