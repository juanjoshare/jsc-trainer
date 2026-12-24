import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_INTERVAL_LINKS,
  MAX_INTERVAL_ATTACHMENTS,
  OPEN_MODES,
  sanitizeExternalUrl,
  resolveEmbedInfo,
  deriveLinkTitle,
  normalizeOpenMode,
  normalizeIntervalLinks,
  normalizeIntervalAttachments,
  cloneIntervalLinksFreshIds,
  cloneIntervalAttachmentsFreshIds,
  resolveAttachmentPreviewKind,
  decodeTextDataUrl,
  getAutoOpenMediaItem,
  openFloatingMediaWindow,
  closeFloatingMediaWindow,
  clearEmbeddabilityCache,
  getCachedEmbeddability,
  setCachedEmbeddability,
  isUrlKnownNonEmbeddable,
  shouldAutoOpenInPopup,
  checkUrlEmbeddability,
  prefetchEmbeddabilityForItems
} from '../../client/src/utils/intervalMedia.js';
import { normalizeItems, flattenRoutineItems } from '../../client/src/utils/routineCalculations.js';
import {
  areSectionStructuresEqual,
  applyTemplateToRoutineTree,
  unlinkSectionAtPath
} from '../../client/src/utils/templateLinking.js';
import { exportRoutineToCSV, parseRoutineFromCSV } from '../../client/src/utils/csvRoutineHelper.js';

test('sanitizeExternalUrl validates http(s), adds https to bare hosts, and blocks unsafe schemes', () => {
  assert.equal(sanitizeExternalUrl('youtube.com/watch?v=dQw4w9WgXcQ'), 'https://youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(sanitizeExternalUrl('https://example.org/guide'), 'https://example.org/guide');
  assert.equal(sanitizeExternalUrl('http://localhost:8080/video.mp4'), 'http://localhost:8080/video.mp4');
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>'), null);
  assert.equal(sanitizeExternalUrl('   '), null);
});

test('resolveEmbedInfo converts video URLs into embeddable URLs and detects media kinds', () => {
  const ytWatch = resolveEmbedInfo('https://www.youtube.com/watch?v=abcDEF12345&t=1m15s');
  assert.equal(ytWatch.valid, true);
  assert.equal(ytWatch.kind, 'video_embed');
  assert.equal(ytWatch.provider, 'youtube');
  assert.equal(ytWatch.embedUrl, 'https://www.youtube-nocookie.com/embed/abcDEF12345?rel=0&start=75');

  const ytShort = resolveEmbedInfo('https://youtu.be/abcDEF12345');
  assert.equal(ytShort.embedUrl, 'https://www.youtube-nocookie.com/embed/abcDEF12345?rel=0');

  const vimeo = resolveEmbedInfo('https://vimeo.com/76979871');
  assert.equal(vimeo.kind, 'video_embed');
  assert.equal(vimeo.embedUrl, 'https://player.vimeo.com/video/76979871');

  const mp4 = resolveEmbedInfo('https://cdn.example.com/squat.mp4');
  assert.equal(mp4.kind, 'video_direct');

  const web = resolveEmbedInfo('https://coach.example.com/routine-guide');
  assert.equal(web.kind, 'webpage');
  assert.equal(deriveLinkTitle('https://youtu.be/abcDEF12345'), 'YouTube Video');
});

test('normalizeIntervalLinks, normalizeIntervalAttachments, preview kinds, and UTF-8 text decode work cleanly', () => {
  const manyLinks = Array.from({ length: 8 }, (_, i) => ({
    url: `https://example.com/${i}`,
    title: `Link ${i}`,
    autoOpen: i === 1
  }));
  manyLinks.push({ url: 'javascript:evil()', title: 'Bad' });
  const normalizedLinks = normalizeIntervalLinks(manyLinks);
  assert.equal(normalizedLinks.length, MAX_INTERVAL_LINKS);
  assert.equal(normalizedLinks[1].autoOpen, true);

  const b64 = Buffer.from('Repetición controlada 3s', 'utf-8').toString('base64');
  const txtDataUrl = `data:text/plain;base64,${b64}`;
  const rawAtts = [
    { name: 'notas.txt', mimeType: 'text/plain', sizeBytes: 24, dataUrl: txtDataUrl, autoOpen: true },
    { name: 'rutina.pdf', mimeType: 'application/pdf', sizeBytes: 5000, dataUrl: 'data:application/pdf;base64,JVBERi0=', autoOpen: false },
    { name: 'audio.mp3', mimeType: 'audio/mpeg', sizeBytes: 1000, dataUrl: 'data:audio/mpeg;base64,AA==', autoOpen: false },
    { name: 'ignored-over-cap.txt', mimeType: 'text/plain', sizeBytes: 10, dataUrl: txtDataUrl }
  ];
  const atts = normalizeIntervalAttachments(rawAtts);
  assert.equal(atts.length, MAX_INTERVAL_ATTACHMENTS);
  assert.equal(resolveAttachmentPreviewKind(atts[0]), 'text');
  assert.equal(resolveAttachmentPreviewKind(atts[1]), 'pdf');
  assert.equal(resolveAttachmentPreviewKind(atts[2]), 'audio');
  assert.equal(decodeTextDataUrl(atts[0].dataUrl), 'Repetición controlada 3s');

  const autoFromLink = getAutoOpenMediaItem({ links: normalizedLinks, attachments: atts });
  assert.equal(autoFromLink.kind, 'link');
  assert.equal(autoFromLink.item.title, 'Link 1');

  const autoFromAtt = getAutoOpenMediaItem({ links: [{ url: 'https://example.com', autoOpen: false }], attachments: atts });
  assert.equal(autoFromAtt.kind, 'attachment');
  assert.equal(autoFromAtt.item.name, 'notas.txt');
});

test('links and attachments persist through normalizeItems, flattenRoutineItems, CSV roundtrip, and template linking', () => {
  const sampleLinks = normalizeIntervalLinks([{ url: 'https://youtu.be/abcDEF12345', title: 'Demo Squat', autoOpen: true }]);
  const sampleAtts = normalizeIntervalAttachments([
    { name: 'cue.txt', mimeType: 'text/plain', sizeBytes: 12, dataUrl: 'data:text/plain;base64,SGVsbG8=', autoOpen: false }
  ]);

  const routine = {
    name: 'Video Guided Block',
    items: [
      {
        id: 'sec-1',
        itemType: 'section',
        name: 'Strength',
        repetitions: 2,
        restBetweenRepsSec: 15,
        items: [
          {
            id: 'iv-1',
            itemType: 'interval',
            duration: 40,
            unit: 'seconds',
            type: 'work',
            description: 'Goblet Squat',
            links: sampleLinks,
            attachments: sampleAtts
          }
        ]
      }
    ]
  };

  const norm = normalizeItems(routine);
  assert.equal(norm[0].items[0].links[0].autoOpen, true);
  assert.equal(norm[0].items[0].attachments[0].name, 'cue.txt');

  const queue = flattenRoutineItems(routine);
  assert.equal(queue.length, 3);
  assert.equal(queue[0].links[0].title, 'Demo Squat');
  assert.deepEqual(queue[1].links, []); // auto-rest
  assert.deepEqual(queue[1].attachments, []);
  assert.equal(queue[2].links[0].title, 'Demo Squat');

  const csv = exportRoutineToCSV(routine);
  const parsed = parseRoutineFromCSV(csv);
  assert.equal(parsed.items[0].items[0].links[0].autoOpen, true);
  assert.equal(parsed.items[0].items[0].attachments[0].name, 'cue.txt');

  // Template linking comparison & propagation
  const template = {
    id: 'tpl-vid',
    name: 'Strength',
    repetitions: 2,
    restBetweenRepsSec: 15,
    restAfterSectionSec: 0,
    version: 1,
    items: [
      {
        id: 't-iv',
        itemType: 'interval',
        duration: 40,
        unit: 'seconds',
        type: 'work',
        description: 'Goblet Squat',
        links: sampleLinks,
        attachments: sampleAtts
      }
    ]
  };
  const linkedSection = {
    id: 'sec-local',
    itemType: 'section',
    name: 'Strength',
    repetitions: 2,
    restBetweenRepsSec: 15,
    restAfterSectionSec: 0,
    sourceTemplateId: 'tpl-vid',
    sourceTemplateVersion: 1,
    items: [
      {
        id: 'local-iv',
        itemType: 'interval',
        duration: 40,
        unit: 'seconds',
        type: 'work',
        description: 'Goblet Squat',
        links: cloneIntervalLinksFreshIds(sampleLinks),
        attachments: cloneIntervalAttachmentsFreshIds(sampleAtts)
      }
    ]
  };

  assert.equal(areSectionStructuresEqual(linkedSection, template), true);

  // Toggling autoOpen breaks structural equality
  const modifiedSection = {
    ...linkedSection,
    items: [{ ...linkedSection.items[0], links: [{ ...linkedSection.items[0].links[0], autoOpen: false }] }]
  };
  assert.equal(areSectionStructuresEqual(modifiedSection, template), false);

  const updatedTemplate = {
    ...template,
    version: 2,
    items: [{ ...template.items[0], links: [{ ...template.items[0].links[0], title: 'Updated Video' }] }]
  };
  const unlinkedCopy = unlinkSectionAtPath([linkedSection], [0])[0];
  const { items: nextTree, changedCount } = applyTemplateToRoutineTree([linkedSection, unlinkedCopy], updatedTemplate);
  assert.equal(changedCount, 1);
  assert.equal(nextTree[0].items[0].links[0].title, 'Updated Video');
  assert.equal(nextTree[1].items[0].links[0].title, 'Demo Squat');
});

test('openMode supports embedded/popup normalization, template diffing, CSV roundtrip, and safe floating window fallback', () => {
  assert.equal(normalizeOpenMode(undefined), OPEN_MODES.EMBEDDED);
  assert.equal(normalizeOpenMode('bogus'), OPEN_MODES.EMBEDDED);
  assert.equal(normalizeOpenMode('popup'), OPEN_MODES.POPUP);

  const links = normalizeIntervalLinks([
    { url: 'https://www.songsterr.com/a/wsa/metallica-blackened-tab-s516', title: 'Blackened Tab', autoOpen: true, openMode: 'popup' },
    { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Demo' }
  ]);
  assert.equal(links[0].openMode, OPEN_MODES.POPUP);
  assert.equal(links[1].openMode, OPEN_MODES.EMBEDDED);

  const tpl = {
    id: 'tpl-popup',
    name: 'Guitar Practice',
    repetitions: 1,
    restBetweenRepsSec: 0,
    restAfterSectionSec: 0,
    version: 1,
    items: [{ id: 't1', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Riff', links }]
  };
  const linked = {
    id: 'sec-popup',
    itemType: 'section',
    name: 'Guitar Practice',
    repetitions: 1,
    restBetweenRepsSec: 0,
    restAfterSectionSec: 0,
    sourceTemplateId: 'tpl-popup',
    sourceTemplateVersion: 1,
    items: [{ id: 'l1', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Riff', links: cloneIntervalLinksFreshIds(links) }]
  };
  assert.equal(areSectionStructuresEqual(linked, tpl), true);

  // Switching openMode from popup to embedded breaks equality for template propagation/unlink detection
  const toggled = {
    ...linked,
    items: [{ ...linked.items[0], links: [{ ...linked.items[0].links[0], openMode: OPEN_MODES.EMBEDDED }, linked.items[0].links[1]] }]
  };
  assert.equal(areSectionStructuresEqual(toggled, tpl), false);

  // CSV roundtrip preserves openMode
  const csv = exportRoutineToCSV({ name: 'Songs', items: [linked] });
  const parsed = parseRoutineFromCSV(csv);
  assert.equal(parsed.items[0].items[0].links[0].openMode, OPEN_MODES.POPUP);
  assert.equal(parsed.items[0].items[0].links[1].openMode, OPEN_MODES.EMBEDDED);

  // openFloatingMediaWindow validates unsafe schemes and handles non-browser envs gracefully
  assert.equal(openFloatingMediaWindow('javascript:alert(1)').opened, false);
  assert.equal(openFloatingMediaWindow('').opened, false);
  assert.equal(openFloatingMediaWindow('https://www.songsterr.com/a/wsa/metallica-blackened-tab-s516').opened, false);
});

test('embeddability cache, preflight detector, and automatic popup decision work cleanly', async () => {
  clearEmbeddabilityCache();

  const targetUrl = 'https://www.songsterr.com/a/wsa/metallica-blackened-tab-s516';
  assert.equal(isUrlKnownNonEmbeddable(targetUrl), false);
  assert.equal(shouldAutoOpenInPopup({ url: targetUrl, openMode: OPEN_MODES.EMBEDDED }), false);

  // Mock fetch rejecting with 404 on /api/share and returning embeddable: false on /api/share.ashx fallback
  let fetchCalls = 0;
  const mockFetch = async (endpoint) => {
    fetchCalls++;
    if (endpoint.startsWith('/api/share?')) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, embeddable: false, reason: 'x_frame_options', statusCode: 403 })
    };
  };

  // Deduplicates concurrent checks and caches non-embeddable result
  const [res1, res2] = await Promise.all([
    checkUrlEmbeddability(targetUrl, { fetchImpl: mockFetch, now: 1000 }),
    checkUrlEmbeddability(targetUrl, { fetchImpl: mockFetch, now: 1000 })
  ]);
  assert.equal(res1.checked, true);
  assert.equal(res1.embeddable, false);
  assert.equal(res2.embeddable, false);
  assert.equal(fetchCalls, 2); // 1 call to /api/share + 1 fallback to /api/share.ashx (shared inflight)

  // Now synchronously known non-embeddable within TTL -> automatic popup mode enabled
  assert.equal(isUrlKnownNonEmbeddable(targetUrl, 2000), true);
  assert.equal(shouldAutoOpenInPopup({ url: targetUrl, openMode: OPEN_MODES.EMBEDDED }, 2000), true);

  // Expired cache (> 24h) resets cleanly
  assert.equal(getCachedEmbeddability(targetUrl, 1000 + 25 * 60 * 60 * 1000), null);

  // Native video embeds never hit network check
  let nativeCalls = 0;
  const nativeRes = await checkUrlEmbeddability('https://youtu.be/dQw4w9WgXcQ', {
    fetchImpl: async () => { nativeCalls++; return { ok: true }; }
  });
  assert.equal(nativeRes.checked, true);
  assert.equal(nativeRes.embeddable, true);
  assert.equal(nativeCalls, 0);

  // probe_unavailable must not be falsely cached as permanent
  setCachedEmbeddability('https://transient.example.org/page', { embeddable: false, reason: 'probe_unavailable' }, 1000);
  assert.equal(getCachedEmbeddability('https://transient.example.org/page', 1500), null);

  // Prefetch skips YouTube/popup links and only checks unique webpage URLs
  clearEmbeddabilityCache();
  let prefetchedCount = 0;
  await prefetchEmbeddabilityForItems(
    [
      {
        itemType: 'interval',
        links: [
          { url: 'https://youtu.be/dQw4w9WgXcQ', openMode: OPEN_MODES.EMBEDDED },
          { url: 'https://already-popup.example.org/', openMode: OPEN_MODES.POPUP },
          { url: 'https://blocked.example.org/tab', openMode: OPEN_MODES.EMBEDDED }
        ]
      }
    ],
    {
      fetchImpl: async () => {
        prefetchedCount++;
        return { ok: true, status: 200, json: async () => ({ success: true, embeddable: false, reason: 'csp_frame_ancestors' }) };
      },
      now: 5000
    }
  );
  assert.equal(prefetchedCount, 1);
  assert.equal(isUrlKnownNonEmbeddable('https://blocked.example.org/tab', 6000), true);
  clearEmbeddabilityCache();
});

test('openFloatingMediaWindow retains opener for script close/reuse and closes stale prior window', () => {
  const prevWin = {
    closed: false,
    opener: {},
    closeCalls: 0,
    close() {
      this.closeCalls += 1;
      this.closed = true;
    }
  };
  const newWin = {
    closed: false,
    opener: { same: true },
    focusCalls: 0,
    closeCalls: 0,
    focus() {
      this.focusCalls += 1;
    },
    close() {
      this.closeCalls += 1;
      this.closed = true;
    }
  };

  const origWindow = globalThis.window;
  let openArgs = null;
  globalThis.window = {
    open(...args) {
      openArgs = args;
      return newWin;
    }
  };

  try {
    const res = openFloatingMediaWindow('https://www.songsterr.com/a/wsa/test-s1', prevWin);
    assert.equal(res.opened, true);
    assert.equal(res.win, newWin);
    assert.deepEqual(openArgs, ['https://www.songsterr.com/a/wsa/test-s1', 'jsc_media_window']);
    // Must keep opener intact so Chrome allows closing/reusing on interval change
    assert.deepEqual(newWin.opener, { same: true });
    // Previous distinct window must be closed automatically
    assert.equal(prevWin.closeCalls, 1);
    assert.equal(prevWin.closed, true);

    // Explicit close helper closes the active window cleanly
    assert.equal(closeFloatingMediaWindow(res.win), true);
    assert.equal(newWin.closeCalls, 1);
    assert.equal(newWin.closed, true);
    assert.equal(closeFloatingMediaWindow(res.win), false);
  } finally {
    globalThis.window = origWindow;
  }
});

