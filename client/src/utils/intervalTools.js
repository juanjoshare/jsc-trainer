/**
 * Extensible per-interval workout tools registry, normalization, and pure runtime helpers.
 * Supports:
 * - metronome: lookahead BPM & bar accent click
 * - periodic_cue: regular interval splits and/or 50% midpoint ("switch side") cue
 * - tempo_pacer: 4-phase strength tempo cycles (eccentric-hold-concentric-hold)
 * - breathing_pacer: 4-phase guided breathing cycles (inhale-hold-exhale-hold)
 * - reaction_cue: randomized combat/agility reaction stimuli
 * - rep_counter: live rounds/reps counter during an interval
 */

export const TOOL_TYPES = {
  METRONOME: 'metronome',
  PERIODIC_CUE: 'periodic_cue',
  TEMPO_PACER: 'tempo_pacer',
  BREATHING_PACER: 'breathing_pacer',
  REACTION_CUE: 'reaction_cue',
  REP_COUNTER: 'rep_counter',
  TABLATURE: 'tablature'
};

export const ALL_TOOL_TYPE_LIST = [
  TOOL_TYPES.METRONOME,
  TOOL_TYPES.PERIODIC_CUE,
  TOOL_TYPES.TEMPO_PACER,
  TOOL_TYPES.BREATHING_PACER,
  TOOL_TYPES.REACTION_CUE,
  TOOL_TYPES.REP_COUNTER,
  TOOL_TYPES.TABLATURE
];

export const METRONOME_SOUNDS = ['woodblock', 'click', 'beep', 'soft'];
export const CUE_SOUNDS = ['chime', 'bell', 'soft', 'whistle'];
export const PHASE_SOUNDS = ['soft', 'chime', 'woodblock', 'click'];
export const REACTION_SOUNDS = ['whistle', 'bell', 'soft', 'chime'];

export const METRONOME_PRESETS = [
  { id: 'tempo_60', defaultLabel: 'Tempo 60', bpm: 60, beatsPerBar: 1, sound: 'soft', accentFirst: false },
  { id: 'rope_120', defaultLabel: '120 BPM', bpm: 120, beatsPerBar: 4, sound: 'woodblock', accentFirst: true },
  { id: 'run_180', defaultLabel: '180 SPM', bpm: 180, beatsPerBar: 2, sound: 'click', accentFirst: true }
];

export const TEMPO_PRESETS = [
  { id: '3-1-2-0', label: '3-1-2-0', phases: [3, 1, 2, 0] },
  { id: '4-0-1-0', label: '4-0-1-0', phases: [4, 0, 1, 0] },
  { id: '2-2-2-0', label: '2-2-2-0', phases: [2, 2, 2, 0] }
];

export const BREATHING_PRESETS = [
  { id: 'box', label: '4-4-4-4', phases: [4, 4, 4, 4] },
  { id: 'relax', label: '4-7-8-0', phases: [4, 7, 8, 0] },
  { id: 'recover', label: '4-0-6-0', phases: [4, 0, 6, 0] }
];

export const TABLATURE_PRESETS = [
  {
    id: 'chromatic_1234',
    defaultLabel: 'Chromatic 1-2-3-4',
    alphaTex: '\\title "Chromatic 1-2-3-4" \\tempo 90 . 1.6.8 2.6.8 3.6.8 4.6.8 1.5.8 2.5.8 3.5.8 4.5.8 | 1.4.8 2.4.8 3.4.8 4.4.8 1.3.8 2.3.8 3.3.8 4.3.8'
  },
  {
    id: 'pentatonic_am',
    defaultLabel: 'A Minor Pentatonic',
    alphaTex: '\\title "A Minor Pentatonic" \\tempo 100 . 5.6.8 8.6.8 5.5.8 7.5.8 5.4.8 7.4.8 5.3.8 7.3.8 | 5.2.8 8.2.8 5.1.8 8.1.8 8.1.8 5.1.8 8.2.8 5.2.8'
  },
  {
    id: 'power_chords',
    defaultLabel: 'Power Chord Groove',
    alphaTex: '\\title "Power Chord Groove" \\tempo 110 . (5.6 7.5).4 (5.6 7.5).8 (5.6 7.5).8 (3.6 5.5).4 (3.6 5.5).4 | (1.6 3.5).4 (1.6 3.5).8 (1.6 3.5).8 (3.6 5.5).2'
  }
];

const createToolId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'tool_' + Math.random().toString(36).slice(2, 11);

export function clampInt(val, min, max, fallback) {
  const num = Math.round(Number(val));
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function clampBpm(bpm) {
  return clampInt(bpm, 30, 260, 120);
}

export function clampBeatsPerBar(beats) {
  return clampInt(beats, 1, 12, 4);
}

export function normalizeMetronomeConfig(raw = {}) {
  const sound = METRONOME_SOUNDS.includes(raw.sound) ? raw.sound : 'woodblock';
  const rawVol = Number(raw.volume);
  const volume = Number.isFinite(rawVol) ? Math.max(0.05, Math.min(1, rawVol)) : 0.75;
  const rampBpmPerRound = clampInt(raw.rampBpmPerRound ?? 0, -30, 30, 0);
  const rampMaxBpm = clampBpm(raw.rampMaxBpm ?? 220);

  return {
    bpm: clampBpm(raw.bpm ?? 120),
    beatsPerBar: clampBeatsPerBar(raw.beatsPerBar ?? 4),
    sound,
    accentFirst: raw.accentFirst !== undefined ? Boolean(raw.accentFirst) : true,
    volume: Number(volume.toFixed(2)),
    rampBpmPerRound,
    rampMaxBpm
  };
}

/**
 * Computes effective metronome BPM for a given 1-based section repetition round,
 * applying optional per-round auto-ramp clamped to [30, 260] and rampMaxBpm.
 */
export function computeRoundMetronomeBpm(rawConfig = {}, roundIndex = 1) {
  const cfg = normalizeMetronomeConfig(rawConfig);
  const round = Math.max(1, parseInt(roundIndex, 10) || 1);
  if (!cfg.rampBpmPerRound || round <= 1) {
    return cfg.bpm;
  }
  const stepped = cfg.bpm + cfg.rampBpmPerRound * (round - 1);
  if (cfg.rampBpmPerRound > 0) {
    const cap = Math.max(cfg.bpm, cfg.rampMaxBpm);
    return clampBpm(Math.min(cap, stepped));
  }
  const floor = Math.min(cfg.bpm, cfg.rampMaxBpm);
  return clampBpm(Math.max(floor, stepped));
}

export function normalizePeriodicCueConfig(raw = {}) {
  const rawInterval = Number(raw.intervalSec);
  const intervalSec =
    rawInterval === 0 ? 0 : clampInt(Number.isFinite(rawInterval) ? rawInterval : 30, 5, 600, 30);
  const cueMode = ['sound', 'voice', 'both'].includes(raw.cueMode) ? raw.cueMode : 'both';
  const sound = CUE_SOUNDS.includes(raw.sound) ? raw.sound : 'chime';

  return {
    intervalSec,
    midpointEnabled: raw.midpointEnabled !== undefined ? Boolean(raw.midpointEnabled) : true,
    midpointLabel: typeof raw.midpointLabel === 'string' ? raw.midpointLabel.trim().slice(0, 60) : '',
    cueMode,
    sound
  };
}

export function normalizePhasePacerConfig(raw = {}, fallbackPhases = [3, 1, 2, 0]) {
  const rawPhases = Array.isArray(raw.phases) ? raw.phases : fallbackPhases;
  const phases = [0, 1, 2, 3].map((idx) =>
    clampInt(rawPhases[idx] ?? fallbackPhases[idx] ?? 0, 0, 30, fallbackPhases[idx] ?? 0)
  );
  if (phases.every((p) => p === 0)) {
    phases[0] = 2;
    phases[2] = 2;
  }
  const cueMode = ['sound', 'voice', 'visual', 'both'].includes(raw.cueMode) ? raw.cueMode : 'sound';
  const sound = PHASE_SOUNDS.includes(raw.sound) ? raw.sound : 'soft';

  return {
    phases,
    cueMode,
    sound
  };
}

export function normalizeReactionCueConfig(raw = {}) {
  const minSec = clampInt(raw.minSec ?? 2, 1, 30, 2);
  const maxSec = Math.max(minSec, clampInt(raw.maxSec ?? 5, 1, 60, 5));
  const cueMode = ['sound', 'voice', 'visual', 'both'].includes(raw.cueMode) ? raw.cueMode : 'both';
  const sound = REACTION_SOUNDS.includes(raw.sound) ? raw.sound : 'whistle';

  return {
    minSec,
    maxSec,
    commands:
      typeof raw.commands === 'string'
        ? raw.commands.slice(0, 200)
        : 'Jab, Cross, Hook, Slip',
    cueMode,
    sound
  };
}

export function normalizeRepCounterConfig(raw = {}) {
  const step = [1, 5, 10].includes(Number(raw.step)) ? Number(raw.step) : 1;
  const target = clampInt(raw.target ?? 0, 0, 9999, 0);
  const unitLabel =
    typeof raw.unitLabel === 'string' && raw.unitLabel.trim()
      ? raw.unitLabel.trim().slice(0, 24)
      : 'Rounds';

  return {
    unitLabel,
    step,
    target
  };
}

export function normalizeTablatureConfig(raw = {}) {
  const sourceType = raw.sourceType === 'file' ? 'file' : 'alphatex';
  const fileName = typeof raw.fileName === 'string' ? raw.fileName.trim().slice(0, 120) : '';
  const rawDataUrl = typeof raw.fileDataUrl === 'string' ? raw.fileDataUrl : '';
  const fileDataUrl = rawDataUrl.startsWith('data:') ? rawDataUrl : '';
  const alphaTex = typeof raw.alphaTex === 'string' ? raw.alphaTex.slice(0, 20000) : '';
  const trackIndex = clampInt(raw.trackIndex ?? 0, 0, 64, 0);
  const rawSpeed = Number(raw.playbackSpeed);
  const playbackSpeed = Number.isFinite(rawSpeed)
    ? Number(Math.max(0.25, Math.min(2.0, rawSpeed)).toFixed(2))
    : 1.0;
  const rawZoom = Number(raw.zoom);
  const zoom = Number.isFinite(rawZoom)
    ? Number(Math.max(0.6, Math.min(1.6, rawZoom)).toFixed(2))
    : 1.0;

  return {
    sourceType,
    fileName,
    fileDataUrl,
    alphaTex,
    trackIndex,
    playbackSpeed,
    loop: raw.loop !== undefined ? Boolean(raw.loop) : true,
    audioEnabled: raw.audioEnabled !== undefined ? Boolean(raw.audioEnabled) : true,
    syncWithPlayback: raw.syncWithPlayback !== undefined ? Boolean(raw.syncWithPlayback) : true,
    zoom
  };
}

const CONFIG_NORMALIZERS = {
  [TOOL_TYPES.METRONOME]: (raw) => normalizeMetronomeConfig(raw),
  [TOOL_TYPES.PERIODIC_CUE]: (raw) => normalizePeriodicCueConfig(raw),
  [TOOL_TYPES.TEMPO_PACER]: (raw) => normalizePhasePacerConfig(raw, [3, 1, 2, 0]),
  [TOOL_TYPES.BREATHING_PACER]: (raw) => normalizePhasePacerConfig(raw, [4, 4, 4, 4]),
  [TOOL_TYPES.REACTION_CUE]: (raw) => normalizeReactionCueConfig(raw),
  [TOOL_TYPES.REP_COUNTER]: (raw) => normalizeRepCounterConfig(raw),
  [TOOL_TYPES.TABLATURE]: (raw) => normalizeTablatureConfig(raw)
};

export function normalizeToolConfig(type, rawConfig = {}) {
  const normalizer = CONFIG_NORMALIZERS[type];
  if (normalizer) return normalizer(rawConfig);
  return rawConfig && typeof rawConfig === 'object' ? { ...rawConfig } : {};
}

export function createDefaultTool(type = TOOL_TYPES.METRONOME, configOverrides = {}) {
  return {
    id: createToolId(),
    type,
    enabled: true,
    config: normalizeToolConfig(type, configOverrides)
  };
}

export function normalizeIntervalTools(rawTools) {
  if (!Array.isArray(rawTools) || rawTools.length === 0) return [];

  const normalized = [];
  for (const tool of rawTools) {
    if (!tool || typeof tool !== 'object' || !tool.type) continue;
    const type = String(tool.type);
    normalized.push({
      id: tool.id || createToolId(),
      type,
      enabled: tool.enabled !== false,
      config: normalizeToolConfig(type, tool.config || {})
    });
  }
  return normalized;
}

export function canonicalizeIntervalTools(rawTools) {
  return normalizeIntervalTools(rawTools).map((tool) => ({
    type: tool.type,
    enabled: Boolean(tool.enabled),
    config: normalizeToolConfig(tool.type, tool.config)
  }));
}

export function cloneIntervalToolsFreshIds(rawTools) {
  return normalizeIntervalTools(rawTools).map((tool) => ({
    ...tool,
    id: createToolId(),
    config: Array.isArray(tool.config?.phases)
      ? { ...tool.config, phases: [...tool.config.phases] }
      : { ...tool.config }
  }));
}

export function getToolByType(interval, type, { activeOnly = true } = {}) {
  if (!interval || !Array.isArray(interval.tools)) return null;
  const found = interval.tools.find(
    (t) => t && t.type === type && (!activeOnly || t.enabled !== false)
  );
  if (!found) return null;
  return {
    ...found,
    enabled: found.enabled !== false,
    config: normalizeToolConfig(type, found.config || {})
  };
}

export function getActiveMetronomeTool(interval) {
  return getToolByType(interval, TOOL_TYPES.METRONOME, { activeOnly: true });
}

export function getPrimaryMetronomeTool(interval) {
  return getToolByType(interval, TOOL_TYPES.METRONOME, { activeOnly: false });
}

/**
 * Computes compact UI badge descriptors for all configured tools on an interval.
 */
export function getIntervalToolBadges(interval) {
  const tools = normalizeIntervalTools(interval?.tools);
  return tools.map((tool) => {
    const cfg = tool.config;
    switch (tool.type) {
      case TOOL_TYPES.METRONOME: {
        const rampSuffix = cfg.rampBpmPerRound
          ? ` (${cfg.rampBpmPerRound > 0 ? '+' : ''}${cfg.rampBpmPerRound}/r)`
          : '';
        return {
          key: tool.id,
          type: tool.type,
          icon: '🥁',
          text: `${cfg.bpm} BPM${rampSuffix}`,
          color: '#2dd4bf',
          enabled: tool.enabled
        };
      }
      case TOOL_TYPES.PERIODIC_CUE: {
        const parts = [];
        if (cfg.intervalSec > 0) parts.push(`${cfg.intervalSec}s`);
        if (cfg.midpointEnabled) parts.push('50%');
        return {
          key: tool.id,
          type: tool.type,
          icon: '🔔',
          text: parts.join(' · ') || 'Cue',
          color: '#fbbf24',
          enabled: tool.enabled
        };
      }
      case TOOL_TYPES.TEMPO_PACER:
        return {
          key: tool.id,
          type: tool.type,
          icon: '🏋️',
          text: cfg.phases.join('-'),
          color: '#a78bfa',
          enabled: tool.enabled
        };
      case TOOL_TYPES.BREATHING_PACER:
        return {
          key: tool.id,
          type: tool.type,
          icon: '🌬️',
          text: cfg.phases.join('-'),
          color: '#38bdf8',
          enabled: tool.enabled
        };
      case TOOL_TYPES.REACTION_CUE:
        return {
          key: tool.id,
          type: tool.type,
          icon: '⚡',
          text: `${cfg.minSec}-${cfg.maxSec}s`,
          color: '#f472b6',
          enabled: tool.enabled
        };
      case TOOL_TYPES.REP_COUNTER:
        return {
          key: tool.id,
          type: tool.type,
          icon: '🔢',
          text: cfg.target > 0 ? `${cfg.target} ${cfg.unitLabel}` : cfg.unitLabel,
          color: '#43e97b',
          enabled: tool.enabled
        };
      case TOOL_TYPES.TABLATURE: {
        const speedPct = Math.round((cfg.playbackSpeed || 1) * 100);
        const label = cfg.sourceType === 'file' && cfg.fileName ? cfg.fileName : 'AlphaTex';
        const shortLabel = label.length > 18 ? `${label.slice(0, 16)}…` : label;
        return {
          key: tool.id,
          type: tool.type,
          icon: '🎸',
          text: speedPct !== 100 ? `${shortLabel} · ${speedPct}%` : shortLabel,
          color: '#f59e0b',
          enabled: tool.enabled
        };
      }
      default:
        return {
          key: tool.id,
          type: tool.type,
          icon: '🛠️',
          text: tool.type,
          color: 'var(--text-2)',
          enabled: tool.enabled
        };
    }
  });
}

/**
 * Pure runtime helper for periodic_cue: computes checkpoints crossed in (prevElapsedMs, nextElapsedMs].
 */
export function getPeriodicCueEvents(prevElapsedMs, nextElapsedMs, totalDurationSec, rawConfig = {}) {
  const cfg = normalizePeriodicCueConfig(rawConfig);
  const totalMs = Math.max(0, Number(totalDurationSec) || 0) * 1000;
  if (totalMs <= 0 || nextElapsedMs <= prevElapsedMs) return [];

  const events = [];
  const midpointMs = cfg.midpointEnabled && totalDurationSec >= 6 ? Math.round(totalMs / 2) : null;

  if (midpointMs !== null && prevElapsedMs < midpointMs && nextElapsedMs >= midpointMs) {
    events.push({
      kind: 'midpoint',
      elapsedMs: midpointMs,
      label: cfg.midpointLabel || ''
    });
  }

  if (cfg.intervalSec > 0) {
    const stepMs = cfg.intervalSec * 1000;
    const firstK = Math.max(1, Math.floor(prevElapsedMs / stepMs) + 1);
    const lastK = Math.floor(nextElapsedMs / stepMs);
    for (let k = firstK; k <= lastK; k++) {
      const checkpointMs = k * stepMs;
      // Do not fire beyond the very end of the interval (end already triggers interval_change)
      if (checkpointMs >= totalMs - 250) break;
      // Avoid double firing right on top of the midpoint cue
      if (midpointMs !== null && Math.abs(checkpointMs - midpointMs) < 500) continue;
      events.push({
        kind: 'interval',
        elapsedMs: checkpointMs,
        stepSec: k * cfg.intervalSec
      });
    }
  }

  return events.sort((a, b) => a.elapsedMs - b.elapsedMs);
}

/**
 * Pure runtime helper for tempo_pacer and breathing_pacer.
 * Computes the active phase (0..3), cycle number, and progress at `elapsedMs`.
 */
export function computePhaseState(rawPhases = [4, 4, 4, 4], elapsedMs = 0) {
  const safePhases = [0, 1, 2, 3].map((i) => clampInt(rawPhases[i] ?? 0, 0, 30, 0));
  const segments = [];
  let acc = 0;

  for (let i = 0; i < 4; i++) {
    const dur = safePhases[i];
    if (dur <= 0) continue;
    segments.push({ phaseIndex: i, durationSec: dur, startSec: acc, endSec: acc + dur });
    acc += dur;
  }

  if (segments.length === 0) {
    segments.push({ phaseIndex: 0, durationSec: 2, startSec: 0, endSec: 2 });
    acc = 2;
  }

  const elapsedSec = Math.max(0, Number(elapsedMs) || 0) / 1000;
  const cycleIndex = Math.floor(elapsedSec / acc) + 1;
  const posInCycleSec = elapsedSec % acc;

  let active = segments[0];
  for (const seg of segments) {
    if (posInCycleSec >= seg.startSec && posInCycleSec < seg.endSec) {
      active = seg;
      break;
    }
  }

  const phaseElapsedSec = Math.max(0, posInCycleSec - active.startSec);
  const phaseRemainingSec = Math.max(0, active.durationSec - phaseElapsedSec);
  const phaseProgress = Math.max(0, Math.min(1, phaseElapsedSec / active.durationSec));

  return {
    phaseIndex: active.phaseIndex,
    phaseDurationSec: active.durationSec,
    phaseElapsedSec,
    phaseRemainingSec,
    phaseProgress,
    cycleIndex,
    cycleSec: acc
  };
}

/**
 * Picks the next randomized delay (ms) and optional command for reaction_cue.
 */
export function pickNextReactionCue(rawConfig = {}, randomFn = Math.random) {
  const cfg = normalizeReactionCueConfig(rawConfig);
  const minMs = cfg.minSec * 1000;
  const maxMs = cfg.maxSec * 1000;
  const delayMs = Math.round(minMs + randomFn() * Math.max(0, maxMs - minMs));

  const list = (cfg.commands || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const command = list.length > 0 ? list[Math.floor(randomFn() * list.length)] : '';
  return { delayMs, command };
}
