import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeAttachmentDataUrl,
  normalizeIntervalAttachments,
  resolveAttachmentPreviewKind,
  checkUrlEmbeddability
} from '../../client/src/utils/intervalMedia.js';
import { sanitizeRoutineForCommunity } from '../../client/src/utils/socialCommunity.js';

test('SEC-001: blocks disguised data:text/html and data:image/svg+xml attachments while allowing real PDF/PNG/TXT', () => {
  const htmlDisguisedAsPdf = {
    id: 'evil-1',
    name: 'workout-notes.pdf',
    mimeType: 'application/pdf',
    dataUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='
  };
  const svgDisguisedAsPng = {
    id: 'evil-2',
    name: 'diagram.png',
    mimeType: 'image/png',
    dataUrl: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+'
  };
  const realPdf = {
    id: 'ok-1',
    name: 'chart.pdf',
    mimeType: 'application/pdf',
    dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ='
  };
  const realPng = {
    id: 'ok-2',
    name: 'form.png',
    mimeType: 'image/png',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo='
  };

  assert.equal(isSafeAttachmentDataUrl(htmlDisguisedAsPdf.dataUrl), false);
  assert.equal(isSafeAttachmentDataUrl(svgDisguisedAsPng.dataUrl), false);
  assert.equal(isSafeAttachmentDataUrl(realPdf.dataUrl), true);
  assert.equal(isSafeAttachmentDataUrl(realPng.dataUrl), true);

  const normalized = normalizeIntervalAttachments([htmlDisguisedAsPdf, svgDisguisedAsPng, realPdf, realPng]);
  assert.equal(normalized.length, 2);
  assert.deepEqual(normalized.map((a) => a.id), ['ok-1', 'ok-2']);

  // Even if called directly with a spoofed attachment, resolveAttachmentPreviewKind refuses inline preview
  assert.equal(resolveAttachmentPreviewKind(htmlDisguisedAsPdf), 'download');
  assert.equal(resolveAttachmentPreviewKind(svgDisguisedAsPng), 'download');
  assert.equal(resolveAttachmentPreviewKind(realPdf), 'pdf');
  assert.equal(resolveAttachmentPreviewKind(realPng), 'image');
});

test('SEC-015: sanitizeRoutineForCommunity strips all attachments and private images', () => {
  const routine = {
    id: 'r1',
    name: 'Shared Drill',
    items: [
      {
        id: 'iv1',
        itemType: 'interval',
        type: 'work',
        duration: 30,
        unit: 'seconds',
        images: [{ id: 'img1', dataUrl: 'data:image/png;base64,AA==' }],
        attachments: [{ id: 'att1', name: 'doc.pdf', mimeType: 'application/pdf', sizeBytes: 500, dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=' }]
      }
    ]
  };

  const sanitized = sanitizeRoutineForCommunity(routine);
  assert.deepEqual(sanitized.snapshot.items[0].images, []);
  assert.deepEqual(sanitized.snapshot.items[0].attachments, []);
});

test('SEC-004: checkUrlEmbeddability attaches Bearer Authorization header when authToken is provided', async () => {
  let capturedHeaders = null;
  const mockFetch = async (_url, opts) => {
    capturedHeaders = opts?.headers || null;
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, embeddable: false, reason: 'x_frame_options', statusCode: 200 })
    };
  };

  const res = await checkUrlEmbeddability('https://example.org/tab', {
    fetchImpl: mockFetch,
    authToken: 'test-jwt-token',
    forceRefresh: true
  });

  assert.equal(res.checked, true);
  assert.equal(res.embeddable, false);
  assert.equal(capturedHeaders?.Authorization, 'Bearer test-jwt-token');
});
