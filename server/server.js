import express from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'routines.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

// ── Ensure data dir + seed file ──────────────────────
function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    const seed = {
      routines: [
        {
          id: uuidv4(),
          name: 'Morning Stretch',
          intervals: [
            { id: uuidv4(), duration: 30, unit: 'seconds', type: 'warmup', description: 'Arm circles' },
            { id: uuidv4(), duration: 60, unit: 'seconds', type: 'work', description: 'Forward fold hold' },
            { id: uuidv4(), duration: 30, unit: 'seconds', type: 'rest', description: 'Shake it out' },
            { id: uuidv4(), duration: 60, unit: 'seconds', type: 'work', description: 'Pigeon stretch each side' },
            { id: uuidv4(), duration: 20, unit: 'seconds', type: 'cooldown', description: 'Deep breaths' },
          ],
          schedule: { daysOfWeek: ['mon', 'wed', 'fri'], timeOfDay: '07:00' },
        },
      ],
    };
    writeData(seed);
  }
  if (!fs.existsSync(CONFIG_FILE)) {
    const seedConfig = {
      language: 'en',
      intervalTypes: ['work', 'rest', 'warmup', 'cooldown'],
      activities: []
    };
    writeConfig(seedConfig);
  }
  if (!fs.existsSync(SESSIONS_FILE)) {
    writeSessions([]);
  }
}

// ── Read / Write helpers (atomic write) ──────────────
function readData() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  } catch {
    return { routines: [] };
  }
}

function writeData(data) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, DATA_FILE);
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
  } catch {
    return { language: 'en', intervalTypes: ['work', 'rest', 'warmup', 'cooldown'], activities: [] };
  }
}

function writeConfig(data) {
  const tmp = CONFIG_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, CONFIG_FILE);
}

function readSessions() {
  try {
    return JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf-8'));
  } catch {
    return [];
  }
}

function writeSessions(data) {
  const tmp = SESSIONS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, SESSIONS_FILE);
}

// ── Validation ───────────────────────────────────────
const VALID_UNITS = ['seconds', 'minutes'];
const VALID_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function validateRoutine(body, existingRoutines, excludeId = null) {
  const errors = [];

  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    errors.push('Name is required.');
  } else {
    const dup = existingRoutines.find(
      (r) => r.name.toLowerCase() === body.name.trim().toLowerCase() && r.id !== excludeId
    );
    if (dup) errors.push('A routine with this name already exists.');
  }

  if (body.description && (typeof body.description !== 'string' || body.description.length > 500)) {
    errors.push('Routine description must be a string up to 500 characters.');
  }

  if (body.activity && (typeof body.activity !== 'string' || body.activity.length > 100)) {
    errors.push('Routine activity must be a string up to 100 characters.');
  }

  if (!Array.isArray(body.intervals) || body.intervals.length === 0) {
    errors.push('At least one interval is required.');
  } else {
    body.intervals.forEach((iv, i) => {
      if (!Number.isInteger(iv.duration) || iv.duration < 1) errors.push(`Interval ${i + 1}: duration must be a positive integer.`);
      if (!VALID_UNITS.includes(iv.unit)) errors.push(`Interval ${i + 1}: unit must be seconds or minutes.`);
      if (typeof iv.type !== 'string' || !iv.type.trim()) errors.push(`Interval ${i + 1}: type must be a non-empty string.`);
      if (iv.description && iv.description.length > 500) errors.push(`Interval ${i + 1}: description max 500 chars.`);
    });
  }

  if (body.schedule) {
    const s = body.schedule;
    if (s.daysOfWeek) {
      if (!Array.isArray(s.daysOfWeek) || s.daysOfWeek.some((d) => !VALID_DAYS.includes(d))) {
        errors.push('Schedule: invalid day of week.');
      }
    }
    if (s.timeOfDay && !/^\d{2}:\d{2}$/.test(s.timeOfDay)) {
      errors.push('Schedule: timeOfDay must be HH:mm.');
    }
  }

  return errors;
}

// ── App ──────────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());

ensureDataFile();

// GET config
app.get('/api/config', (_req, res) => {
  res.json(readConfig());
});

// PUT config
app.put('/api/config', (req, res) => {
  const current = readConfig();
  const updated = {
    language: req.body.language || current.language,
    intervalTypes: Array.isArray(req.body.intervalTypes) ? req.body.intervalTypes : current.intervalTypes,
    activities: Array.isArray(req.body.activities) ? req.body.activities : current.activities
  };
  writeConfig(updated);
  res.json(updated);
});

// GET all routines
app.get('/api/routines', (_req, res) => {
  const data = readData();
  res.json(data.routines);
});

// GET single routine
app.get('/api/routines/:id', (req, res) => {
  const data = readData();
  const routine = data.routines.find((r) => r.id === req.params.id);
  if (!routine) return res.status(404).json({ error: 'Routine not found.' });
  res.json(routine);
});

// POST create routine
app.post('/api/routines', (req, res) => {
  const data = readData();
  const errors = validateRoutine(req.body, data.routines);
  if (errors.length) return res.status(400).json({ errors });

  const routine = {
    id: uuidv4(),
    name: req.body.name.trim(),
    description: req.body.description?.trim() || '',
    activity: req.body.activity?.trim() || null,
    intervals: req.body.intervals.map((iv) => ({
      id: uuidv4(),
      duration: iv.duration,
      unit: iv.unit,
      type: iv.type,
      description: iv.description?.trim() || '',
    })),
    schedule: req.body.schedule || null,
  };

  data.routines.push(routine);
  writeData(data);
  res.status(201).json(routine);
});

// PUT update routine
app.put('/api/routines/:id', (req, res) => {
  const data = readData();
  const idx = data.routines.findIndex((r) => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Routine not found.' });

  const errors = validateRoutine(req.body, data.routines, req.params.id);
  if (errors.length) return res.status(400).json({ errors });

  data.routines[idx] = {
    id: req.params.id,
    name: req.body.name.trim(),
    description: req.body.description?.trim() || '',
    activity: req.body.activity?.trim() || null,
    intervals: req.body.intervals.map((iv) => ({
      id: iv.id || uuidv4(),
      duration: iv.duration,
      unit: iv.unit,
      type: iv.type,
      description: iv.description?.trim() || '',
    })),
    schedule: req.body.schedule || null,
  };

  writeData(data);
  res.json(data.routines[idx]);
});

// DELETE routine(s)  body: { ids: [...] } or single via param
app.delete('/api/routines/:id', (req, res) => {
  const data = readData();
  const idsToDelete = req.body?.ids?.length ? req.body.ids : [req.params.id];
  const before = data.routines.length;
  data.routines = data.routines.filter((r) => !idsToDelete.includes(r.id));
  if (data.routines.length === before) return res.status(404).json({ error: 'No matching routines found.' });
  writeData(data);
  res.json({ deleted: before - data.routines.length });
});

// Also support bulk delete via POST for convenience
app.post('/api/routines/bulk-delete', (req, res) => {
  const data = readData();
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids array required.' });
  const before = data.routines.length;
  data.routines = data.routines.filter((r) => !ids.includes(r.id));
  writeData(data);
  res.json({ deleted: before - data.routines.length });
});

// POST duplicate routine
app.post('/api/routines/:id/duplicate', (req, res) => {
  const data = readData();
  const source = data.routines.find((r) => r.id === req.params.id);
  if (!source) return res.status(404).json({ error: 'Routine not found.' });

  // Generate unique name
  let base = source.name + ' (copy)';
  let name = base;
  let counter = 2;
  while (data.routines.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
    name = `${base} ${counter++}`;
  }

  const clone = {
    id: uuidv4(),
    name,
    description: source.description || '',
    activity: source.activity || null,
    intervals: source.intervals.map((iv) => ({ ...iv, id: uuidv4() })),
    schedule: source.schedule ? JSON.parse(JSON.stringify(source.schedule)) : null,
  };

  data.routines.push(clone);
  writeData(data);
  res.status(201).json(clone);
});

// Check unique name
app.get('/api/check-name', (req, res) => {
  const name = req.query.name;
  const excludeId = req.query.excludeId;
  if (!name) return res.json({ available: false });
  const data = readData();
  const taken = data.routines.some(
    (r) => r.name.toLowerCase() === name.toLowerCase() && r.id !== excludeId
  );
  res.json({ available: !taken });
});

// ── SESSIONS ─────────────────────────────────────────

// GET sessions (optional ?from=ISO&to=ISO filtering)
app.get('/api/sessions', (req, res) => {
  let sessions = readSessions();
  const { from, to } = req.query;
  if (from) {
    const fromDate = new Date(from);
    sessions = sessions.filter(s => new Date(s.completedAt) >= fromDate);
  }
  if (to) {
    const toDate = new Date(to);
    sessions = sessions.filter(s => new Date(s.completedAt) <= toDate);
  }
  // Sort newest first
  sessions.sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
  res.json(sessions);
});

// POST create session
app.post('/api/sessions', (req, res) => {
  const { routineId, routineName, activity, totalDurationSec, intervalCount } = req.body;
  if (!routineName || typeof totalDurationSec !== 'number') {
    return res.status(400).json({ error: 'routineName and totalDurationSec are required.' });
  }

  const session = {
    id: uuidv4(),
    routineId: routineId || null,
    routineName,
    activity: activity || null,
    totalDurationSec,
    intervalCount: intervalCount || 0,
    completedAt: req.body.completedAt || new Date().toISOString()
  };

  const sessions = readSessions();
  sessions.push(session);
  writeSessions(sessions);
  res.status(201).json(session);
});

// DELETE session
app.delete('/api/sessions/:id', (req, res) => {
  const sessions = readSessions();
  const filtered = sessions.filter(s => s.id !== req.params.id);
  if (filtered.length === sessions.length) {
    return res.status(404).json({ error: 'Session not found.' });
  }
  writeSessions(filtered);
  res.json({ deleted: 1 });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`✅ Routine Trainer API running on http://localhost:${PORT}`));
