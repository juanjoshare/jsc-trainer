import { normalizeItems, validateRoutineStructure } from './routineCalculations.js';
import { parseRoutineFromCSV } from './csvRoutineHelper.js';

export const SCHEMA_VERSION = 2;

export function buildRoutineExportPackage(routine) {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportType: 'routine',
    exportedAt: new Date().toISOString(),
    routine: {
      name: routine.name,
      description: routine.description || '',
      activity: routine.activity || null,
      difficulty: routine.difficulty || 'intermediate',
      tags: Array.isArray(routine.tags) ? routine.tags : [],
      coverImage: routine.coverImage || null,
      items: normalizeItems(routine),
      schedule: routine.schedule || null
    }
  };
}

export function buildAllRoutinesExportPackage(routines) {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportType: 'routines_bundle',
    exportedAt: new Date().toISOString(),
    routines: (routines || []).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      activity: r.activity || null,
      difficulty: r.difficulty || 'intermediate',
      tags: Array.isArray(r.tags) ? r.tags : [],
      isFavorite: Boolean(r.isFavorite),
      items: normalizeItems(r),
      schedule: r.schedule || null
    }))
  };
}

export function buildTemplatesExportPackage(templates) {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportType: 'section_templates',
    exportedAt: new Date().toISOString(),
    sectionTemplates: (templates || []).map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description || '',
      category: t.category || 'general',
      repetitions: t.repetitions || 1,
      restBetweenRepsSec: t.restBetweenRepsSec || 0,
      restAfterSectionSec: t.restAfterSectionSec || 0,
      items: normalizeItems(t.items || t.intervals || [])
    }))
  };
}

export function buildSessionsExportPackage(sessions) {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportType: 'sessions',
    exportedAt: new Date().toISOString(),
    sessions: Array.isArray(sessions) ? sessions : []
  };
}

export function buildFullBackupPackage({ routines = [], sectionTemplates = [], sessions = [], config = {} }) {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportType: 'full_backup',
    exportedAt: new Date().toISOString(),
    routines: routines.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      activity: r.activity || null,
      difficulty: r.difficulty || 'intermediate',
      tags: Array.isArray(r.tags) ? r.tags : [],
      isFavorite: Boolean(r.isFavorite),
      items: normalizeItems(r),
      schedule: r.schedule || null
    })),
    sectionTemplates,
    sessions,
    config
  };
}

export function exportSessionsToCSV(sessions = []) {
  const headers = ['Id', 'RoutineName', 'Activity', 'Status', 'TotalDurationSec', 'PlannedDurationSec', 'CompletedIntervals', 'SkippedIntervals', 'CompletedAt', 'Notes'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [headers.join(',')];
  for (const s of sessions) {
    rows.push([
      esc(s.id),
      esc(s.routineName),
      esc(s.activity || ''),
      esc(s.status || 'completed'),
      esc(s.totalDurationSec || 0),
      esc(s.plannedDurationSec || s.totalDurationSec || 0),
      esc(s.completedIntervals ?? s.intervalCount ?? 0),
      esc(s.skippedIntervals || 0),
      esc(s.completedAt || ''),
      esc(s.notes || '')
    ].join(','));
  }
  return rows.join('\n');
}

export function resolveUniqueRoutineName(baseName, existingRoutines = []) {
  const clean = (baseName || 'Imported Routine').trim();
  const taken = new Set(existingRoutines.map((r) => r.name.toLowerCase()));
  if (!taken.has(clean.toLowerCase())) return { name: clean, isDuplicate: false };

  let candidate = `${clean} (imported)`;
  let counter = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${clean} (imported ${counter++})`;
  }
  return { name: candidate, isDuplicate: true };
}

/**
 * Parses and validates an imported JSON or CSV file, detecting schema version (v1 vs v2) and payload type.
 */
export function parseImportPayload(rawText, fileName = '') {
  if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('File is empty.');
  }

  if (fileName.toLowerCase().endsWith('.csv')) {
    const routine = parseRoutineFromCSV(rawText);
    const errors = validateRoutineStructure(routine);
    if (errors.length > 0) throw new Error(errors[0]);
    return {
      detectedVersion: 1,
      kind: 'routine',
      routines: [routine],
      sectionTemplates: [],
      sessions: [],
      config: null
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Unsupported JSON root format.');
  }

  const detectedVersion = Number(parsed.schemaVersion) || 1;

  // Case 1: Full backup or routines bundle
  if (parsed.exportType === 'full_backup' || (Array.isArray(parsed.routines) && (parsed.sectionTemplates || parsed.sessions || parsed.config))) {
    const validRoutines = (parsed.routines || []).map((r) => ({
      ...r,
      items: normalizeItems(r.items || r.intervals || [])
    }));
    return {
      detectedVersion,
      kind: 'full_backup',
      routines: validRoutines,
      sectionTemplates: Array.isArray(parsed.sectionTemplates) ? parsed.sectionTemplates : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      config: parsed.config && typeof parsed.config === 'object' ? parsed.config : null
    };
  }

  if (parsed.exportType === 'routines_bundle' || Array.isArray(parsed.routines)) {
    const routines = (parsed.routines || []).map((r) => ({
      ...r,
      items: normalizeItems(r.items || r.intervals || [])
    }));
    if (routines.length === 0) throw new Error('No routines found in file.');
    return {
      detectedVersion,
      kind: 'routines_bundle',
      routines,
      sectionTemplates: [],
      sessions: [],
      config: null
    };
  }

  if (parsed.exportType === 'section_templates' || Array.isArray(parsed.sectionTemplates)) {
    return {
      detectedVersion,
      kind: 'section_templates',
      routines: [],
      sectionTemplates: parsed.sectionTemplates || [],
      sessions: [],
      config: null
    };
  }

  // Case 2: Versioned single routine wrapper { schemaVersion: 2, exportType: 'routine', routine: {...} }
  const singleRaw = parsed.routine && typeof parsed.routine === 'object' ? parsed.routine : parsed;
  if (Array.isArray(parsed)) {
    throw new Error('Expected a routine object or backup bundle.');
  }

  const candidate = {
    ...singleRaw,
    name: singleRaw.name?.trim() || '',
    items: normalizeItems(singleRaw.items || singleRaw.intervals || [])
  };

  const errs = validateRoutineStructure(candidate);
  if (errs.length > 0) {
    throw new Error(errs[0]);
  }

  return {
    detectedVersion,
    kind: 'routine',
    routines: [candidate],
    sectionTemplates: [],
    sessions: [],
    config: null
  };
}

export function downloadTextFile(content, filename, mimeType = 'application/json') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

