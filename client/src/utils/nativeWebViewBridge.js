/**
 * Pure JS controller & routing policy for Android Native EmbeddedWebViewPlugin.
 * Decoupled from @capacitor/core so all validation and routing logic is unit-testable in Node.
 */

import { sanitizeExternalUrl, resolveEmbedInfo, normalizeOpenMode, OPEN_MODES } from './intervalMedia.js';

export function sanitizeNativeWebUrl(rawUrl) {
  return sanitizeExternalUrl(rawUrl);
}

/**
 * Determines whether a media resource should open inside the native Android WebView overlay.
 * True on Android native for any webpage, PDF URL, or link explicitly set to popup mode.
 */
export function shouldUseNativeEmbeddedWebView({ isAndroidNative = false, media = null } = {}) {
  if (!isAndroidNative || !media || media.kind !== 'link' || !media.item?.url) {
    return false;
  }
  const embed = resolveEmbedInfo(media.item.url);
  if (!embed.valid) return false;
  if (normalizeOpenMode(media.item.openMode) === OPEN_MODES.POPUP) return true;
  return embed.kind === 'webpage' || embed.kind === 'pdf_embed';
}

export function createNativeWebViewController({ isAndroidNative, plugin }) {
  const checkNative = () => Boolean(typeof isAndroidNative === 'function' ? isAndroidNative() : isAndroidNative);

  return {
    async open({
      url,
      title = '',
      showWorkoutControls = false,
      timerText = '',
      intervalLabel = '',
      isPaused = false,
      accentColor = '#6c63ff'
    } = {}) {
      if (!checkNative() || !plugin) {
        return { opened: false, reason: 'unsupported' };
      }
      const safeUrl = sanitizeNativeWebUrl(url);
      if (!safeUrl) {
        return { opened: false, reason: 'invalid_url' };
      }
      try {
        await plugin.open({
          url: safeUrl,
          title: typeof title === 'string' ? title.slice(0, 120) : '',
          showWorkoutControls: Boolean(showWorkoutControls),
          timerText: String(timerText || ''),
          intervalLabel: String(intervalLabel || '').slice(0, 120),
          isPaused: Boolean(isPaused),
          accentColor: typeof accentColor === 'string' && accentColor.startsWith('#') ? accentColor : '#6c63ff'
        });
        return { opened: true, reason: null, url: safeUrl };
      } catch {
        return { opened: false, reason: 'native_error' };
      }
    },

    async updateWorkoutHeader({
      timerText = '',
      intervalLabel = '',
      isPaused = false,
      accentColor = '#6c63ff'
    } = {}) {
      if (!checkNative() || !plugin) return false;
      try {
        await plugin.updateWorkoutHeader({
          timerText: String(timerText || ''),
          intervalLabel: String(intervalLabel || '').slice(0, 120),
          isPaused: Boolean(isPaused),
          accentColor: typeof accentColor === 'string' && accentColor.startsWith('#') ? accentColor : '#6c63ff'
        });
        return true;
      } catch {
        return false;
      }
    },

    async close() {
      if (!checkNative() || !plugin) return false;
      try {
        await plugin.close();
        return true;
      } catch {
        return false;
      }
    },

    async addActionListener(callback) {
      if (!checkNative() || !plugin || typeof callback !== 'function') {
        return () => {};
      }
      try {
        const handle = await plugin.addListener('embeddedWebViewAction', (data) => {
          if (data?.action) callback(data.action);
        });
        return () => {
          try {
            handle?.remove?.();
          } catch {
            // ignore
          }
        };
      } catch {
        return () => {};
      }
    }
  };
}
