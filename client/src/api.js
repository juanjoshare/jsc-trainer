import {
  sanitizeLegacyUserKey,
  stampEntity,
  filterActiveEntities,
  createSyncStatusStore
} from './utils/syncManager.js';
import { LIBRARY_ROUTINES } from './data/routineLibrary.js';
import {
  findRoutinesAffectedByTemplate,
  propagateTemplateCascade,
  unlinkTemplateIdInTree
} from './utils/templateLinking.js';
import { normalizeIntervalTools, cloneIntervalToolsFreshIds } from './utils/intervalTools.js';
import {
  normalizeIntervalLinks,
  normalizeIntervalAttachments,
  cloneIntervalLinksFreshIds,
  cloneIntervalAttachmentsFreshIds
} from './utils/intervalMedia.js';

const AUTH_SESSION_KEY = 'rt_auth_session';
const AUTH_USER_KEY = 'rt_auth_user';

const syncStatusStore = createSyncStatusStore();
let syncInFlight = null;
let localMutationRev = 0;
let lastPushedRev = -1;

// ── Auth Session Storage Helpers ──────────────────────
export function getAuthSession() {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.token || !parsed.user) return null;
    if (parsed.expiresAt && Date.now() >= parsed.expiresAt * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setAuthSession(session) {
  if (session && session.token && session.user) {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(session.user));
  } else {
    localStorage.removeItem(AUTH_SESSION_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
  }
}

export function getAuthToken() {
  return getAuthSession()?.token || null;
}

export function getActiveUser() {
  const session = getAuthSession();
  if (session?.user) return session.user;
  return null;
}

export function setActiveUser(user) {
  if (!user) {
    setAuthSession(null);
    return;
  }
  const current = getAuthSession();
  if (current) {
    setAuthSession({ ...current, user });
  } else {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  }
}

export function getActiveUserId() {
  const user = getActiveUser();
  if (user) {
    if (user.id) return user.id.toString();
    if (user.sub) return user.sub.toString();
    if (user.email) return sanitizeLegacyUserKey(user.email);
  }
  return 'guest';
}

function getKey(type) {
  const uid = getActiveUserId();
  return `rt_${uid}_${type}`;
}

function uuidv4() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxx-xxxx-xxxx-xxxx'.replace(/[x]/g, () => ((Math.random() * 16) | 0).toString(16));
}

function getLocal(key, defaultVal) {
  try {
    const val = localStorage.getItem(key);
    return val !== null && val !== undefined ? JSON.parse(val) : defaultVal;
  } catch {
    return defaultVal;
  }
}

function setLocal(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (err) {
    console.warn('[Storage] setLocal failed:', err);
  }
}

// ── Endpoint Helper (Supports clean rewrite & .ashx fallback) ─
async function apiFetch(cleanPath, ashxPath, options = {}) {
  const token = getAuthToken();
  const headers = {
    Accept: 'application/json',
    ...(options.headers || {})
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const fetchOpts = {
    cache: 'no-store',
    ...options,
    headers
  };

  let res = await fetch(cleanPath, fetchOpts);
  if (res.status === 404 && ashxPath) {
    res = await fetch(ashxPath, fetchOpts);
  }

  if (res.status === 401) {
    window.dispatchEvent(new CustomEvent('jsctrainer:unauthorized'));
  }

  return res;
}

// ── Authentication Endpoints ──────────────────────────
export async function authenticateWithGoogleToken(credential) {
  const res = await apiFetch('/api/auth/google', '/api/auth.ashx?action=google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success || !data.token || !data.user) {
    throw new Error(data.error || 'Authentication failed.');
  }

  const session = {
    token: data.token,
    expiresAt: data.expiresAt,
    user: data.user
  };
  setAuthSession(session);
  migrateLocalLegacyDataToUser(data.user);
  return session;
}

export async function verifyCurrentSession() {
  const token = getAuthToken();
  if (!token) return null;
  try {
    const res = await apiFetch('/api/auth/me', '/api/auth.ashx?action=me', {
      method: 'GET'
    });
    if (res.status === 401) {
      setAuthSession(null);
      return null;
    }
    if (!res.ok) return getAuthSession();
    const data = await res.json();
    if (data?.user) {
      const current = getAuthSession();
      const updated = { ...current, user: data.user };
      setAuthSession(updated);
      return updated;
    }
    return getAuthSession();
  } catch {
    // Offline: keep valid local session
    return getAuthSession();
  }
}

export async function logoutFromServer() {
  const token = getAuthToken();
  if (token) {
    try {
      await apiFetch('/api/auth/logout', '/api/auth.ashx?action=logout', {
        method: 'POST'
      });
    } catch {
      // ignore network failure on logout
    }
  }
  setAuthSession(null);
}

export async function deleteAccountOnServer() {
  const userId = getActiveUserId();
  const res = await apiFetch('/api/auth/account', '/api/auth.ashx?action=account', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'DELETE' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete account.');
  }
  ['routines', 'config', 'sessions', 'section_templates', 'sync_meta'].forEach((t) => {
    localStorage.removeItem(`rt_${userId}_${t}`);
  });
  setAuthSession(null);
  return data;
}

// ── Non-destructive v1 -> v2 Local Data Migration ───────
export function migrateLocalLegacyDataToUser(user) {
  if (!user || !user.id) return { migrated: false };
  const flagKey = `rt_migrated_v2_${user.id}`;
  if (localStorage.getItem(flagKey)) return { migrated: false };

  const candidatePrefixes = [];
  if (user.email) candidatePrefixes.push(sanitizeLegacyUserKey(user.email));
  if (user.sub) candidatePrefixes.push(sanitizeLegacyUserKey(user.sub));

  const collections = ['routines', 'section_templates', 'sessions', 'config'];
  const backup = {};
  let foundAny = false;

  for (const prefix of candidatePrefixes) {
    if (!prefix || prefix === user.id) continue;
    for (const col of collections) {
      const legacyKey = `rt_${prefix}_${col}`;
      const legacyVal = getLocal(legacyKey, null);
      if (legacyVal === null) continue;

      foundAny = true;
      if (!backup[prefix]) backup[prefix] = {};
      backup[prefix][col] = legacyVal;

      const targetKey = `rt_${user.id}_${col}`;
      const existingTarget = getLocal(targetKey, null);

      if (col === 'config') {
        if (!existingTarget && typeof legacyVal === 'object') {
          setLocal(targetKey, {
            ...legacyVal,
            version: Number(legacyVal.version) || 1,
            updatedAt: legacyVal.updatedAt || new Date().toISOString()
          });
        }
      } else if (Array.isArray(legacyVal) && legacyVal.length > 0) {
        const merged = Array.isArray(existingTarget) ? [...existingTarget] : [];
        const existingIds = new Set(merged.map((x) => x.id));
        const nowIso = new Date().toISOString();
        for (const item of legacyVal) {
          if (item && item.id && !existingIds.has(item.id)) {
            merged.push({
              ...item,
              version: Number(item.version) || 1,
              createdAt: item.createdAt || nowIso,
              updatedAt: item.updatedAt || nowIso
            });
            existingIds.add(item.id);
          }
        }
        setLocal(targetKey, merged);
      }
    }
  }

  if (foundAny) {
    // Store non-destructive snapshot backup without deleting original legacy keys
    setLocal(`rt_backup_v1_${user.id}`, {
      createdAt: new Date().toISOString(),
      data: backup
    });
    markPendingChanges();
  }

  localStorage.setItem(flagKey, new Date().toISOString());
  return { migrated: foundAny };
}

// ── Recursive Normalization Helpers ────────────────────
export function normalizeTreeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];

  return rawItems.map((item) => {
    if (item.itemType === 'section') {
      const childRaw = Array.isArray(item.items)
        ? item.items
        : Array.isArray(item.intervals)
        ? item.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
        : [];

      return {
        id: item.id || uuidv4(),
        itemType: 'section',
        name: item.name?.trim() || 'Section',
        description: item.description?.trim() || '',
        repetitions: Math.max(1, Number(item.repetitions) || 1),
        restBetweenRepsSec: Math.max(0, Number(item.restBetweenRepsSec) || 0),
        restAfterSectionSec: Math.max(0, Number(item.restAfterSectionSec) || 0),
        ...(item.sourceTemplateId ? { sourceTemplateId: item.sourceTemplateId } : {}),
        ...(item.sourceTemplateVersion ? { sourceTemplateVersion: Number(item.sourceTemplateVersion) || 1 } : {}),
        items: normalizeTreeItems(childRaw)
      };
    }

    return {
      id: item.id || uuidv4(),
      itemType: 'interval',
      duration: Math.max(1, Number(item.duration) || 30),
      unit: item.unit === 'minutes' ? 'minutes' : 'seconds',
      completionMode: item.completionMode === 'manual' ? 'manual' : 'timed',
      type: item.type || 'work',
      customColor: item.customColor || null,
      description: item.description?.trim() || '',
      notes: item.notes?.trim() || '',
      sound: item.sound || null,
      countdownSec:
        item.countdownSec !== null && item.countdownSec !== undefined && item.countdownSec !== ''
          ? Math.max(0, parseInt(item.countdownSec, 10) || 0)
          : null,
      repeatTarget: item.repeatTarget || '',
      images: Array.isArray(item.images)
        ? item.images
            .map((img) => ({
              id: img.id || uuidv4(),
              dataUrl: img.dataUrl || (typeof img === 'string' ? img : ''),
              name: img.name || 'image',
              sizeBytes: img.sizeBytes || 0
            }))
            .filter((img) => Boolean(img.dataUrl))
            .slice(0, 5)
        : [],
      links: normalizeIntervalLinks(item.links),
      attachments: normalizeIntervalAttachments(item.attachments),
      tools: normalizeIntervalTools(item.tools)
    };
  });
}

function extractFlatIntervals(items) {
  const flat = [];
  function traverse(list) {
    for (const it of list) {
      if (it.itemType === 'section') {
        traverse(it.items || []);
      } else {
        flat.push({ ...it });
      }
    }
  }
  traverse(items);
  return flat;
}

function cloneTreeWithNewIds(items) {
  return items.map((item) => {
    if (item.itemType === 'section') {
      return {
        ...item,
        id: uuidv4(),
        items: cloneTreeWithNewIds(item.items || [])
      };
    }
    return {
      ...item,
      id: uuidv4(),
      images: (item.images || []).map((img) => ({ ...img, id: uuidv4() })),
      links: cloneIntervalLinksFreshIds(item.links || []),
      attachments: cloneIntervalAttachmentsFreshIds(item.attachments || []),
      tools: cloneIntervalToolsFreshIds(item.tools || [])
    };
  });
}

// ── Initialization (Seeding defaults per user) ──────────
export function ensureData() {
  const routinesKey = getKey('routines');
  const configKey = getKey('config');
  const sessionsKey = getKey('sessions');
  const templatesKey = getKey('section_templates');
  const nowIso = new Date().toISOString();

  if (localStorage.getItem(routinesKey) === null) {
    // Only seed a sample routine for unauthenticated guest sessions so logging in
    // on a fresh browser/device never pushes a duplicate "Morning Stretch" to the server.
    if (getAuthToken()) {
      setLocal(routinesKey, []);
    } else {
      setLocal(routinesKey, [
        {
          id: 'seed_morning_stretch',
          name: 'Morning Stretch',
          items: [
            { id: 'seed_ms_1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'warmup', description: 'Arm circles', images: [] },
            { id: 'seed_ms_2', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Forward fold hold', images: [] },
            { id: 'seed_ms_3', itemType: 'interval', duration: 30, unit: 'seconds', type: 'rest', description: 'Shake it out', images: [] },
            { id: 'seed_ms_4', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Pigeon stretch each side', images: [] },
            { id: 'seed_ms_5', itemType: 'interval', duration: 20, unit: 'seconds', type: 'cooldown', description: 'Deep breaths', images: [] }
          ],
          schedule: { daysOfWeek: ['mon', 'wed', 'fri'], timeOfDay: '07:00' },
          version: 1,
          createdAt: nowIso,
          updatedAt: nowIso
        }
      ]);
    }
  }
  if (localStorage.getItem(configKey) === null) {
    setLocal(configKey, {
      language: 'en',
      theme: 'obsidian',
      intervalTypes: [],
      activities: [],
      version: 1,
      updatedAt: nowIso
    });
  }
  if (localStorage.getItem(sessionsKey) === null) {
    setLocal(sessionsKey, []);
  }
  if (localStorage.getItem(templatesKey) === null) {
    setLocal(templatesKey, []);
  }
}
ensureData();

function normalizeRoutine(routine) {
  if (!routine) return null;
  const rawItems = Array.isArray(routine.items)
    ? routine.items
    : Array.isArray(routine.intervals)
    ? routine.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  return {
    ...routine,
    items,
    intervals: flatIntervals,
    version: Number(routine.version) || 1,
    updatedAt: routine.updatedAt || routine.createdAt || new Date().toISOString()
  };
}

// ── Sync Status & Bidirectional Sync Engine ───────────
export function getSyncStatus() {
  return syncStatusStore.get();
}

export function subscribeSyncStatus(listener) {
  return syncStatusStore.subscribe(listener);
}

function getPendingCount() {
  const meta = getLocal(getKey('sync_meta'), { pendingChanges: 0 });
  return Number(meta.pendingChanges) || 0;
}

function setPendingCount(count) {
  const meta = getLocal(getKey('sync_meta'), {});
  setLocal(getKey('sync_meta'), { ...meta, pendingChanges: Math.max(0, count) });
  syncStatusStore.set({ pendingChanges: Math.max(0, count) });
}

function markPendingChanges() {
  localMutationRev += 1;
  setPendingCount(getPendingCount() + 1);
}

export async function syncNow({ forcePush = true, retryCount = 2 } = {}) {
  const token = getAuthToken();
  if (!token) {
    syncStatusStore.set({ status: 'idle', pendingChanges: 0 });
    return null;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    syncStatusStore.set({
      status: 'offline',
      pendingChanges: getPendingCount(),
      lastError: null
    });
    return null;
  }

  const requestedRev = localMutationRev;

  if (syncInFlight) {
    const prevResult = await syncInFlight.catch(() => null);
    if ((forcePush && lastPushedRev < requestedRev) || getPendingCount() > 0) {
      return syncNow({ forcePush: true, retryCount });
    }
    return prevResult;
  }

  const runPromise = (async () => {
    ensureData();
    syncStatusStore.set({ status: 'syncing', lastError: null });

    const routinesKey = getKey('routines');
    const templatesKey = getKey('section_templates');
    const sessionsKey = getKey('sessions');
    const configKey = getKey('config');

    const startRev = localMutationRev;
    const shouldPush = forcePush || getPendingCount() > 0;
    const payload = shouldPush
      ? {
          routines: getLocal(routinesKey, []),
          sectionTemplates: getLocal(templatesKey, []),
          sessions: getLocal(sessionsKey, []),
          config: getLocal(configKey, {})
        }
      : null;

    let attempt = 0;
    let lastErr = null;

    while (attempt <= retryCount) {
      try {
        const res = await apiFetch('/api/sync', '/api/sync.ashx', {
          method: payload ? 'POST' : 'GET',
          headers: payload ? { 'Content-Type': 'application/json' } : {},
          body: payload ? JSON.stringify(payload) : undefined
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Sync failed (${res.status})`);
        }

        const data = await res.json();

        // Guard against overwriting fresh local writes with a stale in-flight response
        if (localMutationRev !== startRev) {
          return null;
        }

        if (Array.isArray(data.routines)) setLocal(routinesKey, data.routines);
        if (Array.isArray(data.sectionTemplates)) setLocal(templatesKey, data.sectionTemplates);
        if (Array.isArray(data.sessions)) setLocal(sessionsKey, data.sessions);
        if (data.config && typeof data.config === 'object' && Object.keys(data.config).length > 0) {
          setLocal(configKey, data.config);
        }

        if (shouldPush) {
          lastPushedRev = Math.max(lastPushedRev, startRev);
        }

        const conflicts = Array.isArray(data.conflicts) ? data.conflicts : [];
        setPendingCount(0);
        syncStatusStore.set({
          status: conflicts.length > 0 ? 'conflict' : 'synced',
          lastSyncAt: data.serverTime || new Date().toISOString(),
          pendingChanges: 0,
          conflicts,
          lastError: null
        });
        return data;
      } catch (err) {
        lastErr = err;
        attempt += 1;
        if (attempt <= retryCount) {
          await new Promise((r) => setTimeout(r, 250 * attempt));
        }
      }
    }

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    syncStatusStore.set({
      status: isOffline ? 'offline' : 'error',
      pendingChanges: getPendingCount(),
      lastError: lastErr ? lastErr.message : 'Sync failed'
    });
    return null;
  })().finally(() => {
    if (syncInFlight === runPromise) {
      syncInFlight = null;
    }
  });

  syncInFlight = runPromise;
  return runPromise;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (getAuthToken()) {
      syncNow({ forcePush: true }).catch(() => {});
    }
  });
  window.addEventListener('offline', () => {
    syncStatusStore.set({ status: 'offline', pendingChanges: getPendingCount() });
  });
}

// ── Validation Helpers ─────────────────────────────────
function validateRoutine(body, existingRoutines, excludeId = null) {
  const errors = [];
  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    errors.push('Name is required.');
  } else {
    const dup = existingRoutines.find(
      (r) => !r.deletedAt && r.name.toLowerCase() === body.name.trim().toLowerCase() && r.id !== excludeId
    );
    if (dup) errors.push('A routine with this name already exists.');
  }

  const rawItems = Array.isArray(body.items)
    ? body.items
    : Array.isArray(body.intervals)
    ? body.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  if (flatIntervals.length === 0) {
    errors.push('At least one interval is required.');
  }
  return errors;
}

// ── Routines API (Local-first + Authenticated Sync) ─────
export async function getRoutines() {
  ensureData();
  const key = getKey('routines');

  if (getAuthToken()) {
    await syncNow({ forcePush: getPendingCount() > 0, retryCount: 0 });
  }

  const all = getLocal(key, []);
  return filterActiveEntities(all).map(normalizeRoutine);
}

export async function getRoutine(id) {
  if (typeof id === 'string' && id.startsWith('lib:')) {
    const libId = id.slice(4);
    const libRoutine = LIBRARY_ROUTINES.find((r) => r.id === libId);
    if (!libRoutine) throw new Error('Library routine not found.');
    return normalizeRoutine(libRoutine);
  }
  if (typeof id === 'string' && id.startsWith('com:')) {
    const comId = id.slice(4);
    const token = getAuthToken();
    const res = await fetch(`/api/community.ashx?action=detail&id=${encodeURIComponent(comId)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.routine?.snapshot) {
      throw new Error(data?.message || 'Community routine not found.');
    }
    return normalizeRoutine({
      ...data.routine.snapshot,
      id: `com:${comId}`,
      name: data.routine.title || data.routine.snapshot.name
    });
  }
  if (typeof id === 'string' && id.startsWith('dm:')) {
    const dmId = id.slice(3);
    const token = getAuthToken();
    const res = await fetch(`/api/friends.ashx?action=direct_detail&id=${encodeURIComponent(dmId)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.share?.snapshot) {
      throw new Error(data?.message || 'Shared routine not found.');
    }
    return normalizeRoutine({
      ...data.share.snapshot,
      id: `dm:${dmId}`,
      name: data.share.title || data.share.snapshot.name
    });
  }
  const routines = await getRoutines();
  const routine = routines.find((r) => r.id === id);
  if (!routine) throw new Error('Routine not found.');
  return normalizeRoutine(routine);
}

export async function createRoutine(body) {
  ensureData();
  const key = getKey('routines');
  const rawAll = getLocal(key, []);
  const activeRoutines = filterActiveEntities(rawAll);
  const errors = validateRoutine(body, activeRoutines);
  if (errors.length) throw new Error(errors[0]);

  const rawItems = Array.isArray(body.items)
    ? body.items
    : Array.isArray(body.intervals)
    ? body.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  const routine = stampEntity({
    id: uuidv4(),
    name: body.name.trim(),
    description: body.description?.trim() || '',
    activity: body.activity?.trim() || null,
    difficulty: body.difficulty || 'intermediate',
    tags: Array.isArray(body.tags) ? body.tags : [],
    coverImage: body.coverImage || null,
    isFavorite: Boolean(body.isFavorite),
    imported: Boolean(body.imported),
    sourceLibraryId: body.sourceLibraryId || null,
    visibility: body.visibility === 'shared' ? 'shared' : 'private',
    items,
    intervals: flatIntervals,
    schedule: body.schedule || null
  });

  rawAll.push(routine);
  setLocal(key, rawAll);
  markPendingChanges();
  await syncNow({ forcePush: true, retryCount: 1 });
  return normalizeRoutine(routine);
}

export async function updateRoutine(id, body) {
  ensureData();
  const key = getKey('routines');
  const rawAll = getLocal(key, []);
  const idx = rawAll.findIndex((r) => r.id === id && !r.deletedAt);
  if (idx === -1) throw new Error('Routine not found.');

  const errors = validateRoutine(body, filterActiveEntities(rawAll), id);
  if (errors.length) throw new Error(errors[0]);

  const rawItems = Array.isArray(body.items)
    ? body.items
    : Array.isArray(body.intervals)
    ? body.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  rawAll[idx] = stampEntity(
    {
      ...rawAll[idx],
      name: body.name.trim(),
      description: body.description?.trim() || '',
      activity: body.activity?.trim() || null,
      difficulty: body.difficulty || rawAll[idx].difficulty || 'intermediate',
      tags: Array.isArray(body.tags) ? body.tags : rawAll[idx].tags || [],
      coverImage: body.coverImage !== undefined ? body.coverImage : rawAll[idx].coverImage || null,
      isFavorite: body.isFavorite !== undefined ? Boolean(body.isFavorite) : Boolean(rawAll[idx].isFavorite),
      visibility: body.visibility === 'shared' ? 'shared' : rawAll[idx].visibility || 'private',
      items,
      intervals: flatIntervals,
      schedule: body.schedule !== undefined ? body.schedule : rawAll[idx].schedule || null
    },
    rawAll[idx]
  );

  setLocal(key, rawAll);
  markPendingChanges();
  await syncNow({ forcePush: true, retryCount: 1 });
  return normalizeRoutine(rawAll[idx]);
}

export async function deleteRoutine(id) {
  return bulkDeleteRoutines([id]);
}

export async function bulkDeleteRoutines(ids) {
  ensureData();
  const key = getKey('routines');
  const nowIso = new Date().toISOString();
  const idSet = new Set(ids);
  const rawAll = getLocal(key, []).map((r) =>
    idSet.has(r.id) ? stampEntity({ ...r, deletedAt: nowIso }, r, nowIso) : r
  );
  setLocal(key, rawAll);
  markPendingChanges();
  await syncNow({ forcePush: true, retryCount: 1 });
  return { success: true };
}

export async function duplicateRoutine(id) {
  const routines = await getRoutines();
  const rawSource = routines.find((r) => r.id === id);
  if (!rawSource) throw new Error('Routine not found.');
  const source = normalizeRoutine(rawSource);

  let base = source.name + ' (copy)';
  let name = base;
  let counter = 2;
  while (routines.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
    name = `${base} ${counter++}`;
  }

  return createRoutine({
    ...source,
    name,
    isFavorite: false,
    items: cloneTreeWithNewIds(source.items)
  });
}

export async function checkName(name, excludeId) {
  if (!name) return { available: false };
  ensureData();
  const routines = filterActiveEntities(getLocal(getKey('routines'), []));
  const taken = routines.some((r) => r.name.toLowerCase() === name.toLowerCase() && r.id !== excludeId);
  return { available: !taken };
}

// ── Config API (Local-first + Authenticated Sync) ───────
export async function getConfig() {
  ensureData();
  const key = getKey('config');

  if (getAuthToken()) {
    await syncNow({ forcePush: getPendingCount() > 0, retryCount: 0 });
  }

  return getLocal(key, { language: 'en', theme: 'obsidian', intervalTypes: [], activities: [] });
}

export async function updateConfig(body) {
  ensureData();
  const key = getKey('config');
  const current = getLocal(key, { language: 'en', theme: 'obsidian', intervalTypes: [], activities: [] });
  const nowIso = new Date().toISOString();
  const updated = {
    ...current,
    ...body,
    language: body.language || current.language,
    theme: body.theme || current.theme || 'obsidian',
    intervalTypes: Array.isArray(body.intervalTypes) ? body.intervalTypes : current.intervalTypes,
    activities: Array.isArray(body.activities) ? body.activities : current.activities,
    version: (Number(current.version) || 1) + 1,
    updatedAt: nowIso
  };
  setLocal(key, updated);
  markPendingChanges();
  await syncNow({ forcePush: true, retryCount: 1 });
  return updated;
}

// ── Sessions API (Local-first + Authenticated Sync) ─────
export async function getSessions(from, to) {
  ensureData();
  const key = getKey('sessions');

  if (getAuthToken()) {
    await syncNow({ forcePush: getPendingCount() > 0, retryCount: 0 });
  }

  let sessions = filterActiveEntities(getLocal(key, []));
  if (from) {
    const fromDate = new Date(from);
    sessions = sessions.filter((s) => new Date(s.completedAt) >= fromDate);
  }
  if (to) {
    const toDate = new Date(to);
    sessions = sessions.filter((s) => new Date(s.completedAt) <= toDate);
  }
  sessions.sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
  return sessions;
}

export async function createSession(body) {
  ensureData();
  const key = getKey('sessions');
  const rawAll = getLocal(key, []);
  const session = stampEntity({
    id: uuidv4(),
    routineId: body.routineId || null,
    routineName: body.routineName,
    activity: body.activity || null,
    startedAt: body.startedAt || null,
    completedAt: body.completedAt || new Date().toISOString(),
    totalDurationSec: body.totalDurationSec,
    plannedDurationSec: body.plannedDurationSec || body.totalDurationSec,
    intervalCount: body.intervalCount || 0,
    completedIntervals: body.completedIntervals ?? body.intervalCount ?? 0,
    skippedIntervals: body.skippedIntervals || 0,
    completedBlocks: body.completedBlocks || 0,
    status: body.status === 'partial' ? 'partial' : 'completed',
    notes: body.notes || '',
    ...(body.sessionType ? { sessionType: body.sessionType } : {}),
    ...(body.overtimeTotalSec > 0 ? { overtimeTotalSec: Math.round(body.overtimeTotalSec) } : {}),
    ...(Array.isArray(body.intervalLog) && body.intervalLog.length > 0 ? { intervalLog: body.intervalLog } : {}),
    ...(body.performance ? { performance: body.performance } : {})
  });
  rawAll.push(session);
  setLocal(key, rawAll);
  markPendingChanges();
  await syncNow({ forcePush: true, retryCount: 1 });
  return session;
}

export async function deleteSession(id) {
  ensureData();
  const key = getKey('sessions');
  const nowIso = new Date().toISOString();
  const rawAll = getLocal(key, []).map((s) =>
    s.id === id ? stampEntity({ ...s, deletedAt: nowIso }, s, nowIso) : s
  );
  setLocal(key, rawAll);
  markPendingChanges();
  await syncNow({ forcePush: true, retryCount: 1 });
  return { success: true };
}

export async function updateSession(id, patch) {
  ensureData();
  const key = getKey('sessions');
  const rawAll = getLocal(key, []);
  const idx = rawAll.findIndex((s) => s.id === id && !s.deletedAt);
  if (idx === -1) throw new Error('Session not found.');
  rawAll[idx] = stampEntity({ ...rawAll[idx], ...patch }, rawAll[idx]);
  setLocal(key, rawAll);
  markPendingChanges();
  await syncNow({ forcePush: true, retryCount: 1 });
  return rawAll[idx];
}

// ── Section Templates API (Local-first + Authenticated Sync) ─
export async function getSectionTemplates() {
  ensureData();
  const key = getKey('section_templates');

  if (getAuthToken()) {
    await syncNow({ forcePush: getPendingCount() > 0, retryCount: 0 });
  }

  const raw = filterActiveEntities(getLocal(key, []));
  return raw.map((tpl) => {
    const rawItems = Array.isArray(tpl.items)
      ? tpl.items
      : Array.isArray(tpl.intervals)
      ? tpl.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
      : [];

    return {
      ...tpl,
      items: normalizeTreeItems(rawItems)
    };
  });
}

export async function getSectionTemplate(id) {
  const templates = await getSectionTemplates();
  const found = templates.find((t) => t.id === id);
  if (!found) throw new Error('Section template not found.');
  return found;
}

export async function createSectionTemplate(body) {
  return saveSectionAsTemplate(body);
}

export async function updateSectionTemplate(id, body) {
  ensureData();
  const key = getKey('section_templates');
  const rawAll = getLocal(key, []);
  const idx = rawAll.findIndex((t) => t.id === id && !t.deletedAt);
  if (idx === -1) throw new Error('Section template not found.');

  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    throw new Error('Template name is required.');
  }

  const rawItems = Array.isArray(body.items)
    ? body.items
    : Array.isArray(body.intervals)
    ? body.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  if (flatIntervals.length === 0) {
    throw new Error('Cannot save an empty section as template.');
  }

  rawAll[idx] = stampEntity(
    {
      ...rawAll[idx],
      name: body.name.trim(),
      description: body.description?.trim() || '',
      category: body.category || rawAll[idx].category || 'general',
      repetitions: Math.max(1, parseInt(body.repetitions ?? rawAll[idx].repetitions, 10) || 1),
      restBetweenRepsSec: Math.max(0, parseInt(body.restBetweenRepsSec ?? rawAll[idx].restBetweenRepsSec, 10) || 0),
      restAfterSectionSec: Math.max(0, parseInt(body.restAfterSectionSec ?? rawAll[idx].restAfterSectionSec, 10) || 0),
      items: cloneTreeWithNewIds(items)
    },
    rawAll[idx]
  );

  setLocal(key, rawAll);
  markPendingChanges();
  if (body.propagateToRoutines !== false) {
    await propagateTemplateToRoutines(rawAll[idx], { skipSync: true });
  }
  await syncNow({ forcePush: true, retryCount: 1 });
  return rawAll[idx];
}

export async function getRoutinesLinkedToTemplate(templateId, excludeRoutineId = null) {
  const [routines, templates] = await Promise.all([getRoutines(), getSectionTemplates()]);
  return findRoutinesAffectedByTemplate(routines, templates, templateId, excludeRoutineId);
}

export async function propagateTemplateToRoutines(updatedTemplate, { excludeRoutineId = null, skipSync = false } = {}) {
  ensureData();
  const rKey = getKey('routines');
  const tKey = getKey('section_templates');
  const rawRoutines = getLocal(rKey, []);
  const rawTemplates = getLocal(tKey, []);
  const nowIso = new Date().toISOString();

  const normalizedRoutines = rawRoutines.map((r) => {
    if (!r || r.deletedAt) return r;
    const rawItems = Array.isArray(r.items)
      ? r.items
      : Array.isArray(r.intervals)
      ? r.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
      : [];
    return { ...r, items: normalizeTreeItems(rawItems) };
  });

  const normalizedTemplates = rawTemplates.map((tpl) => {
    if (!tpl || tpl.deletedAt) return tpl;
    const rawItems = Array.isArray(tpl.items)
      ? tpl.items
      : Array.isArray(tpl.intervals)
      ? tpl.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
      : [];
    return { ...tpl, items: normalizeTreeItems(rawItems) };
  });

  const cascade = propagateTemplateCascade({
    templates: normalizedTemplates,
    routines: normalizedRoutines,
    updatedTemplate,
    excludeRoutineId,
    stampFn: (entity, prev, iso) => stampEntity(entity, prev, iso),
    nowIso
  });

  const updatedRoutineIdSet = new Set(cascade.updatedRoutineIds);
  const nextRoutines = cascade.nextRoutines.map((r) =>
    r && updatedRoutineIdSet.has(r.id)
      ? { ...r, intervals: extractFlatIntervals(r.items || []) }
      : r
  );

  const updatedTemplateIdSet = new Set(cascade.updatedTemplateIds);
  const updatedTemplates = cascade.nextTemplates.filter((t) => t && updatedTemplateIdSet.has(t.id));

  let anyUpdated = false;
  if (cascade.updatedTemplateIds.length > 0) {
    setLocal(tKey, cascade.nextTemplates);
    anyUpdated = true;
  }
  if (cascade.updatedRoutineIds.length > 0) {
    setLocal(rKey, nextRoutines);
    anyUpdated = true;
  }

  if (anyUpdated) {
    markPendingChanges();
    if (!skipSync) {
      await syncNow({ forcePush: true, retryCount: 1 });
    }
  }

  return {
    updatedCount: cascade.updatedRoutineIds.length,
    updatedTemplateIds: cascade.updatedTemplateIds,
    updatedRoutineIds: cascade.updatedRoutineIds,
    updatedTemplates
  };
}

export async function unlinkTemplateFromAllRoutines(templateIds, { skipSync = false } = {}) {
  ensureData();
  const rKey = getKey('routines');
  const tKey = getKey('section_templates');
  const rawRoutines = getLocal(rKey, []);
  const rawTemplates = getLocal(tKey, []);
  const nowIso = new Date().toISOString();
  const idSet = new Set(Array.isArray(templateIds) ? templateIds : [templateIds]);
  let unlinkedRoutines = 0;
  let unlinkedTemplates = 0;

  const nextRoutines = rawRoutines.map((r) => {
    if (!r || r.deletedAt) return r;
    const rawItems = Array.isArray(r.items)
      ? r.items
      : Array.isArray(r.intervals)
      ? r.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
      : [];
    const res = unlinkTemplateIdInTree(normalizeTreeItems(rawItems), idSet);
    if (res.unlinkedCount > 0) {
      unlinkedRoutines += 1;
      return stampEntity(
        {
          ...r,
          items: res.items,
          intervals: extractFlatIntervals(res.items)
        },
        r,
        nowIso
      );
    }
    return r;
  });

  const nextTemplates = rawTemplates.map((tpl) => {
    if (!tpl || tpl.deletedAt || idSet.has(tpl.id)) return tpl;
    const rawItems = Array.isArray(tpl.items)
      ? tpl.items
      : Array.isArray(tpl.intervals)
      ? tpl.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
      : [];
    const res = unlinkTemplateIdInTree(normalizeTreeItems(rawItems), idSet);
    if (res.unlinkedCount > 0) {
      unlinkedTemplates += 1;
      return stampEntity(
        {
          ...tpl,
          items: res.items
        },
        tpl,
        nowIso
      );
    }
    return tpl;
  });

  if (unlinkedRoutines > 0) {
    setLocal(rKey, nextRoutines);
  }
  if (unlinkedTemplates > 0) {
    setLocal(tKey, nextTemplates);
  }
  if (unlinkedRoutines > 0 || unlinkedTemplates > 0) {
    markPendingChanges();
    if (!skipSync) {
      await syncNow({ forcePush: true, retryCount: 1 });
    }
  }
  return { unlinkedRoutines, unlinkedTemplates };
}

export async function duplicateSectionTemplate(id) {
  const templates = await getSectionTemplates();
  const source = templates.find((t) => t.id === id);
  if (!source) throw new Error('Section template not found.');

  let base = source.name + ' (copy)';
  let name = base;
  let counter = 2;
  while (templates.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
    name = `${base} ${counter++}`;
  }

  const rawItems = Array.isArray(source.items)
    ? source.items
    : Array.isArray(source.intervals)
    ? source.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  return saveSectionAsTemplate({
    ...source,
    name,
    items: cloneTreeWithNewIds(normalizeTreeItems(rawItems))
  });
}

export async function deleteSectionTemplate(id) {
  return bulkDeleteSectionTemplates([id]);
}

export async function bulkDeleteSectionTemplates(ids) {
  ensureData();
  const key = getKey('section_templates');
  const nowIso = new Date().toISOString();
  const idSet = new Set(ids);
  const rawAll = getLocal(key, []).map((t) =>
    idSet.has(t.id) ? stampEntity({ ...t, deletedAt: nowIso }, t, nowIso) : t
  );
  setLocal(key, rawAll);
  markPendingChanges();
  await unlinkTemplateFromAllRoutines(ids, { skipSync: true });
  await syncNow({ forcePush: true, retryCount: 1 });
  return { success: true };
}

export async function saveSectionAsTemplate(body) {
  ensureData();
  const key = getKey('section_templates');
  const rawAll = getLocal(key, []);

  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    throw new Error('Template name is required.');
  }

  const rawItems = Array.isArray(body.items)
    ? body.items
    : Array.isArray(body.intervals)
    ? body.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  if (flatIntervals.length === 0) {
    throw new Error('Cannot save an empty section as template.');
  }

  const template = stampEntity({
    id: uuidv4(),
    name: body.name.trim(),
    description: body.description?.trim() || '',
    category: body.category || 'general',
    repetitions: Math.max(1, parseInt(body.repetitions, 10) || 1),
    restBetweenRepsSec: Math.max(0, parseInt(body.restBetweenRepsSec, 10) || 0),
    restAfterSectionSec: Math.max(0, parseInt(body.restAfterSectionSec, 10) || 0),
    items: cloneTreeWithNewIds(items)
  });

  rawAll.push(template);
  setLocal(key, rawAll);
  markPendingChanges();
  await syncNow({ forcePush: true, retryCount: 1 });
  return template;
}
