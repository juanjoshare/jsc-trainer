/**
 * Document Picture-in-Picture (Always-on-Top Mini-Timer) utilities.
 * Keeps the workout timer, controls, and metronome visible over external websites
 * (such as Songsterr, Ultimate Guitar, Spotify, etc.) that block iframe embedding.
 */

import { shouldAutoOpenInPopup } from './intervalMedia.js';

export const DEFAULT_PIP_WIDTH = 356;
export const DEFAULT_PIP_HEIGHT = 246;

export function isDocumentPipSupported(win = typeof window !== 'undefined' ? window : null) {
  return Boolean(
    win &&
      win.documentPictureInPicture &&
      typeof win.documentPictureInPicture.requestWindow === 'function'
  );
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
 * Must be called from a user gesture (click/tap/key) in supporting Chromium browsers.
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
