/**
 * Pure utilities for Guitar Pro / MusicXML / AlphaTex tablature files used with @coderline/alphatab.
 */

export const MAX_TAB_FILE_BYTES = 750 * 1024; // 750 KB cap for fast localStorage & sync

export const ACCEPTED_TAB_EXTENSIONS = [
  '.gp',
  '.gp3',
  '.gp4',
  '.gp5',
  '.gpx',
  '.gp7',
  '.gp8',
  '.xml',
  '.musicxml',
  '.mxl',
  '.cap',
  '.tex'
];

export const ACCEPTED_TAB_INPUT_ATTR = ACCEPTED_TAB_EXTENSIONS.join(',');

export function isSupportedTabFileName(fileName) {
  if (typeof fileName !== 'string' || !fileName.trim()) return false;
  const lower = fileName.trim().toLowerCase();
  return ACCEPTED_TAB_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function decodeDataUrlToUint8Array(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  try {
    if (header.includes(';base64')) {
      const bin = atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes;
    }
    const decoded = decodeURIComponent(body);
    return new TextEncoder().encode(decoded);
  } catch {
    return null;
  }
}

export function hasPlayableTabSource(config) {
  if (!config || typeof config !== 'object') return false;
  if (config.sourceType === 'file') {
    return typeof config.fileDataUrl === 'string' && config.fileDataUrl.startsWith('data:');
  }
  return typeof config.alphaTex === 'string' && config.alphaTex.trim().length > 0;
}

export function readTabFileAsDataUrl(file, { maxSizeBytes = MAX_TAB_FILE_BYTES } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) {
      return reject(new Error('No file selected.'));
    }
    if (!isSupportedTabFileName(file.name)) {
      return reject(
        new Error(`Unsupported tablature format "${file.name}". Supported: Guitar Pro (.gp/.gp3-.gp8/.gpx), MusicXML (.xml/.musicxml/.mxl), or AlphaTex (.tex).`)
      );
    }
    if (file.size > maxSizeBytes) {
      return reject(
        new Error(`Tablature file "${file.name}" exceeds the ${Math.round(maxSizeBytes / 1024)} KB limit.`)
      );
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.onload = (e) => {
      const dataUrl = typeof e.target?.result === 'string' ? e.target.result : '';
      if (!dataUrl.startsWith('data:')) {
        return reject(new Error(`Could not encode "${file.name}".`));
      }
      resolve({
        fileName: file.name,
        fileDataUrl: dataUrl,
        sizeBytes: file.size || 0
      });
    };
    reader.readAsDataURL(file);
  });
}
