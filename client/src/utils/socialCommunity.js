/**
 * Pure Social Community, Handle Validation, Routine Sanitization & Achievement Card Model Utilities
 */
import {
  normalizeItems,
  flattenRoutineItems,
  getRoutineStats,
  formatDuration
} from './routineCalculations.js';
import { getIntervalToolBadges } from './intervalTools.js';

const HANDLE_REGEX = /^[a-z0-9_]{3,24}$/;
const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'support',
  'jsctrainer',
  'official',
  'system',
  'profile',
  'me',
  'community',
  'library',
  'api',
  'root',
  'mod',
  'moderator'
]);

/**
 * Validates and normalizes a creator @handle.
 */
export function validateSocialHandle(raw = '') {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '');

  if (!cleaned) {
    return { valid: false, handle: '', error: 'required' };
  }
  if (!HANDLE_REGEX.test(cleaned)) {
    return { valid: false, handle: cleaned, error: 'format' };
  }
  if (RESERVED_HANDLES.has(cleaned)) {
    return { valid: false, handle: cleaned, error: 'reserved' };
  }
  return { valid: true, handle: cleaned, error: '' };
}

export function inferDisciplineFromRoutine(routine) {
  if (!routine) return 'fitness';
  const explicit = String(routine.discipline || '').toLowerCase();
  if (explicit === 'fitness' || explicit === 'music' || explicit === 'focus') return explicit;

  const act = String(routine.activity || routine.category || '').toLowerCase();
  if (act.includes('music') || act.includes('guitar') || act.includes('piano') || act.includes('drum')) {
    return 'music';
  }
  if (
    act.includes('focus') ||
    act.includes('breath') ||
    act.includes('mobil') ||
    act.includes('stretch') ||
    act.includes('yoga') ||
    act.includes('cooldown')
  ) {
    return 'focus';
  }

  const flat = flattenRoutineItems(routine);
  for (const iv of flat) {
    const tools = Array.isArray(iv.tools) ? iv.tools : [];
    if (tools.some((t) => t.enabled !== false && (t.type === 'tablature' || t.type === 'metronome'))) {
      return 'music';
    }
    if (tools.some((t) => t.enabled !== false && t.type === 'breathing_pacer')) {
      return 'focus';
    }
  }
  return 'fitness';
}

function stripPrivateTreeData(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => {
    if (item.itemType === 'section') {
      const { sourceTemplateId, sourceTemplateVersion, ...rest } = item;
      return {
        ...rest,
        items: stripPrivateTreeData(item.items || [])
      };
    }
    return {
      ...item,
      images: [],
      attachments: (Array.isArray(item.attachments) ? item.attachments : []).filter(
        (att) => Number(att?.sizeBytes || 0) <= 100000
      )
    };
  });
}

/**
 * Strips private fields (schedule, favorite, cover image, heavy inline images, linked template refs)
 * and extracts clean metadata for publishing to the Community catalog.
 */
export function sanitizeRoutineForCommunity(routine, overrides = {}) {
  if (!routine || !routine.name) {
    throw new Error('Routine with a valid name is required.');
  }

  const normalizedTree = normalizeItems(routine);
  const cleanItems = stripPrivateTreeData(normalizedTree);
  const stats = getRoutineStats(cleanItems);
  const flat = flattenRoutineItems(cleanItems);

  const toolTypesSet = new Set();
  for (const iv of flat) {
    for (const badge of getIntervalToolBadges(iv)) {
      if (badge.enabled) toolTypesSet.add(badge.type);
    }
  }

  const discipline = overrides.discipline || inferDisciplineFromRoutine({ ...routine, items: cleanItems });
  const title = String(overrides.title ?? routine.name).trim().slice(0, 80);
  const description = String(overrides.description ?? routine.description ?? '').trim().slice(0, 400);
  const difficulty = ['beginner', 'intermediate', 'advanced'].includes(routine.difficulty)
    ? routine.difficulty
    : 'intermediate';
  const tags = Array.isArray(routine.tags)
    ? routine.tags.map((tg) => String(tg).trim()).filter(Boolean).slice(0, 8)
    : [];

  const snapshot = {
    name: title,
    description,
    activity: routine.activity || discipline,
    difficulty,
    tags,
    manualAdvance: Boolean(routine.manualAdvance),
    items: cleanItems
  };

  return {
    sourceRoutineId: routine.id || '',
    title,
    description,
    discipline,
    category: routine.category || discipline,
    activity: routine.activity || discipline,
    difficulty,
    tags,
    toolsSummary: [...toolTypesSet],
    durationSec: Math.max(1, stats.totalSeconds),
    intervalCount: Math.max(1, stats.intervalCount),
    sectionCount: Math.max(0, stats.sectionCount),
    snapshot
  };
}

/**
 * Pure client-side filtering & sorting for Community routine cards.
 */
export function filterAndSortCommunityRoutines(
  list = [],
  { discipline = 'all', query = '', sort = 'popular' } = {}
) {
  const safeList = Array.isArray(list) ? list : [];
  const cleanDisc = String(discipline || 'all').toLowerCase();
  const q = String(query || '').trim().toLowerCase();

  const filtered = safeList.filter((r) => {
    if (!r) return false;
    if (cleanDisc !== 'all' && String(r.discipline || 'fitness').toLowerCase() !== cleanDisc) {
      return false;
    }
    if (q) {
      const inTitle = String(r.title || '').toLowerCase().includes(q);
      const inDesc = String(r.description || '').toLowerCase().includes(q);
      const inAuthor = String(r.authorHandle || '').toLowerCase().includes(q);
      const inTags = (Array.isArray(r.tags) ? r.tags : []).some((tg) =>
        String(tg).toLowerCase().includes(q)
      );
      if (!inTitle && !inDesc && !inAuthor && !inTags) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  if (sort === 'recent') {
    sorted.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
  } else {
    sorted.sort((a, b) => {
      const scoreA = (Number(a.likesCount) || 0) * 3 + (Number(a.clonesCount) || 0) * 2;
      const scoreB = (Number(b.likesCount) || 0) * 3 + (Number(b.clonesCount) || 0) * 2;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
    });
  }
  return sorted;
}

/**
 * Builds deterministic display data for the 1080x1350 shareable Achievement PNG card.
 */
export function buildAchievementCardModel({
  title = 'Session',
  subtitle = '',
  durationSec = 0,
  overtimeSec = 0,
  streakDays = 0,
  weekSessions = 0,
  weekGoal = 3,
  maxBpm = 0,
  totalReps = 0,
  lapsCount = 0,
  isStopwatch = false,
  badgeText = '',
  lang = 'en',
  date = new Date()
} = {}) {
  const isEs = lang === 'es';
  const durationLabel = formatDuration(Math.max(1, Math.round(durationSec || 0)));
  const overtimeLabel = overtimeSec > 0 ? `+${formatDuration(Math.round(overtimeSec))} ${isEs ? 'extra' : 'extra'}` : '';

  const stats = [
    {
      label: isEs ? 'DURACIÓN REAL' : 'REAL DURATION',
      value: durationLabel,
      sub: overtimeLabel
    }
  ];

  if (streakDays > 0) {
    stats.push({
      label: isEs ? 'RACHA ACTUAL' : 'CURRENT STREAK',
      value: `${streakDays} ${isEs ? (streakDays === 1 ? 'día' : 'días') : (streakDays === 1 ? 'day' : 'days')}`,
      sub: ''
    });
  }

  if (maxBpm > 0) {
    stats.push({
      label: isEs ? 'BPM MÁXIMO' : 'PEAK BPM',
      value: `${maxBpm} BPM`,
      sub: ''
    });
  } else if (totalReps > 0) {
    stats.push({
      label: isEs ? 'REPETICIONES' : 'TOTAL REPS',
      value: `${totalReps}`,
      sub: ''
    });
  } else if (isStopwatch && lapsCount > 0) {
    stats.push({
      label: isEs ? 'PARCIALES' : 'LAPS',
      value: `${lapsCount}`,
      sub: ''
    });
  }

  if (weekSessions > 0 && stats.length < 4) {
    stats.push({
      label: isEs ? 'META SEMANAL' : 'WEEKLY GOAL',
      value: `${weekSessions}/${Math.max(1, weekGoal)}`,
      sub: ''
    });
  }

  const locale = isEs ? 'es-ES' : 'en-US';
  const dateLabel =
    date instanceof Date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
      : '';

  return {
    brand: 'JSCTrainer',
    kicker: isStopwatch
      ? isEs
        ? 'SESIÓN LIBRE COMPLETADA'
        : 'FREE SESSION COMPLETED'
      : isEs
      ? 'RUTINA COMPLETADA'
      : 'WORKOUT COMPLETED',
    badgeText: badgeText || '',
    title: String(title || 'Session').slice(0, 64),
    subtitle: String(subtitle || '').slice(0, 60),
    dateLabel,
    stats: stats.slice(0, 4),
    footerText: isEs ? 'Entrena y practica con precisión · JSCTrainer' : 'Train & practice with precision · JSCTrainer'
  };
}
