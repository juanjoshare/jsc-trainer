/**
 * Sync & Conflict Resolution Engine (Shared between api.js and unit tests)
 */

export function sanitizeLegacyUserKey(raw) {
  if (!raw) return 'guest';
  return String(raw).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
}

export function stampEntity(item, existingItem = null, nowIso = new Date().toISOString()) {
  const prevVer = Number(existingItem?.version ?? item?.version ?? 0);
  return {
    ...item,
    version: Math.max(1, prevVer + 1),
    createdAt: item?.createdAt || existingItem?.createdAt || nowIso,
    updatedAt: nowIso
  };
}

export function mergeCollections(serverList = [], clientList = [], nowIso = new Date().toISOString()) {
  const map = new Map();
  const order = [];
  const conflicts = [];

  for (const sItem of Array.isArray(serverList) ? serverList : []) {
    if (!sItem || !sItem.id) continue;
    const normalized = {
      ...sItem,
      version: Number(sItem.version) || 1,
      updatedAt: sItem.updatedAt || nowIso
    };
    if (!map.has(normalized.id)) order.push(normalized.id);
    map.set(normalized.id, normalized);
  }

  for (const cItem of Array.isArray(clientList) ? clientList : []) {
    if (!cItem || !cItem.id) continue;
    const normalizedClient = {
      ...cItem,
      version: Number(cItem.version) || 1,
      updatedAt: cItem.updatedAt || nowIso
    };

    if (!map.has(normalizedClient.id)) {
      map.set(normalizedClient.id, normalizedClient);
      order.push(normalizedClient.id);
      continue;
    }

    const sItem = map.get(normalizedClient.id);
    const sVer = Number(sItem.version) || 1;
    const cVer = Number(normalizedClient.version) || 1;
    const sTime = Date.parse(sItem.updatedAt || 0) || 0;
    const cTime = Date.parse(normalizedClient.updatedAt || 0) || 0;

    if (cVer > sVer || (cVer === sVer && cTime >= sTime)) {
      map.set(normalizedClient.id, normalizedClient);
    } else {
      conflicts.push({
        id: normalizedClient.id,
        resolution: 'server_kept',
        serverVersion: sVer,
        serverUpdatedAt: sItem.updatedAt
      });
    }
  }

  return {
    merged: order.map((id) => map.get(id)),
    conflicts
  };
}

export function filterActiveEntities(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((item) => item && !item.deletedAt);
}

export function createSyncStatusStore() {
  let state = {
    status: 'idle', // 'idle' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error'
    lastSyncAt: null,
    pendingChanges: 0,
    lastError: null,
    conflicts: []
  };
  const listeners = new Set();

  return {
    get() {
      return { ...state };
    },
    set(patch) {
      state = { ...state, ...patch };
      listeners.forEach((fn) => {
        try {
          fn(this.get());
        } catch {
          // ignore subscriber errors
        }
      });
    },
    subscribe(fn) {
      listeners.add(fn);
      fn(this.get());
      return () => listeners.delete(fn);
    }
  };
}

