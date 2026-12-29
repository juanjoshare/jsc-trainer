/**
 * Browser Side Panel Companion Extension Bridge.
 * Allows JSCTrainer running inside a Chrome/Edge Side Panel to open and update
 * external websites (Songsterr, Ultimate Guitar, Notion, docs, etc.) directly in the
 * main browser tab via postMessage -> extension background service worker.
 */

import { sanitizeExternalUrl, resolveEmbedInfo, normalizeOpenMode, OPEN_MODES } from './intervalMedia.js';

export const COMPANION_MSG_HELLO = 'JSCTRAINER_COMPANION_HELLO';
export const COMPANION_MSG_PING = 'JSCTRAINER_COMPANION_PING';
export const COMPANION_MSG_READY = 'JSCTRAINER_COMPANION_READY';
export const COMPANION_MSG_OPEN_URL = 'JSCTRAINER_OPEN_URL';

const COMPANION_SESSION_KEY = 'jsc_sidepanel_companion';

export function detectSidePanelCompanion({ win = typeof window !== 'undefined' ? window : null } = {}) {
  if (!win || !win.parent || win.parent === win.self) return false;
  try {
    const params = new URLSearchParams(win.location?.search || '');
    if (params.get('companion') === 'sidepanel') {
      try {
        win.sessionStorage?.setItem(COMPANION_SESSION_KEY, '1');
      } catch {
        // ignore storage error
      }
      return true;
    }
    if (win.sessionStorage?.getItem(COMPANION_SESSION_KEY) === '1') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function shouldUseSidePanelCompanion({ isCompanionActive = false, media = null } = {}) {
  if (!isCompanionActive || !media || media.kind !== 'link' || !media.item?.url) {
    return false;
  }
  const embed = resolveEmbedInfo(media.item.url);
  if (!embed.valid) return false;
  if (normalizeOpenMode(media.item.openMode) === OPEN_MODES.POPUP) return true;
  return embed.kind === 'webpage' || embed.kind === 'pdf_embed';
}

function isTrustedExtensionOrigin(origin) {
  if (typeof origin !== 'string' || !origin) return false;
  return /^(?:chrome-extension|moz-extension|extension):\/\/[a-z0-9_-]+$/i.test(origin.trim());
}

export function createSidePanelCompanionBridge({ win = typeof window !== 'undefined' ? window : null } = {}) {
  let active = detectSidePanelCompanion({ win });
  let trustedParentOrigin = null;
  const subscribers = new Set();

  const notify = () => {
    subscribers.forEach((fn) => {
      try {
        fn(active);
      } catch {
        // ignore subscriber error
      }
    });
  };

  const postToParent = (payload, explicitOrigin = null) => {
    if (!win || !win.parent || win.parent === win.self) return false;
    const targetOrigin = explicitOrigin || trustedParentOrigin;
    if (!targetOrigin) return false;
    try {
      win.parent.postMessage(payload, targetOrigin);
      return true;
    } catch {
      return false;
    }
  };

  const handleMessage = (event) => {
    if (!win || !event || event.source !== win.parent) return;
    // Security best practice (REACT-POSTMSG-001): accept companion handshake only from browser extension origins
    if (!isTrustedExtensionOrigin(event.origin)) return;
    const data = event.data;
    if (data && data.type === COMPANION_MSG_HELLO) {
      trustedParentOrigin = event.origin;
      try {
        win.sessionStorage?.setItem(COMPANION_SESSION_KEY, '1');
      } catch {
        // ignore
      }
      if (!active) {
        active = true;
        notify();
      }
      postToParent({ type: COMPANION_MSG_READY, version: 1 }, event.origin);
    }
  };

  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('message', handleMessage);
  }

  return {
    isActive() {
      return active;
    },
    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    openUrl(rawUrl, title = '', { reuseTab = true } = {}) {
      if (!active) {
        return { sent: false, reason: 'inactive' };
      }
      const safeUrl = sanitizeExternalUrl(rawUrl);
      if (!safeUrl) {
        return { sent: false, reason: 'invalid_url' };
      }
      const sent = postToParent({
        type: COMPANION_MSG_OPEN_URL,
        url: safeUrl,
        title: typeof title === 'string' ? title.slice(0, 120) : '',
        reuseTab: Boolean(reuseTab)
      });
      return sent
        ? { sent: true, url: safeUrl, reason: null }
        : { sent: false, reason: 'post_failed' };
    },
    destroy() {
      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('message', handleMessage);
      }
      subscribers.clear();
    }
  };
}

const defaultBridge = createSidePanelCompanionBridge();

export function isSidePanelCompanionActive() {
  return defaultBridge.isActive();
}

export function subscribeSidePanelCompanion(fn) {
  return defaultBridge.subscribe(fn);
}

export function openUrlInSidePanelCompanion(url, title = '', options = {}) {
  return defaultBridge.openUrl(url, title, options);
}
