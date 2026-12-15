/**
 * Extensible per-interval workout tools registry and normalization utilities.
 * Currently supports 'metronome' and keeps schemas normalized across builders,
 * templates, sync, exports, and execution.
 */

export const TOOL_TYPES = {
  METRONOME: 'metronome'
};

export const METRONOME_SOUNDS = ['woodblock', 'click', 'beep', 'soft'];

export const METRONOME_PRESETS = [
  { id: 'tempo_60', defaultLabel: 'Tempo 60', bpm: 60, beatsPerBar: 1, sound: 'soft', accentFirst: false },
  { id: 'rope_120', defaultLabel: '120 BPM', bpm: 120, beatsPerBar: 4, sound: 'woodblock', accentFirst: true },
  { id: 'run_180', defaultLabel: '180 SPM', bpm: 180, beatsPerBar: 2, sound: 'click', accentFirst: true }
];

const createToolId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'tool_' + Math.random().toString(36).slice(2, 11);

export function clampBpm(bpm) {
  const num = Math.round(Number(bpm));
  if (!Number.isFinite(num)) return 120;
  return Math.max(30, Math.min(260, num));
}

export function clampBeatsPerBar(beats) {
  const num = Math.round(Number(beats));
  if (!Number.isFinite(num)) return 4;
  return Math.max(1, Math.min(12, num));
}

export function normalizeMetronomeConfig(raw = {}) {
  const sound = METRONOME_SOUNDS.includes(raw.sound) ? raw.sound : 'woodblock';
  const rawVol = Number(raw.volume);
  const volume = Number.isFinite(rawVol) ? Math.max(0.05, Math.min(1, rawVol)) : 0.75;

  return {
    bpm: clampBpm(raw.bpm ?? 120),
    beatsPerBar: clampBeatsPerBar(raw.beatsPerBar ?? 4),
    sound,
    accentFirst: raw.accentFirst !== undefined ? Boolean(raw.accentFirst) : true,
    volume: Number(volume.toFixed(2))
  };
}

export function createDefaultTool(type = TOOL_TYPES.METRONOME, configOverrides = {}) {
  if (type === TOOL_TYPES.METRONOME) {
    return {
      id: createToolId(),
      type: TOOL_TYPES.METRONOME,
      enabled: true,
      config: normalizeMetronomeConfig(configOverrides)
    };
  }
  return {
    id: createToolId(),
    type,
    enabled: true,
    config: { ...configOverrides }
  };
}

export function normalizeIntervalTools(rawTools) {
  if (!Array.isArray(rawTools) || rawTools.length === 0) return [];

  const normalized = [];
  for (const tool of rawTools) {
    if (!tool || typeof tool !== 'object' || !tool.type) continue;
    if (tool.type === TOOL_TYPES.METRONOME) {
      normalized.push({
        id: tool.id || createToolId(),
        type: TOOL_TYPES.METRONOME,
        enabled: tool.enabled !== false,
        config: normalizeMetronomeConfig(tool.config || {})
      });
    } else {
      normalized.push({
        id: tool.id || createToolId(),
        type: String(tool.type),
        enabled: tool.enabled !== false,
        config: tool.config && typeof tool.config === 'object' ? { ...tool.config } : {}
      });
    }
  }
  return normalized;
}

export function canonicalizeIntervalTools(rawTools) {
  return normalizeIntervalTools(rawTools).map((tool) => ({
    type: tool.type,
    enabled: Boolean(tool.enabled),
    config:
      tool.type === TOOL_TYPES.METRONOME
        ? normalizeMetronomeConfig(tool.config)
        : tool.config
  }));
}

export function cloneIntervalToolsFreshIds(rawTools) {
  return normalizeIntervalTools(rawTools).map((tool) => ({
    ...tool,
    id: createToolId(),
    config: { ...tool.config }
  }));
}

export function getActiveMetronomeTool(interval) {
  if (!interval || !Array.isArray(interval.tools)) return null;
  const found = interval.tools.find(
    (t) => t && t.type === TOOL_TYPES.METRONOME && t.enabled !== false
  );
  if (!found) return null;
  return {
    ...found,
    config: normalizeMetronomeConfig(found.config || {})
  };
}

export function getPrimaryMetronomeTool(interval) {
  if (!interval || !Array.isArray(interval.tools)) return null;
  const found = interval.tools.find((t) => t && t.type === TOOL_TYPES.METRONOME);
  if (!found) return null;
  return {
    ...found,
    enabled: found.enabled !== false,
    config: normalizeMetronomeConfig(found.config || {})
  };
}

