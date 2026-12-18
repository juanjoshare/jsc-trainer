/**
 * Per-interval web links, embeddable video/webpage resolver, and attached files utilities.
 */

export const MAX_INTERVAL_LINKS = 5;
export const MAX_INTERVAL_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 750 * 1024; // 750 KB raw file cap

export const OPEN_MODES = {
  EMBEDDED: 'embedded',
  POPUP: 'popup'
};

export function normalizeOpenMode(mode) {
  return mode === OPEN_MODES.POPUP ? OPEN_MODES.POPUP : OPEN_MODES.EMBEDDED;
}

const createMediaId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'med_' + Math.random().toString(36).slice(2, 11);

/**
 * Validates and normalizes an external URL, allowing only http:// and https://.
 * Automatically prepends https:// for schemeless hostnames (e.g. "youtube.com/watch?v=...").
 */
export function sanitizeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    if (/^[^\s/]+\.[^\s/]+/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function parseTimeToSeconds(val) {
  if (!val) return 0;
  if (/^\d+$/.test(val)) return Number(val);
  let total = 0;
  const h = val.match(/(\d+)h/i);
  const m = val.match(/(\d+)m/i);
  const s = val.match(/(\d+)s/i);
  if (h) total += Number(h[1]) * 3600;
  if (m) total += Number(m[1]) * 60;
  if (s) total += Number(s[1]);
  return total;
}

/**
 * Resolves a sanitized URL into an embeddable player/frame definition.
 */
export function resolveEmbedInfo(rawUrl) {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) {
    return { valid: false, kind: 'invalid', originalUrl: rawUrl || '', embedUrl: '' };
  }

  let parsed;
  try {
    parsed = new URL(safeUrl);
  } catch {
    return { valid: false, kind: 'invalid', originalUrl: safeUrl, embedUrl: '' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;

  // YouTube (watch, youtu.be, shorts, embed, live)
  let ytId = null;
  if (host === 'youtu.be') {
    ytId = path.split('/').filter(Boolean)[0] || null;
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (path === '/watch') {
      ytId = parsed.searchParams.get('v');
    } else if (path.startsWith('/shorts/') || path.startsWith('/embed/') || path.startsWith('/live/')) {
      ytId = path.split('/').filter(Boolean)[1] || null;
    }
  }
  if (ytId && /^[a-zA-Z0-9_-]{6,20}$/.test(ytId)) {
    const startSec = parseTimeToSeconds(parsed.searchParams.get('t') || parsed.searchParams.get('start'));
    const embed = new URL(`https://www.youtube-nocookie.com/embed/${ytId}`);
    embed.searchParams.set('rel', '0');
    if (startSec > 0) embed.searchParams.set('start', String(startSec));
    return { valid: true, kind: 'video_embed', provider: 'youtube', originalUrl: safeUrl, embedUrl: embed.href };
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vimeoMatch = path.match(/\/(?:video\/)?(\d+)/);
    if (vimeoMatch) {
      return {
        valid: true,
        kind: 'video_embed',
        provider: 'vimeo',
        originalUrl: safeUrl,
        embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}`
      };
    }
  }

  // Dailymotion
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    const dmMatch = path.match(/\/(?:video\/|embed\/video\/)?([a-zA-Z0-9]+)/);
    if (dmMatch && dmMatch[1]) {
      return {
        valid: true,
        kind: 'video_embed',
        provider: 'dailymotion',
        originalUrl: safeUrl,
        embedUrl: `https://www.dailymotion.com/embed/video/${dmMatch[1]}`
      };
    }
  }

  const lowerPath = path.toLowerCase();
  if (/\.(mp4|webm|ogg|mov|m4v)$/.test(lowerPath)) {
    return { valid: true, kind: 'video_direct', provider: 'file', originalUrl: safeUrl, embedUrl: safeUrl };
  }
  if (/\.(mp3|wav|m4a|aac|oga)$/.test(lowerPath)) {
    return { valid: true, kind: 'audio_direct', provider: 'file', originalUrl: safeUrl, embedUrl: safeUrl };
  }
  if (/\.(png|jpg|jpeg|webp|gif)$/.test(lowerPath)) {
    return { valid: true, kind: 'image_direct', provider: 'file', originalUrl: safeUrl, embedUrl: safeUrl };
  }
  if (/\.pdf$/.test(lowerPath)) {
    return { valid: true, kind: 'pdf_embed', provider: 'pdf', originalUrl: safeUrl, embedUrl: safeUrl };
  }

  return { valid: true, kind: 'webpage', provider: host, originalUrl: safeUrl, embedUrl: safeUrl };
}

export function deriveLinkTitle(rawUrl, customTitle = '') {
  const cleanTitle = typeof customTitle === 'string' ? customTitle.trim().slice(0, 80) : '';
  if (cleanTitle) return cleanTitle;

  const info = resolveEmbedInfo(rawUrl);
  if (!info.valid) return 'Link';
  if (info.provider === 'youtube') return 'YouTube Video';
  if (info.provider === 'vimeo') return 'Vimeo Video';
  if (info.provider === 'dailymotion') return 'Dailymotion Video';

  try {
    return new URL(info.originalUrl).hostname.replace(/^www\./, '') || 'Web Link';
  } catch {
    return 'Web Link';
  }
}

export function normalizeIntervalLinks(rawLinks) {
  if (!Array.isArray(rawLinks) || rawLinks.length === 0) return [];
  const clean = [];
  for (const link of rawLinks) {
    if (!link || typeof link !== 'object') continue;
    const safeUrl = sanitizeExternalUrl(link.url);
    if (!safeUrl) continue;
    clean.push({
      id: link.id || createMediaId(),
      url: safeUrl,
      title: deriveLinkTitle(safeUrl, link.title),
      autoOpen: Boolean(link.autoOpen),
      openMode: normalizeOpenMode(link.openMode)
    });
    if (clean.length >= MAX_INTERVAL_LINKS) break;
  }
  return clean;
}

export function normalizeIntervalAttachments(rawAttachments) {
  if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) return [];
  const clean = [];
  for (const att of rawAttachments) {
    if (!att || typeof att !== 'object') continue;
    const dataUrl = typeof att.dataUrl === 'string' ? att.dataUrl : '';
    if (!dataUrl.startsWith('data:')) continue;
    clean.push({
      id: att.id || createMediaId(),
      name: (typeof att.name === 'string' && att.name.trim() ? att.name.trim() : 'attachment').slice(0, 120),
      mimeType: typeof att.mimeType === 'string' ? att.mimeType : 'application/octet-stream',
      sizeBytes: Math.max(0, Number(att.sizeBytes) || 0),
      dataUrl,
      autoOpen: Boolean(att.autoOpen)
    });
    if (clean.length >= MAX_INTERVAL_ATTACHMENTS) break;
  }
  return clean;
}

export function cloneIntervalLinksFreshIds(rawLinks) {
  return normalizeIntervalLinks(rawLinks).map((l) => ({ ...l, id: createMediaId() }));
}

export function cloneIntervalAttachmentsFreshIds(rawAttachments) {
  return normalizeIntervalAttachments(rawAttachments).map((a) => ({ ...a, id: createMediaId() }));
}

export function canonicalizeIntervalLinks(rawLinks) {
  return normalizeIntervalLinks(rawLinks).map((l) => ({
    url: l.url,
    title: l.title,
    autoOpen: Boolean(l.autoOpen),
    openMode: normalizeOpenMode(l.openMode)
  }));
}

export function canonicalizeIntervalAttachments(rawAttachments) {
  return normalizeIntervalAttachments(rawAttachments).map((a) => ({
    name: a.name,
    mimeType: a.mimeType,
    dataUrl: a.dataUrl,
    autoOpen: Boolean(a.autoOpen)
  }));
}

export function resolveAttachmentPreviewKind(att) {
  if (!att) return 'download';
  const mime = (att.mimeType || '').toLowerCase();
  const name = (att.name || '').toLowerCase();
  if (mime.startsWith('image/') && !mime.includes('svg')) return 'image';
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    /\.(txt|md|csv|json|log)$/.test(name)
  ) {
    return 'text';
  }
  return 'download';
}

export function decodeTextDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return '';
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return '';
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  try {
    if (header.includes(';base64')) {
      const bin = atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
    return decodeURIComponent(body);
  } catch {
    return '';
  }
}

export function readFileAsAttachment(file, options = {}) {
  const maxBytes = options.maxSizeBytes || MAX_ATTACHMENT_BYTES;
  return new Promise((resolve, reject) => {
    if (!file) {
      return reject(new Error('No file selected.'));
    }
    if (file.size > maxBytes) {
      return reject(new Error(`File "${file.name}" exceeds the ${Math.round(maxBytes / 1024)} KB limit.`));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.onload = (e) => {
      const dataUrl = typeof e.target?.result === 'string' ? e.target.result : '';
      if (!dataUrl.startsWith('data:')) {
        return reject(new Error(`Could not encode "${file.name}".`));
      }
      resolve({
        id: createMediaId(),
        name: file.name || 'file',
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size || 0,
        dataUrl,
        autoOpen: false
      });
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Opens an external http(s) link in a single reusable floating popup window ("jsc_media_window").
 * If window.open succeeds, strips win.opener while retaining the reference so callers
 * can focus or close it on subsequent interval changes.
 */
export function openFloatingMediaWindow(rawUrl, existingWin = null) {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) {
    return { opened: false, win: existingWin || null, reason: 'invalid_url' };
  }
  if (typeof window === 'undefined' || typeof window.open !== 'function') {
    return { opened: false, win: existingWin || null, reason: 'unavailable' };
  }

  let win = null;
  try {
    win = window.open(
      safeUrl,
      'jsc_media_window',
      'width=1020,height=760,resizable=yes,scrollbars=yes'
    );
  } catch {
    win = null;
  }

  if (!win || win.closed) {
    return { opened: false, win: null, reason: 'blocked' };
  }

  try {
    win.opener = null;
  } catch {
    // Cross-origin restriction on opener assignment is harmless
  }
  try {
    if (typeof win.focus === 'function') win.focus();
  } catch {
    // Ignore focus denial
  }

  return { opened: true, win, reason: null };
}

/**
 * Returns the first media resource configured to open automatically when an interval starts.
 */
export function getAutoOpenMediaItem(interval) {
  if (!interval) return null;
  const links = normalizeIntervalLinks(interval.links);
  const autoLink = links.find((l) => l.autoOpen);
  if (autoLink) {
    return { kind: 'link', item: autoLink };
  }
  const attachments = normalizeIntervalAttachments(interval.attachments);
  const autoAtt = attachments.find((a) => a.autoOpen);
  if (autoAtt) {
    return { kind: 'attachment', item: autoAtt };
  }
  return null;
}

