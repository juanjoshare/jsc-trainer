import express from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dns from 'dns/promises';
import net from 'net';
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

// ── App & Security Config ────────────────────────────
const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

ensureDataFile();

const AUTH_SECRET = process.env.JSCTRAINER_AUTH_SECRET || (() => {
  const sf = path.join(DATA_DIR, '.auth_secret');
  if (fs.existsSync(sf)) return fs.readFileSync(sf, 'utf-8').trim();
  const generated = crypto.randomBytes(48).toString('base64');
  fs.writeFileSync(sf, generated, 'utf-8');
  return generated;
})();

const ALLOWED_CLIENT_IDS = (process.env.JSCTRAINER_GOOGLE_CLIENT_ID ||
  '503799406164-qadm00fj25hsb4f6lci9hfm5v0dfoiap.apps.googleusercontent.com')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const revokedTokens = new Set();
let cachedGoogleCerts = null;
let cachedCertsExp = 0;

function b64UrlEncode(buf) {
  return Buffer.from(buf).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function b64UrlDecode(str) {
  let pad = str.replace(/-/g, '+').replace(/_/g, '/');
  while (pad.length % 4) pad += '=';
  return Buffer.from(pad, 'base64');
}

async function getGoogleJwks() {
  if (cachedGoogleCerts && Date.now() < cachedCertsExp) return cachedGoogleCerts;
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) throw new Error('Failed to fetch Google certs');
  const data = await res.json();
  cachedGoogleCerts = data.keys || [];
  cachedCertsExp = Date.now() + 3600 * 1000;
  return cachedGoogleCerts;
}

async function verifyGoogleCredential(idToken) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Malformed Google ID token.');
  const header = JSON.parse(b64UrlDecode(parts[0]).toString('utf8'));
  const payload = JSON.parse(b64UrlDecode(parts[1]).toString('utf8'));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported Google token header.');

  const keys = await getGoogleJwks();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Unknown Google signing key.');

  const keyObj = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const ok = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    keyObj,
    b64UrlDecode(parts[2])
  );
  if (!ok) throw new Error('Invalid Google token signature.');

  const now = Math.floor(Date.now() / 1000);
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(payload.iss)) {
    throw new Error('Invalid Google token issuer.');
  }
  if (!ALLOWED_CLIENT_IDS.includes(payload.aud)) {
    throw new Error('Google token audience mismatch.');
  }
  if (!payload.exp || payload.exp <= now - 60) throw new Error('Google token expired.');
  if (!payload.sub) throw new Error('Google token missing subject.');
  if (payload.email && !payload.email_verified) throw new Error('Google email not verified.');

  return payload;
}

function issueSessionJwt(user) {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + 7 * 86400;
  const h = b64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64UrlEncode(JSON.stringify({
    iss: 'jsctrainer',
    aud: 'jsctrainer-api',
    sub: user.id,
    email: user.email,
    name: user.name,
    iat: now,
    exp,
    jti: uuidv4()
  }));
  const sig = b64UrlEncode(crypto.createHmac('sha256', AUTH_SECRET).update(`${h}.${p}`).digest());
  return { token: `${h}.${p}.${sig}`, expiresAt: exp };
}

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
  if (!token) return res.status(401).json({ success: false, error: 'Authentication token required.' });

  try {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Malformed token.');
    const expected = crypto.createHmac('sha256', AUTH_SECRET).update(`${parts[0]}.${parts[1]}`).digest();
    const actual = b64UrlDecode(parts[2]);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      throw new Error('Invalid signature.');
    }
    const payload = JSON.parse(b64UrlDecode(parts[1]).toString('utf8'));
    if (payload.iss !== 'jsctrainer' || payload.aud !== 'jsctrainer-api') throw new Error('Invalid claims.');
    if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) throw new Error('Token expired.');
    if (revokedTokens.has(payload.jti)) throw new Error('Token revoked.');

    const qUser = req.query.user;
    if (qUser && qUser !== payload.sub && !qUser.startsWith('u_')) {
      // Allow legacy key only if it matches user's own email key stored in user.json
      const uFile = path.join(DATA_DIR, 'v2', 'users', payload.sub, 'user.json');
      const uData = fs.existsSync(uFile) ? JSON.parse(fs.readFileSync(uFile, 'utf8')) : null;
      if (!uData || qUser !== uData.legacyUserKey) {
        return res.status(403).json({ success: false, error: 'Cross-user access forbidden.' });
      }
    } else if (qUser && qUser !== payload.sub) {
      return res.status(403).json({ success: false, error: 'Cross-user access forbidden.' });
    }

    req.auth = payload;
    next();
  } catch (err) {
    res.status(401).json({ success: false, error: err.message || 'Unauthorized.' });
  }
}

function getUserV2Dir(userId) {
  const safeId = String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(DATA_DIR, 'v2', 'users', safeId);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

app.post('/api/auth/google', async (req, res) => {
  try {
    const g = await verifyGoogleCredential(req.body?.credential);
    const userId = 'u_' + crypto.createHash('sha256').update(`jsctrainer:${g.sub}`).digest('hex').slice(0, 24);
    const legacyUserKey = (g.email || g.sub).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const dir = getUserV2Dir(userId);
    const user = {
      id: userId,
      sub: g.sub,
      email: g.email || '',
      name: g.name || 'Athlete',
      picture: g.picture || '',
      legacyUserKey
    };
    fs.writeFileSync(path.join(dir, 'user.json'), JSON.stringify(user, null, 2));
    const { token, expiresAt } = issueSessionJwt(user);
    res.json({ success: true, token, expiresAt, user });
  } catch (err) {
    res.status(401).json({ success: false, error: err.message });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const dir = getUserV2Dir(req.auth.sub);
  const uf = path.join(dir, 'user.json');
  if (!fs.existsSync(uf)) return res.status(401).json({ success: false, error: 'User not found.' });
  res.json({ success: true, user: JSON.parse(fs.readFileSync(uf, 'utf8')) });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  revokedTokens.add(req.auth.jti);
  res.json({ success: true });
});

app.get('/api/sync', requireAuth, (req, res) => {
  const dir = getUserV2Dir(req.auth.sub);
  const readCol = (name, def) => {
    const fp = path.join(dir, `${name}.json`);
    return fs.existsSync(fp) ? JSON.parse(fs.readFileSync(fp, 'utf8')) : def;
  };
  res.json({
    success: true,
    serverTime: new Date().toISOString(),
    routines: readCol('routines', []),
    sectionTemplates: readCol('section_templates', []),
    sessions: readCol('sessions', []),
    config: readCol('config', {}),
    conflicts: []
  });
});

app.post('/api/sync', requireAuth, (req, res) => {
  const dir = getUserV2Dir(req.auth.sub);
  const writeCol = (name, val) => {
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(val, null, 2));
  };
  if (Array.isArray(req.body?.routines)) writeCol('routines', req.body.routines);
  if (Array.isArray(req.body?.sectionTemplates)) writeCol('section_templates', req.body.sectionTemplates);
  if (Array.isArray(req.body?.sessions)) writeCol('sessions', req.body.sessions);
  if (req.body?.config && typeof req.body.config === 'object') writeCol('config', req.body.config);
  const readCol = (name, def) => {
    const fp = path.join(dir, `${name}.json`);
    return fs.existsSync(fp) ? JSON.parse(fs.readFileSync(fp, 'utf8')) : def;
  };
  res.json({
    success: true,
    serverTime: new Date().toISOString(),
    routines: readCol('routines', []),
    sectionTemplates: readCol('section_templates', []),
    sessions: readCol('sessions', []),
    config: readCol('config', {}),
    conflicts: []
  });
});

// ── Per-User Data Persistence (Authenticated & Isolated) ──
app.get('/api/data', requireAuth, (req, res) => {
  const type = ((req.query.type || 'routines').toString().toLowerCase()).replace(/[^a-z0-9_]/g, '_');
  if (!['routines', 'config', 'sessions', 'section_templates'].includes(type)) {
    return res.status(400).json({ success: false, error: 'Invalid type.' });
  }
  const filePath = path.join(getUserV2Dir(req.auth.sub), `${type}.json`);
  if (fs.existsSync(filePath)) {
    try {
      return res.json(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
    } catch {
      return res.json(null);
    }
  }
  return res.json(null);
});

app.post('/api/data', requireAuth, (req, res) => {
  const type = ((req.query.type || 'routines').toString().toLowerCase()).replace(/[^a-z0-9_]/g, '_');
  if (!['routines', 'config', 'sessions', 'section_templates'].includes(type)) {
    return res.status(400).json({ success: false, error: 'Invalid type.' });
  }
  const filePath = path.join(getUserV2Dir(req.auth.sub), `${type}.json`);
  fs.writeFileSync(filePath, JSON.stringify(req.body, null, 2), 'utf-8');
  res.json({ success: true, saved: true });
});

// ── Embeddability Inspector (SSRF-Safe Header Check) ─
function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  let normalized = ip.toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    normalized = normalized.slice(7);
  }
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [b0, b1] = parts;
    if (b0 === 0 || b0 === 10 || b0 === 127 || b0 >= 224) return true;
    if (b0 === 169 && b1 === 254) return true;
    if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;
    if (b0 === 192 && b1 === 168) return true;
    if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fe80:') || normalized.startsWith('fec0:') || normalized.startsWith('ff')) return true;
    const firstHex = parseInt(normalized.split(':')[0] || '0', 16);
    if ((firstHex & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    return false;
  }
  return true;
}

async function assertPublicHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim() || rawUrl.length > 2048) {
    throw new Error('invalid_url');
  }
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('invalid_scheme');
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || parsed.username || parsed.password || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('ssrf_blocked_host');
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) throw new Error('ssrf_blocked_ip');
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) throw new Error('dns_unresolved');
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) throw new Error('ssrf_blocked_ip');
  }
  return parsed;
}

function evaluateEmbedResponseHeaders(statusCode, xfo, csp, requestHost) {
  const xfoUpper = (xfo || '').toUpperCase();
  if (xfoUpper.includes('DENY') || xfoUpper.includes('SAMEORIGIN') || xfoUpper.includes('ALLOW-FROM')) {
    return { embeddable: false, reason: 'x_frame_options', statusCode };
  }
  if (csp) {
    const match = csp.match(/(?:^|;)\s*frame-ancestors\s+([^;]+)/i);
    if (match) {
      const tokens = match[1].trim().toLowerCase().split(/\s+/).filter(Boolean);
      const allows = tokens.some(
        (tok) => tok === '*' || tok === 'https:' || tok === 'http:' || (requestHost && tok.includes(requestHost.toLowerCase()))
      );
      if (!allows) {
        return { embeddable: false, reason: 'csp_frame_ancestors', statusCode };
      }
    }
  }
  if (statusCode === 401 || statusCode === 403 || statusCode === 451) {
    return { embeddable: false, reason: `http_status_${statusCode}`, statusCode };
  }
  return { embeddable: true, reason: 'ok', statusCode };
}

async function probeUrlEmbeddability(rawUrl, requestHost) {
  let current = await assertPublicHttpUrl(rawUrl);
  for (let hop = 0; hop <= 4; hop++) {
    await assertPublicHttpUrl(current.href);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    let resp;
    try {
      resp = await fetch(current.href, {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JSCTrainer/2.0)' }
      });
      if (resp.status === 405 || resp.status === 501) {
        resp = await fetch(current.href, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JSCTrainer/2.0)' }
        });
        try { await resp.body?.cancel?.(); } catch {}
      }
    } finally {
      clearTimeout(timer);
    }

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) break;
      current = new URL(loc, current);
      continue;
    }

    return evaluateEmbedResponseHeaders(
      resp.status,
      resp.headers.get('x-frame-options'),
      resp.headers.get('content-security-policy'),
      requestHost
    );
  }
  return { embeddable: true, reason: 'too_many_redirects', statusCode: 0 };
}

app.get('/api/share', async (req, res) => {
  if ((req.query.action || '').toLowerCase() !== 'checkembed') {
    return res.status(400).json({ success: false, error: 'Unsupported share action.' });
  }
  const targetUrl = req.query.url;
  if (!targetUrl) {
    return res.status(400).json({ success: false, error: 'url is required.' });
  }
  try {
    const result = await probeUrlEmbeddability(String(targetUrl), req.hostname);
    return res.json({
      success: true,
      embeddable: result.embeddable,
      reason: result.reason,
      statusCode: result.statusCode,
      suggestedOpenMode: result.embeddable ? 'embedded' : 'popup'
    });
  } catch (err) {
    const msg = err?.message || 'invalid_url';
    if (msg.startsWith('invalid_') || msg.startsWith('ssrf_') || msg.startsWith('dns_')) {
      return res.status(400).json({ success: false, error: `Invalid or disallowed URL (${msg}).` });
    }
    return res.json({
      success: true,
      embeddable: true,
      reason: 'probe_unavailable',
      suggestedOpenMode: 'embedded'
    });
  }
});

// ── Shared Routines (Public Read, Owner Write) ────────
const SHARED_FILE = path.join(DATA_DIR, 'v2', 'shared_routines.json');
function readSharedMap() {
  if (!fs.existsSync(SHARED_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(SHARED_FILE, 'utf8')); } catch { return {}; }
}

app.get('/api/share/:code', (req, res) => {
  const map = readSharedMap();
  const item = map[req.params.code];
  if (!item || item.isPublic === false) return res.status(404).json({ success: false, error: 'Shared routine not found.' });
  res.json({ success: true, share: item });
});

app.post('/api/share', requireAuth, (req, res) => {
  const routine = req.body?.routine;
  if (!routine) return res.status(400).json({ success: false, error: 'Routine snapshot required.' });
  const shareCode = req.body?.shareCode || uuidv4().replace(/-/g, '').slice(0, 10);
  const map = readSharedMap();
  if (map[shareCode] && map[shareCode].ownerUserId !== req.auth.sub) {
    return res.status(403).json({ success: false, error: 'Cannot overwrite another user share.' });
  }
  map[shareCode] = {
    id: uuidv4(),
    shareCode,
    ownerUserId: req.auth.sub,
    routineId: routine.id || '',
    snapshot: routine,
    isPublic: true,
    createdAt: new Date().toISOString()
  };
  fs.mkdirSync(path.dirname(SHARED_FILE), { recursive: true });
  fs.writeFileSync(SHARED_FILE, JSON.stringify(map, null, 2));
  res.json({ success: true, shareCode, share: map[shareCode] });
});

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
