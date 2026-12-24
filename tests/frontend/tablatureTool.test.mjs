import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOOL_TYPES,
  ALL_TOOL_TYPE_LIST,
  TABLATURE_PRESETS,
  createDefaultTool,
  normalizeToolConfig,
  normalizeIntervalTools,
  canonicalizeIntervalTools,
  cloneIntervalToolsFreshIds,
  getToolByType,
  getIntervalToolBadges
} from '../../client/src/utils/intervalTools.js';
import {
  isSupportedTabFileName,
  decodeDataUrlToUint8Array,
  hasPlayableTabSource
} from '../../client/src/utils/tablatureHelper.js';
import { areSectionStructuresEqual } from '../../client/src/utils/templateLinking.js';

test('TABLATURE tool type is registered, normalized, clamped, and generates badges cleanly', () => {
  assert.ok(ALL_TOOL_TYPE_LIST.includes(TOOL_TYPES.TABLATURE));
  assert.ok(TABLATURE_PRESETS.length >= 3);

  const def = createDefaultTool(TOOL_TYPES.TABLATURE);
  assert.equal(def.type, 'tablature');
  assert.equal(def.enabled, true);
  assert.equal(def.config.sourceType, 'alphatex');
  assert.equal(def.config.playbackSpeed, 1);
  assert.equal(def.config.loop, true);
  assert.equal(def.config.audioEnabled, true);
  assert.equal(def.config.syncWithPlayback, true);

  // Clamping speed, zoom, trackIndex
  const clamped = normalizeToolConfig(TOOL_TYPES.TABLATURE, {
    sourceType: 'file',
    fileName: 'riff.gp5',
    fileDataUrl: 'data:application/octet-stream;base64,QUJD',
    trackIndex: -3,
    playbackSpeed: 9,
    zoom: 0.1,
    loop: false,
    audioEnabled: false,
    syncWithPlayback: false
  });
  assert.equal(clamped.sourceType, 'file');
  assert.equal(clamped.fileName, 'riff.gp5');
  assert.equal(clamped.trackIndex, 0);
  assert.equal(clamped.playbackSpeed, 2);
  assert.equal(clamped.zoom, 0.6);
  assert.equal(clamped.loop, false);
  assert.equal(clamped.audioEnabled, false);
  assert.equal(clamped.syncWithPlayback, false);

  // Rejects non-data URLs for fileDataUrl
  const stripped = normalizeToolConfig(TOOL_TYPES.TABLATURE, {
    sourceType: 'file',
    fileName: 'evil.gp5',
    fileDataUrl: 'javascript:alert(1)'
  });
  assert.equal(stripped.fileDataUrl, '');

  const iv = {
    id: 'iv-tab-1',
    itemType: 'interval',
    duration: 60,
    unit: 'seconds',
    type: 'work',
    tools: normalizeIntervalTools([
      {
        type: TOOL_TYPES.TABLATURE,
        enabled: true,
        config: {
          sourceType: 'file',
          fileName: 'master.gp5',
          fileDataUrl: 'data:application/octet-stream;base64,QUJD',
          playbackSpeed: 0.75
        }
      }
    ])
  };

  const found = getToolByType(iv, TOOL_TYPES.TABLATURE);
  assert.equal(found.config.fileName, 'master.gp5');
  assert.equal(found.config.playbackSpeed, 0.75);

  const badges = getIntervalToolBadges(iv);
  assert.equal(badges.length, 1);
  assert.equal(badges[0].type, TOOL_TYPES.TABLATURE);
  assert.ok(badges[0].text.includes('master.gp5'));
  assert.ok(badges[0].text.includes('75%'));

  // Cloning and template diffing
  const cloned = cloneIntervalToolsFreshIds(iv.tools);
  assert.notEqual(cloned[0].id, iv.tools[0].id);
  assert.deepEqual(canonicalizeIntervalTools(cloned), canonicalizeIntervalTools(iv.tools));

  const secA = { name: 'Guitar', items: [iv] };
  const secB = { name: 'Guitar', items: [{ ...iv, tools: cloned }] };
  const secC = {
    name: 'Guitar',
    items: [{ ...iv, tools: [{ ...cloned[0], config: { ...cloned[0].config, playbackSpeed: 0.9 } }] }]
  };
  assert.equal(areSectionStructuresEqual(secA, secB), true);
  assert.equal(areSectionStructuresEqual(secA, secC), false);
});

test('tablatureHelper validates file extensions, decodes base64 data URLs, and detects playable sources', () => {
  assert.equal(isSupportedTabFileName('song.gp'), true);
  assert.equal(isSupportedTabFileName('song.gp3'), true);
  assert.equal(isSupportedTabFileName('song.gp4'), true);
  assert.equal(isSupportedTabFileName('song.gp5'), true);
  assert.equal(isSupportedTabFileName('song.gpx'), true);
  assert.equal(isSupportedTabFileName('song.musicxml'), true);
  assert.equal(isSupportedTabFileName('song.xml'), true);
  assert.equal(isSupportedTabFileName('song.mxl'), true);
  assert.equal(isSupportedTabFileName('riff.tex'), true);
  assert.equal(isSupportedTabFileName('malware.exe'), false);
  assert.equal(isSupportedTabFileName('notes.pdf'), false);

  const bytes = decodeDataUrlToUint8Array('data:application/octet-stream;base64,QUJD');
  assert.ok(bytes instanceof Uint8Array);
  assert.deepEqual([...bytes], [65, 66, 67]);
  assert.equal(decodeDataUrlToUint8Array('not-a-data-url'), null);

  assert.equal(hasPlayableTabSource({ sourceType: 'file', fileDataUrl: 'data:application/octet-stream;base64,QUJD' }), true);
  assert.equal(hasPlayableTabSource({ sourceType: 'file', fileDataUrl: '' }), false);
  assert.equal(hasPlayableTabSource({ sourceType: 'alphatex', alphaTex: '3.6 5.6' }), true);
  assert.equal(hasPlayableTabSource({ sourceType: 'alphatex', alphaTex: '   ' }), false);
});
