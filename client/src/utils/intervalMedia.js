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

const UNSAFE_DATA_MIME_RE = /^(?:text\/html|application\/xhtml\+xml|image\/svg\+xml|application\/javascript|text\/javascript|application\/x-javascript|text\/xml|application\/xml)$/i;
const SAFE_DATA_URI_RE = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+)(?:;[a-z0-9.=+-]+)*(;base64)?,/i;

/**
 * Extracts and validates the real MIME type inside a data: URI to block active content
 * smuggling (e.g. data:text/html or data:image/svg+xml disguised as .pdf).
 */
export function extractDataUrlMime(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const m = SAFE_DATA_URI_RE.exec(dataUrl.trim());
  return m ? m[1].toLowerCase() : null;
}

export function isSafeAttachmentDataUrl(dataUrl) {
  const mime = extractDataUrlMime(dataUrl);
  if (!mime) return false;
  if (UNSAFE_DATA_MIME_RE.test(mime)) return false;
  if (mime === 'application/pdf' || mime === 'application/json' || mime === 'application/octet-stream') return true;
  if (/^image\/(?:png|jpeg|jpg|webp|gif)$/.test(mime)) return true;
  if (mime.startsWith('audio/') || mime.startsWith('video/')) return true;
  if (mime === 'text/plain' || mime === 'text/csv' || mime === 'text/markdown') return true;
  return false;
}

export function normalizeIntervalAttachments(rawAttachments) {
  if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) return [];
  const clean = [];
  for (const att of rawAttachments) {
    if (!att || typeof att !== 'object') continue;
    const dataUrl = typeof att.dataUrl === 'string' ? att.dataUrl.trim() : '';
    if (!isSafeAttachmentDataUrl(dataUrl)) continue;
    const realMime = extractDataUrlMime(dataUrl) || 'application/octet-stream';
    clean.push({
      id: att.id || createMediaId(),
      name: (typeof att.name === 'string' && att.name.trim() ? att.name.trim() : 'attachment').slice(0, 120),
      mimeType: realMime,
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
  // Security best practice: trust the actual data: URI MIME, never just filename/claimed mimeType
  const realMime = extractDataUrlMime(att.dataUrl || '');
  if (!realMime || UNSAFE_DATA_MIME_RE.test(realMime)) return 'download';
  const name = (att.name || '').toLowerCase();
  if (/^image\/(?:png|jpeg|jpg|webp|gif)$/.test(realMime)) return 'image';
  if (realMime === 'application/pdf') return 'pdf';
  if (realMime.startsWith('video/')) return 'video';
  if (realMime.startsWith('audio/')) return 'audio';
  if (
    realMime === 'text/plain' ||
    realMime === 'text/csv' ||
    realMime === 'text/markdown' ||
    realMime === 'application/json' ||
    (realMime === 'application/octet-stream' && /\.(txt|md|csv|json|log)$/.test(name))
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
      if (!isSafeAttachmentDataUrl(dataUrl)) {
        return reject(new Error(`Unsupported or unsafe file type for "${file.name}".`));
      }
      const realMime = extractDataUrlMime(dataUrl) || file.type || 'application/octet-stream';
      resolve({
        id: createMediaId(),
        name: file.name || 'file',
        mimeType: realMime,
        sizeBytes: file.size || 0,
        dataUrl,
        autoOpen: false
      });
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Safely closes an external media tab/window previously opened by JSCTrainer.
 */
export function closeFloatingMediaWindow(win) {
  if (!win) return false;
  try {
    if (!win.closed && typeof win.close === 'function') {
      win.close();
      return true;
    }
  } catch {
    // Ignore cross-origin close restrictions (e.g. strict COOP)
  }
  return false;
}

/**
 * Opens an external http(s) link in a single reusable browser tab ("jsc_media_window").
 * Retains script ownership (does NOT clear win.opener) so JSCTrainer can navigate
 * the same tab or close it automatically when switching intervals.
 */
export function openFloatingMediaWindow(rawUrl, existingWin = null, options = {}) {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) {
    return { opened: false, win: existingWin || null, reason: 'invalid_url' };
  }
  if (typeof window === 'undefined' || typeof window.open !== 'function') {
    return { opened: false, win: existingWin || null, reason: 'unavailable' };
  }

  let features;
  if (options.asPopup) {
    const width = Math.max(480, Math.round(Number(options.width) || 1220));
    const height = Math.max(400, Math.round(Number(options.height) || 840));
    features = `width=${width},height=${height},resizable=yes,scrollbars=yes`;
  }

  let win = null;
  try {
    win = features
      ? window.open(safeUrl, 'jsc_media_window', features)
      : window.open(safeUrl, 'jsc_media_window');
  } catch {
    win = null;
  }

  if (!win || win.closed) {
    return { opened: false, win: null, reason: 'blocked' };
  }

  // If the browser opened a new window instead of reusing existingWin, close the old one cleanly
  if (existingWin && existingWin !== win) {
    closeFloatingMediaWindow(existingWin);
  }

  try {
    if (typeof win.focus === 'function') win.focus();
  } catch {
    // Ignore focus denial
  }

  return { opened: true, win, reason: null };
}

const EMBED_CACHE_KEY = 'jsc_embed_cache_v1';
const EMBED_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const embedMemoryCache = new Map();
const inflightEmbedChecks = new Map();

function readStorageEmbedCache() {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(EMBED_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStorageEmbedCache(cacheObj) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(EMBED_CACHE_KEY, JSON.stringify(cacheObj));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearEmbeddabilityCache() {
  embedMemoryCache.clear();
  inflightEmbedChecks.clear();
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(EMBED_CACHE_KEY);
    } catch {
      // ignore
    }
  }
}

export function getCachedEmbeddability(rawUrl, now = Date.now()) {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return null;

  let entry = embedMemoryCache.get(safeUrl);
  if (!entry) {
    const stored = readStorageEmbedCache();
    if (stored[safeUrl]) {
      entry = stored[safeUrl];
      embedMemoryCache.set(safeUrl, entry);
    }
  }

  if (!entry || typeof entry.embeddable !== 'boolean') return null;
  if (now - (Number(entry.checkedAt) || 0) > EMBED_CACHE_TTL_MS) {
    embedMemoryCache.delete(safeUrl);
    return null;
  }
  return {
    embeddable: entry.embeddable,
    reason: entry.reason || 'cached',
    checkedAt: entry.checkedAt
  };
}

export function setCachedEmbeddability(rawUrl, result, now = Date.now()) {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl || !result || typeof result.embeddable !== 'boolean') return null;
  if (result.reason === 'probe_unavailable') return null;

  const entry = {
    embeddable: Boolean(result.embeddable),
    reason: String(result.reason || (result.embeddable ? 'ok' : 'blocked')),
    checkedAt: now
  };
  embedMemoryCache.set(safeUrl, entry);

  const stored = readStorageEmbedCache();
  stored[safeUrl] = entry;
  // Cap localStorage footprint to newest 100 entries
  const keys = Object.keys(stored);
  if (keys.length > 100) {
    keys
      .sort((a, b) => (stored[a]?.checkedAt || 0) - (stored[b]?.checkedAt || 0))
      .slice(0, keys.length - 100)
      .forEach((k) => delete stored[k]);
  }
  writeStorageEmbedCache(stored);
  return entry;
}

export function isUrlKnownNonEmbeddable(rawUrl, now = Date.now()) {
  const cached = getCachedEmbeddability(rawUrl, now);
  return Boolean(cached && cached.embeddable === false);
}

export function shouldAutoOpenInPopup(link, now = Date.now()) {
  if (!link || !link.url) return false;
  if (normalizeOpenMode(link.openMode) === OPEN_MODES.POPUP) return true;
  return isUrlKnownNonEmbeddable(link.url, now);
}

/**
 * Queries the backend preflight endpoint (or cache) to verify whether an external webpage
 * permits iframe embedding (`X-Frame-Options` / `CSP frame-ancestors`).
 */
export async function checkUrlEmbeddability(rawUrl, options = {}) {
  const embed = resolveEmbedInfo(rawUrl);
  if (!embed.valid) {
    return { checked: false, embeddable: false, reason: 'invalid_url' };
  }
  if (embed.kind !== 'webpage') {
    return { checked: true, embeddable: true, reason: 'native_embed' };
  }

  const now = options.now ?? Date.now();
  if (!options.forceRefresh) {
    const cached = getCachedEmbeddability(embed.embedUrl, now);
    if (cached) {
      return { checked: true, ...cached, cached: true };
    }
  }

  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) {
    return { checked: false, embeddable: null, reason: 'unavailable' };
  }

  if (inflightEmbedChecks.has(embed.embedUrl)) {
    return inflightEmbedChecks.get(embed.embedUrl);
  }

  const promise = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4500) : null;
    try {
      const encoded = encodeURIComponent(embed.embedUrl);
      let authToken = options.authToken || '';
      if (!authToken && typeof localStorage !== 'undefined') {
        try {
          const rawSess = localStorage.getItem('rt_auth_session');
          if (rawSess) authToken = JSON.parse(rawSess)?.token || '';
        } catch {
          // ignore
        }
      }
      const headers = { Accept: 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const opts = {
        method: 'GET',
        headers,
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {})
      };
      let res = await fetchImpl(`/api/share?action=checkEmbed&url=${encoded}`, opts);
      if (res && res.status === 404) {
        res = await fetchImpl(`/api/share.ashx?action=checkEmbed&url=${encoded}`, opts);
      }
      if (!res || !res.ok) {
        return { checked: false, embeddable: null, reason: 'unavailable' };
      }
      const data = await res.json().catch(() => null);
      if (!data || !data.success || typeof data.embeddable !== 'boolean') {
        return { checked: false, embeddable: null, reason: 'unavailable' };
      }
      if (data.reason === 'probe_unavailable') {
        return { checked: false, embeddable: null, reason: 'probe_unavailable' };
      }
      const entry = setCachedEmbeddability(embed.embedUrl, data, now);
      return {
        checked: true,
        embeddable: entry ? entry.embeddable : Boolean(data.embeddable),
        reason: data.reason || 'ok',
        statusCode: data.statusCode
      };
    } catch {
      return { checked: false, embeddable: null, reason: 'unavailable' };
    } finally {
      if (timer) clearTimeout(timer);
      inflightEmbedChecks.delete(embed.embedUrl);
    }
  })();

  inflightEmbedChecks.set(embed.embedUrl, promise);
  return promise;
}

export function collectWebpageUrlsFromTree(items, outSet = new Set()) {
  if (!Array.isArray(items)) return outSet;
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if (Array.isArray(item.links)) {
      for (const lnk of item.links) {
        if (!lnk || normalizeOpenMode(lnk.openMode) === OPEN_MODES.POPUP) continue;
        const embed = resolveEmbedInfo(lnk.url);
        if (embed.valid && embed.kind === 'webpage') {
          outSet.add(embed.embedUrl);
        }
      }
    }
    if (Array.isArray(item.items)) {
      collectWebpageUrlsFromTree(item.items, outSet);
    }
  }
  return outSet;
}

export function prefetchEmbeddabilityForItems(items, options = {}) {
  const urls = [...collectWebpageUrlsFromTree(items)]
    .filter((u) => !getCachedEmbeddability(u))
    .slice(0, 8);
  if (urls.length === 0) return Promise.resolve([]);
  return Promise.allSettled(urls.map((u) => checkUrlEmbeddability(u, options)));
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

