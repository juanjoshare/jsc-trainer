import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDocumentPipSupported,
  isVideoPipSupported,
  isAnyMiniTimerPipSupported,
  routineHasExternalOrNonEmbeddableLinks,
  copyStylesToPipWindow,
  openDocumentPipWindow,
  closeDocumentPipWindow,
  drawMiniTimerCanvas
} from '../../client/src/utils/documentPip.js';
import {
  clearEmbeddabilityCache,
  setCachedEmbeddability
} from '../../client/src/utils/intervalMedia.js';

function createMockElement(tag) {
  return {
    tagName: tag.toUpperCase(),
    attributes: new Map(),
    children: [],
    style: {},
    className: '',
    id: '',
    textContent: '',
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
    },
    getAttribute(k) {
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    }
  };
}

function createMockDocument({ theme = 'obsidian', styleSheets = [] } = {}) {
  const documentElement = createMockElement('html');
  if (theme) documentElement.setAttribute('data-theme', theme);
  const head = createMockElement('head');
  const body = createMockElement('body');
  return {
    title: '',
    documentElement,
    head,
    body,
    styleSheets,
    createElement(tag) {
      return createMockElement(tag);
    }
  };
}

function createMockPipWindow() {
  const listeners = new Map();
  const doc = createMockDocument({ theme: null });
  const pipWin = {
    document: doc,
    closed: false,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type) {
      for (const fn of listeners.get(type) || []) fn();
    },
    close() {
      this.closed = true;
      this.emit('pagehide');
    }
  };
  return pipWin;
}

test('isDocumentPipSupported detects documentPictureInPicture.requestWindow accurately', () => {
  assert.equal(isDocumentPipSupported(null), false);
  assert.equal(isDocumentPipSupported({}), false);
  assert.equal(isDocumentPipSupported({ documentPictureInPicture: {} }), false);
  assert.equal(
    isDocumentPipSupported({ documentPictureInPicture: { requestWindow: async () => ({}) } }),
    true
  );
});

test('routineHasExternalOrNonEmbeddableLinks detects popup links and cached blocked webpages', () => {
  clearEmbeddabilityCache();

  const embeddableOnly = [
    {
      id: 'iv-1',
      links: [{ id: 'l1', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', openMode: 'embedded' }]
    },
    {
      id: 'iv-2',
      links: [{ id: 'l2', url: 'https://example.com/embeddable', openMode: 'embedded' }]
    }
  ];
  assert.equal(routineHasExternalOrNonEmbeddableLinks(embeddableOnly), false);

  const withPopupLink = [
    {
      id: 'iv-1',
      links: [{ id: 'l1', url: 'https://www.songsterr.com/a/wsa/test-tab-s1', openMode: 'popup' }]
    }
  ];
  assert.equal(routineHasExternalOrNonEmbeddableLinks(withPopupLink), true);

  setCachedEmbeddability('https://www.songsterr.com/a/wsa/cached-tab', {
    embeddable: false,
    reason: 'x_frame_options'
  });
  const withCachedBlocked = [
    {
      id: 'iv-1',
      links: [{ id: 'l1', url: 'https://www.songsterr.com/a/wsa/cached-tab', openMode: 'embedded' }]
    }
  ];
  assert.equal(routineHasExternalOrNonEmbeddableLinks(withCachedBlocked), true);

  clearEmbeddabilityCache();
});

test('copyStylesToPipWindow clones theme attribute, inline rules, and cross-origin stylesheet links', () => {
  const sourceDoc = createMockDocument({
    theme: 'cyber',
    styleSheets: [
      {
        cssRules: [{ cssText: ':root { --primary: #00f2fe; }' }, { cssText: '.pip-shell { padding: 12px; }' }]
      },
      {
        get cssRules() {
          throw new Error('SecurityError: cross-origin');
        },
        href: 'https://fonts.googleapis.com/css2?family=Outfit'
      }
    ]
  });
  const targetDoc = createMockDocument({ theme: null });

  copyStylesToPipWindow(sourceDoc, targetDoc);

  assert.equal(targetDoc.documentElement.getAttribute('data-theme'), 'cyber');
  assert.equal(targetDoc.head.children.length, 2);
  assert.equal(targetDoc.head.children[0].tagName, 'STYLE');
  assert.ok(targetDoc.head.children[0].textContent.includes('--primary: #00f2fe'));
  assert.equal(targetDoc.head.children[1].tagName, 'LINK');
  assert.equal(targetDoc.head.children[1].rel, 'stylesheet');
  assert.equal(targetDoc.head.children[1].href, 'https://fonts.googleapis.com/css2?family=Outfit');
});

test('openDocumentPipWindow opens window, mounts container, inherits theme, and fires onClose once', async () => {
  const pipWin = createMockPipWindow();
  let requestedOpts = null;
  const mockWin = {
    documentPictureInPicture: {
      async requestWindow(opts) {
        requestedOpts = opts;
        return pipWin;
      }
    }
  };
  const sourceDoc = createMockDocument({
    theme: 'emerald',
    styleSheets: [{ cssRules: [{ cssText: 'body { margin: 0; }' }] }]
  });

  let closeCalls = 0;
  const res = await openDocumentPipWindow({
    width: 340,
    height: 220,
    title: 'JSCTrainer Mini-Timer',
    win: mockWin,
    doc: sourceDoc,
    onClose: () => {
      closeCalls += 1;
    }
  });

  assert.equal(res.opened, true);
  assert.deepEqual(requestedOpts, { width: 340, height: 220 });
  assert.equal(res.win, pipWin);
  assert.equal(res.container.id, 'jsc-pip-root');
  assert.equal(pipWin.document.title, 'JSCTrainer Mini-Timer');
  assert.equal(pipWin.document.documentElement.getAttribute('data-theme'), 'emerald');
  assert.equal(pipWin.document.body.children.includes(res.container), true);

  // Closing via helper triggers pagehide -> onClose exactly once
  closeDocumentPipWindow(res.win);
  pipWin.emit('pagehide');
  assert.equal(pipWin.closed, true);
  assert.equal(closeCalls, 1);
});

test('openDocumentPipWindow handles unsupported browsers and denied activation gracefully', async () => {
  const unsupported = await openDocumentPipWindow({ win: {} });
  assert.equal(unsupported.opened, false);
  assert.equal(unsupported.reason, 'unsupported');

  const denied = await openDocumentPipWindow({
    win: {
      documentPictureInPicture: {
        async requestWindow() {
          throw new Error('NotAllowedError: requires user gesture');
        }
      }
    }
  });
  assert.equal(denied.opened, false);
  assert.equal(denied.reason, 'denied');
});

test('isVideoPipSupported and drawMiniTimerCanvas support HTTP fallback PiP cleanly', () => {
  assert.equal(isVideoPipSupported({ pictureInPictureEnabled: false }, { hasVideoProto: true, hasCanvasProto: true }), false);
  assert.equal(isVideoPipSupported({ pictureInPictureEnabled: true }, { hasVideoProto: true, hasCanvasProto: true }), true);
  assert.equal(isAnyMiniTimerPipSupported({}, { pictureInPictureEnabled: true }), false); // no HTMLVideoElement in Node

  const drawnTexts = [];
  const fakeCtx = {
    fillStyle: '',
    font: '',
    textBaseline: '',
    fillRect() {},
    beginPath() {},
    moveTo() {},
    arcTo() {},
    arc() {},
    closePath() {},
    fill() {},
    measureText(str) { return { width: String(str).length * 10 }; },
    fillText(text) { drawnTexts.push(String(text)); }
  };

  drawMiniTimerCanvas(fakeCtx, 680, 360, {
    theme: 'obsidian',
    accentColor: '#6c63ff',
    typeLabel: 'Work',
    stepText: '2/6',
    timerText: '00:45',
    description: 'Blackened Riff',
    nextText: 'Next: Rest',
    intervalPct: 50,
    isPaused: false,
    metronomeBpm: 120,
    beatsPerBar: 4,
    activeBeat: 1,
    metronomeMuted: false
  });

  assert.ok(drawnTexts.includes('00:45'));
  assert.ok(drawnTexts.some((t) => t.includes('120 BPM')));
  assert.ok(drawnTexts.some((t) => t.includes('Blackened Riff')));
});
