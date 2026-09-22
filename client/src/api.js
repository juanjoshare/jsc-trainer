const AUTH_USER_KEY = 'rt_auth_user';

export function getActiveUser() {
  try {
    const val = localStorage.getItem(AUTH_USER_KEY);
    return val ? JSON.parse(val) : null;
  } catch {
    return null;
  }
}

export function setActiveUser(user) {
  if (user) {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(AUTH_USER_KEY);
  }
}

function getActiveUserId() {
  const user = getActiveUser();
  if (user && (user.id || user.email || user.sub)) {
    const raw = (user.id || user.email || user.sub).toString().toLowerCase();
    return raw.replace(/[^a-z0-9_]/g, '_');
  }
  return 'guest';
}

function getKey(type) {
  const uid = getActiveUserId();
  return `rt_${uid}_${type}`;
}

// Helper for generating UUIDs
function uuidv4() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxx-xxxx-xxxx-xxxx'.replace(/[x]/g, () => (Math.random() * 16 | 0).toString(16));
}

// ── Local Storage Helpers ─────────────────────────────
function getLocal(key, defaultVal) {
  try {
    const val = localStorage.getItem(key);
    return val ? JSON.parse(val) : defaultVal;
  } catch {
    return defaultVal;
  }
}

function setLocal(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}

// ── Recursive Normalization Helpers ────────────────────
export function normalizeTreeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];

  return rawItems.map(item => {
    if (item.itemType === 'section') {
      const childRaw = Array.isArray(item.items)
        ? item.items
        : (Array.isArray(item.intervals) ? item.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

      return {
        id: item.id || uuidv4(),
        itemType: 'section',
        name: item.name?.trim() || 'Section',
        description: item.description?.trim() || '',
        items: normalizeTreeItems(childRaw)
      };
    }

    return {
      id: item.id || uuidv4(),
      itemType: 'interval',
      duration: Number(item.duration) || 30,
      unit: item.unit === 'minutes' ? 'minutes' : 'seconds',
      type: item.type || 'work',
      description: item.description?.trim() || '',
      images: Array.isArray(item.images) ? item.images.map(img => ({
        id: img.id || uuidv4(),
        dataUrl: img.dataUrl || (typeof img === 'string' ? img : ''),
        name: img.name || 'image',
        sizeBytes: img.sizeBytes || 0
      })).filter(img => Boolean(img.dataUrl)).slice(0, 5) : []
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
  return items.map(item => {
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
      images: (item.images || []).map(img => ({ ...img, id: uuidv4() }))
    };
  });
}

// ── Initialization (Seeding defaults per user) ──────────
export function ensureData() {
  const routinesKey = getKey('routines');
  const configKey = getKey('config');
  const sessionsKey = getKey('sessions');
  const templatesKey = getKey('section_templates');

  if (!localStorage.getItem(routinesKey)) {
    setLocal(routinesKey, [{
      id: uuidv4(),
      name: 'Morning Stretch',
      items: [
        { id: uuidv4(), itemType: 'interval', duration: 30, unit: 'seconds', type: 'warmup', description: 'Arm circles', images: [] },
        { id: uuidv4(), itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Forward fold hold', images: [] },
        { id: uuidv4(), itemType: 'interval', duration: 30, unit: 'seconds', type: 'rest', description: 'Shake it out', images: [] },
        { id: uuidv4(), itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Pigeon stretch each side', images: [] },
        { id: uuidv4(), itemType: 'interval', duration: 20, unit: 'seconds', type: 'cooldown', description: 'Deep breaths', images: [] }
      ],
      schedule: { daysOfWeek: ['mon', 'wed', 'fri'], timeOfDay: '07:00' }
    }]);
  }
  if (!localStorage.getItem(configKey)) {
    setLocal(configKey, { language: 'en', theme: 'obsidian', intervalTypes: [], activities: [] });
  }
  if (!localStorage.getItem(sessionsKey)) {
    setLocal(sessionsKey, []);
  }
  if (!localStorage.getItem(templatesKey)) {
    setLocal(templatesKey, []);
  }
}
ensureData();

function normalizeRoutine(routine) {
  if (!routine) return null;
  const rawItems = Array.isArray(routine.items)
    ? routine.items
    : (Array.isArray(routine.intervals) ? routine.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  return {
    ...routine,
    items,
    intervals: flatIntervals
  };
}

// ── Validation Helpers ─────────────────────────────────
function validateRoutine(body, existingRoutines, excludeId = null) {
  const errors = [];
  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    errors.push('Name is required.');
  } else {
    const dup = existingRoutines.find(r => r.name.toLowerCase() === body.name.trim().toLowerCase() && r.id !== excludeId);
    if (dup) errors.push('A routine with this name already exists.');
  }
  
  const rawItems = Array.isArray(body.items) 
    ? body.items 
    : (Array.isArray(body.intervals) ? body.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  if (flatIntervals.length === 0) {
    errors.push('At least one interval is required.');
  }
  return errors;
}

// ── Routines API ───────────────────────────────────────
export async function getRoutines() {
  ensureData();
  const raw = getLocal(getKey('routines'), []);
  return raw.map(normalizeRoutine);
}

export async function getRoutine(id) {
  ensureData();
  const routines = getLocal(getKey('routines'), []);
  const routine = routines.find(r => r.id === id);
  if (!routine) throw new Error('Routine not found.');
  return normalizeRoutine(routine);
}

export async function createRoutine(body) {
  ensureData();
  const key = getKey('routines');
  const routines = getLocal(key, []);
  const errors = validateRoutine(body, routines);
  if (errors.length) throw new Error(errors[0]);

  const rawItems = Array.isArray(body.items) 
    ? body.items 
    : (Array.isArray(body.intervals) ? body.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  const routine = {
    id: uuidv4(),
    name: body.name.trim(),
    description: body.description?.trim() || '',
    activity: body.activity?.trim() || null,
    items,
    intervals: flatIntervals,
    schedule: body.schedule || null
  };

  routines.push(routine);
  setLocal(key, routines);
  return routine;
}

export async function updateRoutine(id, body) {
  ensureData();
  const key = getKey('routines');
  const routines = getLocal(key, []);
  const idx = routines.findIndex(r => r.id === id);
  if (idx === -1) throw new Error('Routine not found.');

  const errors = validateRoutine(body, routines, id);
  if (errors.length) throw new Error(errors[0]);

  const rawItems = Array.isArray(body.items) 
    ? body.items 
    : (Array.isArray(body.intervals) ? body.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  routines[idx] = {
    ...routines[idx],
    name: body.name.trim(),
    description: body.description?.trim() || '',
    activity: body.activity?.trim() || null,
    items,
    intervals: flatIntervals,
    schedule: body.schedule || null
  };

  setLocal(key, routines);
  return routines[idx];
}

export async function deleteRoutine(id) {
  ensureData();
  const key = getKey('routines');
  let routines = getLocal(key, []);
  routines = routines.filter(r => r.id !== id);
  setLocal(key, routines);
  return { success: true };
}

export async function bulkDeleteRoutines(ids) {
  ensureData();
  const key = getKey('routines');
  let routines = getLocal(key, []);
  routines = routines.filter(r => !ids.includes(r.id));
  setLocal(key, routines);
  return { success: true };
}

export async function duplicateRoutine(id) {
  ensureData();
  const key = getKey('routines');
  const routines = getLocal(key, []);
  const rawSource = routines.find(r => r.id === id);
  if (!rawSource) throw new Error('Routine not found.');
  const source = normalizeRoutine(rawSource);

  let base = source.name + ' (copy)';
  let name = base;
  let counter = 2;
  while (routines.some(r => r.name.toLowerCase() === name.toLowerCase())) {
    name = `${base} ${counter++}`;
  }

  const items = cloneTreeWithNewIds(source.items);
  const flatIntervals = extractFlatIntervals(items);

  const clone = {
    ...source,
    id: uuidv4(),
    name,
    items,
    intervals: flatIntervals
  };

  routines.push(clone);
  setLocal(key, routines);
  return clone;
}

export async function checkName(name, excludeId) {
  if (!name) return { available: false };
  ensureData();
  const routines = getLocal(getKey('routines'), []);
  const taken = routines.some(r => r.name.toLowerCase() === name.toLowerCase() && r.id !== excludeId);
  return { available: !taken };
}

// ── Config API ─────────────────────────────────────────
export async function getConfig() {
  ensureData();
  return getLocal(getKey('config'), { language: 'en', theme: 'obsidian', intervalTypes: [], activities: [] });
}

export async function updateConfig(body) {
  ensureData();
  const key = getKey('config');
  const current = await getConfig();
  const updated = {
    language: body.language || current.language,
    theme: body.theme || current.theme || 'obsidian',
    intervalTypes: Array.isArray(body.intervalTypes) ? body.intervalTypes : current.intervalTypes,
    activities: Array.isArray(body.activities) ? body.activities : current.activities
  };
  setLocal(key, updated);
  return updated;
}

// ── Sessions API ───────────────────────────────────────
export async function getSessions(from, to) {
  ensureData();
  let sessions = getLocal(getKey('sessions'), []);
  if (from) {
    const fromDate = new Date(from);
    sessions = sessions.filter(s => new Date(s.completedAt) >= fromDate);
  }
  if (to) {
    const toDate = new Date(to);
    sessions = sessions.filter(s => new Date(s.completedAt) <= toDate);
  }
  sessions.sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
  return sessions;
}

export async function createSession(body) {
  ensureData();
  const key = getKey('sessions');
  const session = {
    id: uuidv4(),
    routineId: body.routineId || null,
    routineName: body.routineName,
    activity: body.activity || null,
    totalDurationSec: body.totalDurationSec,
    intervalCount: body.intervalCount || 0,
    completedAt: body.completedAt || new Date().toISOString()
  };
  const sessions = getLocal(key, []);
  sessions.push(session);
  setLocal(key, sessions);
  return session;
}

export async function deleteSession(id) {
  ensureData();
  const key = getKey('sessions');
  let sessions = getLocal(key, []);
  sessions = sessions.filter(s => s.id !== id);
  setLocal(key, sessions);
  return { success: true };
}

// ── Section Templates API ──────────────────────────────
export async function getSectionTemplates() {
  ensureData();
  const raw = getLocal(getKey('section_templates'), []);
  return raw.map(tpl => {
    const rawItems = Array.isArray(tpl.items)
      ? tpl.items
      : (Array.isArray(tpl.intervals) ? tpl.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

    return {
      ...tpl,
      items: normalizeTreeItems(rawItems)
    };
  });
}

export async function getSectionTemplate(id) {
  ensureData();
  const templates = await getSectionTemplates();
  const found = templates.find(t => t.id === id);
  if (!found) throw new Error('Section template not found.');
  return found;
}

export async function createSectionTemplate(body) {
  return saveSectionAsTemplate(body);
}

export async function updateSectionTemplate(id, body) {
  ensureData();
  const key = getKey('section_templates');
  const templates = getLocal(key, []);
  const idx = templates.findIndex(t => t.id === id);
  if (idx === -1) throw new Error('Section template not found.');

  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    throw new Error('Template name is required.');
  }

  const rawItems = Array.isArray(body.items)
    ? body.items
    : (Array.isArray(body.intervals) ? body.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  if (flatIntervals.length === 0) {
    throw new Error('Cannot save an empty section as template.');
  }

  templates[idx] = {
    ...templates[idx],
    name: body.name.trim(),
    description: body.description?.trim() || '',
    items: cloneTreeWithNewIds(items),
    updatedAt: new Date().toISOString()
  };

  setLocal(key, templates);
  return templates[idx];
}

export async function duplicateSectionTemplate(id) {
  ensureData();
  const key = getKey('section_templates');
  const templates = getLocal(key, []);
  const source = templates.find(t => t.id === id);
  if (!source) throw new Error('Section template not found.');

  let base = source.name + ' (copy)';
  let name = base;
  let counter = 2;
  while (templates.some(t => t.name.toLowerCase() === name.toLowerCase())) {
    name = `${base} ${counter++}`;
  }

  const rawItems = Array.isArray(source.items)
    ? source.items
    : (Array.isArray(source.intervals) ? source.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  const cloned = {
    ...source,
    id: uuidv4(),
    name,
    items: cloneTreeWithNewIds(normalizeTreeItems(rawItems)),
    createdAt: new Date().toISOString()
  };

  templates.push(cloned);
  setLocal(key, templates);
  return cloned;
}

export async function deleteSectionTemplate(id) {
  ensureData();
  const key = getKey('section_templates');
  let templates = getLocal(key, []);
  templates = templates.filter(t => t.id !== id);
  setLocal(key, templates);
  return { success: true };
}

export async function bulkDeleteSectionTemplates(ids) {
  ensureData();
  const key = getKey('section_templates');
  let templates = getLocal(key, []);
  templates = templates.filter(t => !ids.includes(t.id));
  setLocal(key, templates);
  return { success: true };
}

export async function saveSectionAsTemplate(body) {
  ensureData();
  const key = getKey('section_templates');
  const templates = getLocal(key, []);

  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    throw new Error('Template name is required.');
  }

  const rawItems = Array.isArray(body.items)
    ? body.items
    : (Array.isArray(body.intervals) ? body.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  const items = normalizeTreeItems(rawItems);
  const flatIntervals = extractFlatIntervals(items);

  if (flatIntervals.length === 0) {
    throw new Error('Cannot save an empty section as template.');
  }

  const template = {
    id: uuidv4(),
    name: body.name.trim(),
    description: body.description?.trim() || '',
    items: cloneTreeWithNewIds(items),
    createdAt: new Date().toISOString()
  };

  templates.push(template);
  setLocal(key, templates);
  return template;
}
