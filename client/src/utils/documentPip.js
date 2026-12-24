/**
 * Picture-in-Picture (Always-on-Top Mini-Timer) utilities.
 *
 * Tier 1 (HTTPS / SecureContext in Chromium): Document Picture-in-Picture (`window.documentPictureInPicture`)
 *   -> Full interactive React Mini-Timer rendered via createPortal.
 * Tier 2 (Plain HTTP LAN like http://192.168.0.177:8017 or Safari): Canvas Video Picture-in-Picture
 *   -> Live HiDPI <canvas> rendered into a muted <video> stream via `requestPictureInPicture()`,
 *      which does NOT require HTTPS and pairs with MediaSession Play/Pause/Prev/Next hover controls.
 */

import { shouldAutoOpenInPopup } from './intervalMedia.js';

export const DEFAULT_PIP_WIDTH = 356;
export const DEFAULT_PIP_HEIGHT = 246;
export const VIDEO_PIP_CANVAS_W = 680;
export const VIDEO_PIP_CANVAS_H = 220;

export function isDocumentPipSupported(win = typeof window !== 'undefined' ? window : null) {
  return Boolean(
    win &&
      win.documentPictureInPicture &&
      typeof win.documentPictureInPicture.requestWindow === 'function'
  );
}

export function isVideoPipSupported(
  doc = typeof document !== 'undefined' ? document : null,
  { hasVideoProto = typeof HTMLVideoElement !== 'undefined', hasCanvasProto = typeof HTMLCanvasElement !== 'undefined' } = {}
) {
  if (!doc || !doc.pictureInPictureEnabled) return false;
  if (!hasVideoProto || !hasCanvasProto) return false;
  const videoReq =
    typeof HTMLVideoElement !== 'undefined'
      ? typeof HTMLVideoElement.prototype?.requestPictureInPicture === 'function'
      : true;
  const canvasCap =
    typeof HTMLCanvasElement !== 'undefined'
      ? typeof HTMLCanvasElement.prototype?.captureStream === 'function'
      : true;
  return videoReq && canvasCap;
}

export function isAnyMiniTimerPipSupported(
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null
) {
  return isDocumentPipSupported(win) || isVideoPipSupported(doc);
}

/**
 * Returns true if any interval in the flattened playback queue contains a link
 * that opens externally (configured as `popup` or already detected/cached as frame-blocked).
 */
export function routineHasExternalOrNonEmbeddableLinks(queue = [], now = Date.now()) {
  if (!Array.isArray(queue) || queue.length === 0) return false;
  for (const iv of queue) {
    if (!iv || !Array.isArray(iv.links)) continue;
    for (const lnk of iv.links) {
      if (shouldAutoOpenInPopup(lnk, now)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Copies the active theme (`data-theme`) and stylesheets from the main document
 * into the Document PiP window so CSS tokens and styles match seamlessly.
 */
export function copyStylesToPipWindow(sourceDoc, targetDoc) {
  if (!sourceDoc || !targetDoc) return;

  try {
    const theme = sourceDoc.documentElement?.getAttribute?.('data-theme');
    if (theme && targetDoc.documentElement?.setAttribute) {
      targetDoc.documentElement.setAttribute('data-theme', theme);
    }
    if (sourceDoc.documentElement?.className && targetDoc.documentElement) {
      targetDoc.documentElement.className = sourceDoc.documentElement.className;
    }
  } catch {
    // Ignore theme sync errors
  }

  const sheets = Array.from(sourceDoc.styleSheets || []);
  for (const sheet of sheets) {
    try {
      const rules = sheet.cssRules;
      if (rules && rules.length > 0) {
        const styleEl = targetDoc.createElement('style');
        styleEl.textContent = Array.from(rules)
          .map((rule) => rule.cssText)
          .join('\n');
        targetDoc.head.appendChild(styleEl);
        continue;
      }
    } catch {
      // Cross-origin stylesheet: fall through to <link rel="stylesheet">
    }

    if (sheet.href) {
      try {
        const linkEl = targetDoc.createElement('link');
        linkEl.rel = 'stylesheet';
        linkEl.type = 'text/css';
        linkEl.href = sheet.href;
        targetDoc.head.appendChild(linkEl);
      } catch {
        // Ignore broken link clone
      }
    }
  }
}

export function closeDocumentPipWindow(pipWin) {
  if (!pipWin || pipWin.closed) return;
  try {
    pipWin.close();
  } catch {
    // Ignore close errors
  }
}

/**
 * Opens an Always-on-Top Document Picture-in-Picture window and creates a React portal root.
 * Must be called from a user gesture (click/tap/key) in supporting HTTPS Chromium browsers.
 */
export async function openDocumentPipWindow({
  width = DEFAULT_PIP_WIDTH,
  height = DEFAULT_PIP_HEIGHT,
  title = 'JSCTrainer',
  onClose = null,
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null
} = {}) {
  if (!isDocumentPipSupported(win)) {
    return { opened: false, win: null, container: null, reason: 'unsupported' };
  }

  let pipWin = null;
  try {
    pipWin = await win.documentPictureInPicture.requestWindow({
      width: Math.max(260, Math.round(Number(width) || DEFAULT_PIP_WIDTH)),
      height: Math.max(160, Math.round(Number(height) || DEFAULT_PIP_HEIGHT))
    });
  } catch {
    return { opened: false, win: null, container: null, reason: 'denied' };
  }

  if (!pipWin || !pipWin.document) {
    return { opened: false, win: null, container: null, reason: 'denied' };
  }

  pipWin.document.title = title;
  if (doc) {
    copyStylesToPipWindow(doc, pipWin.document);
  }

  if (pipWin.document.body) {
    pipWin.document.body.className = 'pip-body';
    pipWin.document.body.style.margin = '0';
  }

  const container = pipWin.document.createElement('div');
  container.id = 'jsc-pip-root';
  container.className = 'pip-root';
  pipWin.document.body.appendChild(container);

  let closedNotified = false;
  const notifyClosed = () => {
    if (closedNotified) return;
    closedNotified = true;
    onClose?.();
  };

  if (typeof pipWin.addEventListener === 'function') {
    pipWin.addEventListener('pagehide', notifyClosed);
  }

  return {
    opened: true,
    win: pipWin,
    container,
    reason: null,
    close: () => {
      closeDocumentPipWindow(pipWin);
      notifyClosed();
    }
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (!str) return '';
  if (ctx.measureText(str).width <= maxWidth) return str;
  let lo = 0;
  let hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${str.slice(0, mid)}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${str.slice(0, Math.max(1, lo))}…`;
}

/**
 * Draws the live HiDPI Mini-Timer card onto a 2D canvas for Video PiP fallback (works over plain HTTP).
 */
export function drawMiniTimerCanvas(ctx, width, height, snapshot = {}) {
  if (!ctx) return;
  const isLight = snapshot.theme === 'light';
  const bg = isLight ? '#f4f6fb' : '#12121c';
  const surface = isLight ? '#ffffff' : '#1b1b29';
  const textPrimary = isLight ? '#111827' : '#f0f0fa';
  const textSecondary = isLight ? '#4b5563' : '#a8a8c6';
  const trackBg = isLight ? '#e2e8f0' : '#2a2a3e';
  const accent =
    typeof snapshot.accentColor === 'string' && snapshot.accentColor.startsWith('#')
      ? snapshot.accentColor
      : '#6c63ff';

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Inner card
  drawRoundedRect(ctx, 10, 10, width - 20, height - 20, 18);
  ctx.fillStyle = surface;
  ctx.fill();

  // Top accent stripe
  ctx.fillStyle = accent;
  ctx.fillRect(10, 10, width - 20, 8);

  // Header row: Type badge + Metronome pill (if active) + Step count
  const typeText = snapshot.typeLabel || 'JSCTrainer';
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  const badgeW = Math.min(280, ctx.measureText(typeText).width + 32);
  drawRoundedRect(ctx, 26, 28, badgeW, 32, 16);
  ctx.fillStyle = `${accent}2b`;
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, typeText, badgeW - 20), 42, 44);

  // Compact inline metronome in header row (saves vertical height!)
  if (snapshot.metronomeBpm) {
    const metroX = 26 + badgeW + 14;
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = snapshot.metronomeMuted ? textSecondary : '#2dd4bf';
    const metroLabel = `🥁 ${snapshot.metronomeBpm}`;
    ctx.fillText(metroLabel, metroX, 44);

    const beatsTotal = Math.min(8, Math.max(1, Number(snapshot.beatsPerBar) || 4));
    const dotStartX = metroX + ctx.measureText(metroLabel).width + 14;
    for (let i = 0; i < beatsTotal; i++) {
      const lit = !snapshot.metronomeMuted && !snapshot.isPaused && snapshot.activeBeat === i + 1;
      ctx.beginPath();
      ctx.arc(dotStartX + i * 16, 44, lit ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = lit ? (i === 0 ? '#f59e0b' : '#2dd4bf') : trackBg;
      ctx.fill();
    }
  }

  // Step pill on right
  const stepText = snapshot.stepText || '';
  if (stepText) {
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = textSecondary;
    const sw = ctx.measureText(stepText).width;
    ctx.fillText(stepText, width - 28 - sw, 44);
  }

  // Main row: Big countdown on left + Exercise & Next on right
  const timerText = snapshot.timerText || '00:00';
  ctx.font = '800 84px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillStyle = accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(timerText, 26, 122);

  const timerW = ctx.measureText(timerText).width;
  const metaX = Math.max(296, 44 + timerW);
  const metaMaxW = Math.max(120, width - metaX - 28);

  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = textPrimary;
  ctx.fillText(truncateText(ctx, snapshot.description || snapshot.routineName || '', metaMaxW), metaX, 102);

  if (snapshot.isPaused) {
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('⏸ PAUSED', metaX, 138);
  } else if (snapshot.nextText) {
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = textSecondary;
    ctx.fillText(truncateText(ctx, snapshot.nextText, metaMaxW), metaX, 138);
  }

  // Progress track at bottom
  const pct = Math.max(0, Math.min(100, Number(snapshot.intervalPct) || 0));
  const barX = 26;
  const barY = height - 38;
  const barW = width - 52;
  const barH = 12;
  drawRoundedRect(ctx, barX, barY, barW, barH, 6);
  ctx.fillStyle = trackBg;
  ctx.fill();

  const fillW = Math.round((barW * pct) / 100);
  if (fillW > 0) {
    drawRoundedRect(ctx, barX, barY, Math.max(10, fillW), barH, 6);
    ctx.fillStyle = accent;
    ctx.fill();
  }
}

/**
 * Manages a pre-warmed offscreen Canvas -> Video Picture-in-Picture mini-timer.
 * Works over plain HTTP LAN (e.g. http://192.168.0.177:8017) without requiring HTTPS.
 */
export function createVideoPipController({
  doc = typeof document !== 'undefined' ? document : null,
  onClose = null
} = {}) {
  let canvas = null;
  let ctx = null;
  let video = null;
  let stream = null;
  let initialized = false;
  let lastSnapshotKey = '';

  const handleLeavePip = () => {
    onClose?.();
  };

  const ensureInitialized = (initialSnapshot = {}) => {
    if (initialized || !doc || !doc.body) return initialized;
    try {
      canvas = doc.createElement('canvas');
      canvas.width = VIDEO_PIP_CANVAS_W;
      canvas.height = VIDEO_PIP_CANVAS_H;
      ctx = canvas.getContext('2d');
      drawMiniTimerCanvas(ctx, canvas.width, canvas.height, initialSnapshot);

      video = doc.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      Object.assign(video.style, {
        position: 'fixed',
        bottom: '0',
        right: '0',
        width: '2px',
        height: '2px',
        opacity: '0.001',
        pointerEvents: 'none',
        zIndex: '-1'
      });

      stream = canvas.captureStream(10);
      video.srcObject = stream;
      video.addEventListener('leavepictureinpicture', handleLeavePip);
      doc.body.appendChild(video);

      // Muted autoplay warms up video metadata so requestPictureInPicture succeeds synchronously on click
      const playPromise = video.play?.();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }

      initialized = true;
      return true;
    } catch {
      return false;
    }
  };

  return {
    prewarm(snapshot = {}) {
      return ensureInitialized(snapshot);
    },

    render(snapshot = {}) {
      if (!ctx || !canvas) return;
      const key = JSON.stringify(snapshot);
      if (key === lastSnapshotKey) return;
      lastSnapshotKey = key;
      drawMiniTimerCanvas(ctx, canvas.width, canvas.height, snapshot);
    },

    isOpen() {
      return Boolean(doc && video && doc.pictureInPictureElement === video);
    },

    async open(snapshot = {}) {
      if (!ensureInitialized(snapshot) || !video) {
        return { opened: false, reason: 'unsupported' };
      }
      lastSnapshotKey = '';
      drawMiniTimerCanvas(ctx, canvas.width, canvas.height, snapshot);
      try {
        if (video.paused || video.readyState < 1) {
          await video.play();
        }
        if (doc.pictureInPictureElement !== video) {
          await video.requestPictureInPicture();
        }
        return { opened: true, reason: null };
      } catch {
        return { opened: false, reason: 'denied' };
      }
    },

    async close() {
      if (!doc || !video) return;
      try {
        if (doc.pictureInPictureElement === video && typeof doc.exitPictureInPicture === 'function') {
          await doc.exitPictureInPicture();
        }
      } catch {
        // ignore
      }
    },

    destroy() {
      if (doc && video && doc.pictureInPictureElement === video && typeof doc.exitPictureInPicture === 'function') {
        doc.exitPictureInPicture().catch(() => {});
      }
      if (video) {
        try {
          video.removeEventListener('leavepictureinpicture', handleLeavePip);
          video.pause?.();
          video.srcObject = null;
          video.remove?.();
        } catch {
          // ignore
        }
      }
      if (stream) {
        try {
          stream.getTracks().forEach((tr) => tr.stop());
        } catch {
          // ignore
        }
      }
      canvas = null;
      ctx = null;
      video = null;
      stream = null;
      initialized = false;
      lastSnapshotKey = '';
    }
  };
}
