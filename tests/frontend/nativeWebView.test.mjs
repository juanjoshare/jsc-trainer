import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeNativeWebUrl,
  shouldUseNativeEmbeddedWebView,
  createNativeWebViewController
} from '../../client/src/utils/nativeWebViewBridge.js';

test('sanitizeNativeWebUrl allows only http(s) URLs and blocks unsafe schemes', () => {
  assert.equal(sanitizeNativeWebUrl('https://www.songsterr.com/a/wsa/test'), 'https://www.songsterr.com/a/wsa/test');
  assert.equal(sanitizeNativeWebUrl('songsterr.com/a/wsa/test'), 'https://songsterr.com/a/wsa/test');
  assert.equal(sanitizeNativeWebUrl('http://example.com/guide'), 'http://example.com/guide');
  assert.equal(sanitizeNativeWebUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeNativeWebUrl('file:///etc/passwd'), null);
  assert.equal(sanitizeNativeWebUrl('data:text/html,<h1>x</h1>'), null);
  assert.equal(sanitizeNativeWebUrl(''), null);
});

test('shouldUseNativeEmbeddedWebView routes webpages, PDFs, and popup links on Android native only', () => {
  const songsterrLink = { kind: 'link', item: { url: 'https://www.songsterr.com/a/wsa/tab-s1', openMode: 'embedded' } };
  const genericSite = { kind: 'link', item: { url: 'https://www.ultimate-guitar.com/tabs', openMode: 'popup' } };
  const pdfLink = { kind: 'link', item: { url: 'https://example.com/sheet.pdf', openMode: 'embedded' } };
  const youtubeEmbedded = { kind: 'link', item: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', openMode: 'embedded' } };
  const youtubePopup = { kind: 'link', item: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', openMode: 'popup' } };
  const localAttachment = { kind: 'attachment', item: { name: 'notes.txt', dataUrl: 'data:text/plain;base64,aGk=' } };

  // Never active on web
  assert.equal(shouldUseNativeEmbeddedWebView({ isAndroidNative: false, media: songsterrLink }), false);
  assert.equal(shouldUseNativeEmbeddedWebView({ isAndroidNative: false, media: genericSite }), false);

  // Active on Android native for webpages, PDFs, and explicit popup links
  assert.equal(shouldUseNativeEmbeddedWebView({ isAndroidNative: true, media: songsterrLink }), true);
  assert.equal(shouldUseNativeEmbeddedWebView({ isAndroidNative: true, media: genericSite }), true);
  assert.equal(shouldUseNativeEmbeddedWebView({ isAndroidNative: true, media: pdfLink }), true);
  assert.equal(shouldUseNativeEmbeddedWebView({ isAndroidNative: true, media: youtubePopup }), true);

  // Embedded YouTube videos and local attachments keep in-app modal player
  assert.equal(shouldUseNativeEmbeddedWebView({ isAndroidNative: true, media: youtubeEmbedded }), false);
  assert.equal(shouldUseNativeEmbeddedWebView({ isAndroidNative: true, media: localAttachment }), false);
});

test('createNativeWebViewController validates URLs, forwards workout header updates, and handles actions', async () => {
  const calls = [];
  const listeners = new Map();

  const mockPlugin = {
    async open(payload) {
      calls.push({ method: 'open', payload });
    },
    async updateWorkoutHeader(payload) {
      calls.push({ method: 'updateWorkoutHeader', payload });
    },
    async close() {
      calls.push({ method: 'close' });
    },
    async addListener(eventName, cb) {
      listeners.set(eventName, cb);
      return {
        remove() {
          listeners.delete(eventName);
        }
      };
    }
  };

  const ctrl = createNativeWebViewController({
    isAndroidNative: () => true,
    plugin: mockPlugin
  });

  // Rejects unsafe URL without calling native plugin
  const badRes = await ctrl.open({ url: 'javascript:alert(1)', title: 'Bad' });
  assert.equal(badRes.opened, false);
  assert.equal(badRes.reason, 'invalid_url');
  assert.equal(calls.length, 0);

  // Opens valid URL with normalized defaults
  const okRes = await ctrl.open({
    url: 'songsterr.com/a/wsa/demo',
    title: 'Songsterr Tab',
    showWorkoutControls: true,
    timerText: '01:30',
    intervalLabel: 'Work · Riff A',
    isPaused: false,
    accentColor: '#6c63ff'
  });
  assert.equal(okRes.opened, true);
  assert.equal(calls[0].method, 'open');
  assert.equal(calls[0].payload.url, 'https://songsterr.com/a/wsa/demo');
  assert.equal(calls[0].payload.showWorkoutControls, true);
  assert.equal(calls[0].payload.timerText, '01:30');

  // Updates workout header
  const updated = await ctrl.updateWorkoutHeader({
    timerText: '01:29',
    intervalLabel: 'Work · Riff A',
    isPaused: true,
    accentColor: '#f7971e'
  });
  assert.equal(updated, true);
  assert.equal(calls[1].method, 'updateWorkoutHeader');
  assert.equal(calls[1].payload.isPaused, true);

  // Receives actions from native header and removes listener cleanly
  const received = [];
  const unsubscribe = await ctrl.addActionListener((action) => received.push(action));
  listeners.get('embeddedWebViewAction')?.({ action: 'toggle_pause' });
  listeners.get('embeddedWebViewAction')?.({ action: 'next' });
  assert.deepEqual(received, ['toggle_pause', 'next']);
  unsubscribe();
  assert.equal(listeners.has('embeddedWebViewAction'), false);

  // Closes cleanly
  const closed = await ctrl.close();
  assert.equal(closed, true);
  assert.equal(calls[2].method, 'close');
});

test('createNativeWebViewController safely no-ops outside Android native', async () => {
  let called = false;
  const ctrl = createNativeWebViewController({
    isAndroidNative: () => false,
    plugin: {
      async open() { called = true; },
      async updateWorkoutHeader() { called = true; },
      async close() { called = true; },
      async addListener() { called = true; return { remove() {} }; }
    }
  });

  const openRes = await ctrl.open({ url: 'https://www.songsterr.com' });
  assert.equal(openRes.opened, false);
  assert.equal(openRes.reason, 'unsupported');
  assert.equal(await ctrl.updateWorkoutHeader({ timerText: '00:30' }), false);
  assert.equal(await ctrl.close(), false);
  const unsub = await ctrl.addActionListener(() => {});
  assert.equal(typeof unsub, 'function');
  unsub();
  assert.equal(called, false);
});
