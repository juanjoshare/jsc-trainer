import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPANION_MSG_HELLO,
  COMPANION_MSG_PING,
  COMPANION_MSG_READY,
  COMPANION_MSG_OPEN_URL,
  detectSidePanelCompanion,
  shouldUseSidePanelCompanion,
  createSidePanelCompanionBridge
} from '../../client/src/utils/companionBridge.js';

test('detectSidePanelCompanion detects ?companion=sidepanel inside a framed context', () => {
  const selfWin = {};
  const parentWin = {};

  assert.equal(
    detectSidePanelCompanion({
      win: { location: { search: '?companion=sidepanel' }, parent: parentWin, self: selfWin }
    }),
    true
  );

  // Top-level window (parent === self) is not embedded in side panel
  assert.equal(
    detectSidePanelCompanion({
      win: { location: { search: '?companion=sidepanel' }, parent: selfWin, self: selfWin }
    }),
    false
  );

  assert.equal(
    detectSidePanelCompanion({
      win: { location: { search: '' }, parent: parentWin, self: selfWin }
    }),
    false
  );
});

test('shouldUseSidePanelCompanion routes webpages, PDFs, and popup links to main browser tab when active', () => {
  const songsterr = { kind: 'link', item: { url: 'https://www.songsterr.com/a/wsa/tab-s1', openMode: 'embedded' } };
  const popupLink = { kind: 'link', item: { url: 'https://www.ultimate-guitar.com/tabs', openMode: 'popup' } };
  const pdfLink = { kind: 'link', item: { url: 'https://example.com/chart.pdf', openMode: 'embedded' } };
  const ytEmbedded = { kind: 'link', item: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', openMode: 'embedded' } };
  const ytPopup = { kind: 'link', item: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', openMode: 'popup' } };
  const attachment = { kind: 'attachment', item: { name: 'notes.txt', dataUrl: 'data:text/plain;base64,aGk=' } };

  assert.equal(shouldUseSidePanelCompanion({ isCompanionActive: false, media: songsterr }), false);
  assert.equal(shouldUseSidePanelCompanion({ isCompanionActive: true, media: songsterr }), true);
  assert.equal(shouldUseSidePanelCompanion({ isCompanionActive: true, media: popupLink }), true);
  assert.equal(shouldUseSidePanelCompanion({ isCompanionActive: true, media: pdfLink }), true);
  assert.equal(shouldUseSidePanelCompanion({ isCompanionActive: true, media: ytPopup }), true);
  assert.equal(shouldUseSidePanelCompanion({ isCompanionActive: true, media: ytEmbedded }), false);
  assert.equal(shouldUseSidePanelCompanion({ isCompanionActive: true, media: attachment }), false);
});

test('createSidePanelCompanionBridge handles HELLO handshake, sends sanitized OPEN_URL, and blocks unsafe URLs', () => {
  const posted = [];
  const listeners = new Set();
  const parentWin = {
    postMessage(msg, targetOrigin) {
      posted.push({ msg, targetOrigin });
    }
  };
  const mockWin = {
    location: { search: '' },
    parent: parentWin,
    addEventListener(type, fn) {
      if (type === 'message') listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'message') listeners.delete(fn);
    }
  };
  mockWin.self = mockWin;

  const bridge = createSidePanelCompanionBridge({ win: mockWin });
  assert.equal(bridge.isActive(), false);

  let changeNotifications = 0;
  const unsub = bridge.subscribe(() => {
    changeNotifications += 1;
  });

  // Ignore messages from untrusted sources or arbitrary web origins (REACT-POSTMSG-001)
  for (const fn of listeners) {
    fn({ source: {}, origin: 'chrome-extension://abcdef123456', data: { type: COMPANION_MSG_HELLO, version: 1 } });
    fn({ source: parentWin, origin: 'https://evil.example', data: { type: COMPANION_MSG_HELLO, version: 1 } });
  }
  assert.equal(bridge.isActive(), false);
  assert.equal(posted.length, 0);

  // Accept HELLO from parent window with trusted browser extension origin
  const extOrigin = 'chrome-extension://abcdefghijklmnop';
  for (const fn of listeners) {
    fn({ source: parentWin, origin: extOrigin, data: { type: COMPANION_MSG_HELLO, version: 1 } });
  }
  assert.equal(bridge.isActive(), true);
  assert.equal(changeNotifications, 1);
  assert.equal(posted[0].msg.type, COMPANION_MSG_READY);
  assert.equal(posted[0].targetOrigin, extOrigin);

  // Reject unsafe URL
  const bad = bridge.openUrl('javascript:alert(1)', 'Bad');
  assert.equal(bad.sent, false);
  assert.equal(bad.reason, 'invalid_url');

  // Send valid http(s) URL pinned to verified extension origin (never '*')
  const ok = bridge.openUrl('songsterr.com/a/wsa/demo', 'Songsterr Demo');
  assert.equal(ok.sent, true);
  assert.equal(ok.url, 'https://songsterr.com/a/wsa/demo');
  assert.equal(posted[1].targetOrigin, extOrigin);
  assert.deepEqual(posted[1].msg, {
    type: COMPANION_MSG_OPEN_URL,
    url: 'https://songsterr.com/a/wsa/demo',
    title: 'Songsterr Demo',
    reuseTab: true
  });

  unsub();
  bridge.destroy();
  assert.equal(listeners.size, 0);
});
