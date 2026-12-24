import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIBRARY_CATEGORIES,
  LIBRARY_DISCIPLINES,
  LIBRARY_ROUTINES,
  getRoutineDiscipline,
  getStarterRoutinesForFocus
} from '../../client/src/data/routineLibrary.js';
import { getRoutineStats } from '../../client/src/utils/routineCalculations.js';
import {
  buildRoutineExportPackage,
  buildFullBackupPackage,
  parseImportPayload,
  resolveUniqueRoutineName,
  exportSessionsToCSV
} from '../../client/src/utils/routineTransfer.js';
import { generateQrSvgString } from '../../client/src/utils/qrCodeSvg.js';

test('library covers all 14 categories across fitness, music, and focus with valid routines', () => {
  assert.equal(LIBRARY_CATEGORIES.length, 14);
  assert.equal(LIBRARY_DISCIPLINES.length, 4);
  for (const cat of LIBRARY_CATEGORIES) {
    const matches = LIBRARY_ROUTINES.filter((r) => r.category === cat.id);
    assert.ok(matches.length >= 1, `Missing routine for category ${cat.id}`);
  }
  for (const r of LIBRARY_ROUTINES) {
    const stats = getRoutineStats(r);
    assert.ok(stats.totalSeconds > 0, `Routine ${r.id} must have positive duration`);
    assert.ok(stats.intervalCount > 0, `Routine ${r.id} must have intervals`);
    assert.ok(['fitness', 'music', 'focus'].includes(getRoutineDiscipline(r)));
  }

  // Tailored starter picks per focus profile
  const musicStarters = getStarterRoutinesForFocus('music');
  assert.equal(musicStarters.length, 3);
  assert.ok(musicStarters.every((r) => getRoutineDiscipline(r) === 'music'));

  const focusStarters = getStarterRoutinesForFocus('focus');
  assert.equal(focusStarters.length, 3);
  assert.ok(focusStarters.every((r) => getRoutineDiscipline(r) === 'focus'));

  const allStarters = getStarterRoutinesForFocus('all');
  assert.equal(allStarters.length, 3);
  assert.equal(new Set(allStarters.map((r) => getRoutineDiscipline(r))).size, 3);
});

test('export and import payload detects v1/v2 schemas, rejects invalid files, and avoids duplicate overwrites', () => {
  const sample = LIBRARY_ROUTINES[0];
  const pkg = buildRoutineExportPackage(sample);
  assert.equal(pkg.schemaVersion, 2);

  const parsedV2 = parseImportPayload(JSON.stringify(pkg), 'test.json');
  assert.equal(parsedV2.detectedVersion, 2);
  assert.equal(parsedV2.kind, 'routine');
  assert.equal(parsedV2.routines[0].name, sample.name);

  // Legacy v1 routine format
  const v1 = {
    name: 'Legacy Routine',
    intervals: [{ id: '1', duration: 30, unit: 'seconds', type: 'work', description: 'Run' }]
  };
  const parsedV1 = parseImportPayload(JSON.stringify(v1), 'legacy.json');
  assert.equal(parsedV1.detectedVersion, 1);
  assert.equal(parsedV1.routines[0].items.length, 1);

  // Full backup
  const backup = buildFullBackupPackage({ routines: [sample], sectionTemplates: [], sessions: [{ id: 's1' }], config: { language: 'es' } });
  const parsedBackup = parseImportPayload(JSON.stringify(backup), 'backup.json');
  assert.equal(parsedBackup.kind, 'full_backup');
  assert.equal(parsedBackup.sessions.length, 1);

  // Duplicate resolution
  const dup = resolveUniqueRoutineName('Morning Stretch', [{ name: 'Morning Stretch' }]);
  assert.equal(dup.isDuplicate, true);
  assert.equal(dup.name, 'Morning Stretch (imported)');

  assert.throws(() => parseImportPayload('{not-json', 'bad.json'));
});

test('exports sessions CSV and generates scannable QR SVG offline', () => {
  const csv = exportSessionsToCSV([
    { id: 's1', routineName: 'HIIT', status: 'completed', totalDurationSec: 300, completedAt: '2026-12-01T10:00:00Z', notes: 'Great' }
  ]);
  assert.ok(csv.includes('RoutineName'));
  assert.ok(csv.includes('HIIT'));

  const svg = generateQrSvgString('https://jsctrainer.app/shared/abc12345');
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('<path d="M'));
  assert.ok(svg.endsWith('</svg>'));
});

