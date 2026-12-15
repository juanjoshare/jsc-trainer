import React, { useState, useEffect, useRef } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { createMetronomeScheduler, playSoundByKey } from '../sounds';
import {
  TOOL_TYPES,
  ALL_TOOL_TYPE_LIST,
  METRONOME_SOUNDS,
  METRONOME_PRESETS,
  TEMPO_PRESETS,
  BREATHING_PRESETS,
  CUE_SOUNDS,
  PHASE_SOUNDS,
  REACTION_SOUNDS,
  createDefaultTool,
  normalizeToolConfig,
  clampBpm,
  clampInt
} from '../utils/intervalTools';

const TOOL_CATALOG = {
  [TOOL_TYPES.METRONOME]: { icon: '🥁', labelKey: 'Tools.MetronomeName', defaultLabel: 'Metronome' },
  [TOOL_TYPES.PERIODIC_CUE]: { icon: '🔔', labelKey: 'Tools.PeriodicName', defaultLabel: 'Periodic Cues' },
  [TOOL_TYPES.TEMPO_PACER]: { icon: '🏋️', labelKey: 'Tools.TempoName', defaultLabel: 'Tempo Pacer' },
  [TOOL_TYPES.BREATHING_PACER]: { icon: '🌬️', labelKey: 'Tools.BreathingName', defaultLabel: 'Guided Breathing' },
  [TOOL_TYPES.REACTION_CUE]: { icon: '⚡', labelKey: 'Tools.ReactionName', defaultLabel: 'Reaction Cues' },
  [TOOL_TYPES.REP_COUNTER]: { icon: '🔢', labelKey: 'Tools.RepCounterName', defaultLabel: 'Rep / Round Counter' }
};

export default function IntervalToolsConfigurator({ tools = [], onChange }) {
  const { t } = useConfig();
  const [testingMetronome, setTestingMetronome] = useState(false);
  const [previewBeat, setPreviewBeat] = useState(0);
  const [bpmDraft, setBpmDraft] = useState(() => {
    const m = tools.find((x) => x.type === TOOL_TYPES.METRONOME);
    return m ? String(m.config.bpm) : '120';
  });
  const previewSchedulerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (previewSchedulerRef.current) {
        previewSchedulerRef.current.stop();
      }
    };
  }, []);

  const stopPreview = () => {
    if (previewSchedulerRef.current) {
      previewSchedulerRef.current.stop();
    }
    setTestingMetronome(false);
    setPreviewBeat(0);
  };

  const addedTypes = new Set(tools.map((tool) => tool.type));
  const availableToAdd = ALL_TOOL_TYPE_LIST.filter((type) => !addedTypes.has(type));

  const addTool = (type) => {
    if (addedTypes.has(type)) return;
    const def = createDefaultTool(type);
    if (type === TOOL_TYPES.METRONOME) {
      setBpmDraft(String(def.config.bpm));
    }
    onChange([...tools, def]);
  };

  const updateTool = (type, patch = {}, configPatch = {}) => {
    const next = tools.map((tool) => {
      if (tool.type !== type) return tool;
      const nextConfig = normalizeToolConfig(type, { ...tool.config, ...configPatch });
      if (type === TOOL_TYPES.METRONOME && Object.prototype.hasOwnProperty.call(configPatch, 'bpm')) {
        setBpmDraft(String(nextConfig.bpm));
      }
      const updated = { ...tool, ...patch, config: nextConfig };

      if (type === TOOL_TYPES.METRONOME && testingMetronome && previewSchedulerRef.current) {
        if (updated.enabled === false) {
          stopPreview();
        } else {
          previewSchedulerRef.current.update({
            bpm: nextConfig.bpm,
            beatsPerBar: nextConfig.beatsPerBar,
            sound: nextConfig.sound,
            accentFirst: nextConfig.accentFirst,
            volume: nextConfig.volume
          });
        }
      }
      return updated;
    });
    onChange(next);
  };

  const removeTool = (type) => {
    if (type === TOOL_TYPES.METRONOME) stopPreview();
    onChange(tools.filter((tool) => tool.type !== type));
  };

  const handleToggleTestMetronome = (metro) => {
    if (!metro) return;
    if (testingMetronome) {
      stopPreview();
      return;
    }
    if (!previewSchedulerRef.current) {
      previewSchedulerRef.current = createMetronomeScheduler({
        onBeat: ({ beatInBar }) => setPreviewBeat(beatInBar)
      });
    }
    const cfg = metro.config;
    previewSchedulerRef.current.start({
      bpm: cfg.bpm,
      beatsPerBar: cfg.beatsPerBar,
      sound: cfg.sound,
      accentFirst: cfg.accentFirst,
      volume: cfg.volume
    });
    setTestingMetronome(true);
  };

  const tr = (key, fallback) => {
    const val = t(key);
    return val && val !== key ? val : fallback;
  };

  const renderPhaseEditor = (tool, isBreathing) => {
    const cfg = tool.config;
    const presets = isBreathing ? BREATHING_PRESETS : TEMPO_PRESETS;
    const labels = isBreathing
      ? [
          tr('Tools.BreathInhale', 'Inhale (s)'),
          tr('Tools.BreathHold1', 'Hold (s)'),
          tr('Tools.BreathExhale', 'Exhale (s)'),
          tr('Tools.BreathHold2', 'Pause (s)')
        ]
      : [
          tr('Tools.TempoEccentric', 'Down (s)'),
          tr('Tools.TempoHoldBottom', 'Pause (s)'),
          tr('Tools.TempoConcentric', 'Up (s)'),
          tr('Tools.TempoHoldTop', 'Top (s)')
        ];

    const setPhaseAt = (idx, value) => {
      const nextPhases = [...cfg.phases];
      nextPhases[idx] = clampInt(value, 0, 30, 0);
      updateTool(tool.type, {}, { phases: nextPhases });
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>{tr('Tools.PresetsLabel', 'Presets')}:</span>
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="period-pill"
              style={{ fontSize: '0.74rem', padding: '3px 10px' }}
              onClick={() => updateTool(tool.type, { enabled: true }, { phases: [...p.phases] })}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {labels.map((lbl, idx) => (
            <div key={idx} className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontSize: '0.72rem' }}>{lbl}</label>
              <input
                className="form-input"
                type="number"
                min={0}
                max={30}
                value={cfg.phases[idx]}
                onChange={(e) => setPhaseAt(idx, e.target.value)}
                style={{ textAlign: 'center', padding: '6px 4px' }}
              />
            </div>
          ))}
        </div>

        <div className="form-row">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">{tr('Tools.CueMode', 'Cue Mode')}</label>
            <select
              className="form-select"
              value={cfg.cueMode}
              onChange={(e) => updateTool(tool.type, {}, { cueMode: e.target.value })}
            >
              <option value="sound">{tr('Tools.CueMode_sound', 'Sound')}</option>
              <option value="voice">{tr('Tools.CueMode_voice', 'Voice')}</option>
              <option value="both">{tr('Tools.CueMode_both', 'Sound + Voice')}</option>
              <option value="visual">{tr('Tools.CueMode_visual', 'Visual Only')}</option>
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">{tr('Tools.Sound', 'Sound')}</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                className="form-select"
                value={cfg.sound}
                onChange={(e) => updateTool(tool.type, {}, { sound: e.target.value })}
                disabled={cfg.cueMode === 'voice' || cfg.cueMode === 'visual'}
              >
                {PHASE_SOUNDS.map((s) => (
                  <option key={s} value={s}>{tr(`Tools.Sound_${s}`, s)}</option>
                ))}
              </select>
              <button
                type="button"
                className="icon-btn"
                title={tr('Tools.Test', 'Test')}
                onClick={() => playSoundByKey(cfg.sound === 'click' ? 'soft' : cfg.sound, 0.7)}
              >
                🔊
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="form-group"
      style={{
        marginTop: 12,
        padding: 12,
        borderRadius: 10,
        border: '1px solid var(--border)',
        background: 'var(--surface-2)'
      }}
    >
      <div>
        <label className="form-label" style={{ marginBottom: 0 }}>
          🛠️ {tr('Tools.SectionTitle', 'Interval Tools (Optional)')}
        </label>
        <div style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}>
          {tr('Tools.SectionHint', 'Pre-configure helper tools for this interval.')}
        </div>
      </div>

      {availableToAdd.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          {availableToAdd.map((type) => {
            const meta = TOOL_CATALOG[type];
            return (
              <button
                key={type}
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => addTool(type)}
              >
                {meta.icon} + {tr(meta.labelKey, meta.defaultLabel)}
              </button>
            );
          })}
        </div>
      )}

      {tools.map((tool) => {
        const meta = TOOL_CATALOG[tool.type] || { icon: '🛠️', labelKey: '', defaultLabel: tool.type };
        const cfg = tool.config;

        return (
          <div
            key={tool.id || tool.type}
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600, fontSize: '0.88rem' }}>
                <input
                  type="checkbox"
                  checked={tool.enabled !== false}
                  onChange={(e) => updateTool(tool.type, { enabled: e.target.checked })}
                  style={{ accentColor: 'var(--primary)' }}
                />
                <span>{meta.icon} {tr(meta.labelKey, meta.defaultLabel)}</span>
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {tool.type === TOOL_TYPES.METRONOME && (
                  <>
                    {testingMetronome && (
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginRight: 4 }}>
                        {Array.from({ length: cfg.beatsPerBar }).map((_, idx) => {
                          const active = previewBeat === idx + 1;
                          return (
                            <span
                              key={idx}
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: active ? (idx === 0 && cfg.accentFirst ? '#f59e0b' : 'var(--primary)') : 'var(--border)',
                                transform: active ? 'scale(1.25)' : 'scale(1)',
                                transition: 'transform 0.08s ease'
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                    <button
                      type="button"
                      className={`btn btn-xs ${testingMetronome ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => handleToggleTestMetronome(tool)}
                      disabled={tool.enabled === false}
                    >
                      {testingMetronome ? `⏹ ${tr('Tools.StopTest', 'Stop')}` : `▶ ${tr('Tools.Test', 'Test')}`}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="icon-btn danger"
                  title={tr('Tools.RemoveTool', 'Remove tool')}
                  onClick={() => removeTool(tool.type)}
                >
                  🗑
                </button>
              </div>
            </div>

            {tool.type === TOOL_TYPES.METRONOME && (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>{tr('Tools.PresetsLabel', 'Presets')}:</span>
                  {METRONOME_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="period-pill"
                      style={{ fontSize: '0.74rem', padding: '3px 10px' }}
                      onClick={() =>
                        updateTool(
                          TOOL_TYPES.METRONOME,
                          { enabled: true },
                          {
                            bpm: preset.bpm,
                            beatsPerBar: preset.beatsPerBar,
                            sound: preset.sound,
                            accentFirst: preset.accentFirst
                          }
                        )
                      }
                    >
                      {tr(`Tools.Preset_${preset.id}`, preset.defaultLabel)}
                    </button>
                  ))}
                </div>

                <div className="form-row-3">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="iv-metro-bpm">{tr('Tools.Bpm', 'BPM (30–260)')}</label>
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => updateTool(TOOL_TYPES.METRONOME, {}, { bpm: clampBpm(cfg.bpm - 5) })}
                      >
                        -5
                      </button>
                      <input
                        id="iv-metro-bpm"
                        className="form-input"
                        type="number"
                        min={30}
                        max={260}
                        value={bpmDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setBpmDraft(raw);
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= 30 && parsed <= 260) {
                            updateTool(TOOL_TYPES.METRONOME, {}, { bpm: parsed });
                          }
                        }}
                        onBlur={() => {
                          const clamped = clampBpm(bpmDraft);
                          setBpmDraft(String(clamped));
                          updateTool(TOOL_TYPES.METRONOME, {}, { bpm: clamped });
                        }}
                        style={{ textAlign: 'center', padding: '6px 4px' }}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => updateTool(TOOL_TYPES.METRONOME, {}, { bpm: clampBpm(cfg.bpm + 5) })}
                      >
                        +5
                      </button>
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="iv-metro-beats">{tr('Tools.BeatsPerBar', 'Beats / Accent')}</label>
                    <select
                      id="iv-metro-beats"
                      className="form-select"
                      value={cfg.beatsPerBar}
                      onChange={(e) => updateTool(TOOL_TYPES.METRONOME, {}, { beatsPerBar: Number(e.target.value) })}
                    >
                      <option value={1}>1 ({tr('Tools.NoAccent', 'Steady')})</option>
                      <option value={2}>2/4</option>
                      <option value={3}>3/4</option>
                      <option value={4}>4/4</option>
                      <option value={6}>6/8</option>
                    </select>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="iv-metro-sound">{tr('Tools.Sound', 'Sound')}</label>
                    <select
                      id="iv-metro-sound"
                      className="form-select"
                      value={cfg.sound}
                      onChange={(e) => updateTool(TOOL_TYPES.METRONOME, {}, { sound: e.target.value })}
                    >
                      {METRONOME_SOUNDS.map((snd) => (
                        <option key={snd} value={snd}>{tr(`Tools.Sound_${snd}`, snd)}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(cfg.accentFirst)}
                      disabled={cfg.beatsPerBar <= 1}
                      onChange={(e) => updateTool(TOOL_TYPES.METRONOME, {}, { accentFirst: e.target.checked })}
                    />
                    <span>{tr('Tools.AccentFirst', 'Accent beat 1')}</span>
                  </label>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                    <span style={{ color: 'var(--text-3)' }}>{tr('Tools.Volume', 'Volume')}</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={cfg.volume}
                      onChange={(e) => updateTool(TOOL_TYPES.METRONOME, {}, { volume: Number(e.target.value) })}
                      style={{ width: 90, accentColor: 'var(--primary)' }}
                    />
                    <span style={{ minWidth: 34, textAlign: 'right' }}>{Math.round(cfg.volume * 100)}%</span>
                  </div>
                </div>
              </>
            )}

            {tool.type === TOOL_TYPES.PERIODIC_CUE && (
              <>
                <div className="form-row-3">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{tr('Tools.SplitEverySec', 'Repeat Every (sec)')}</label>
                    <select
                      className="form-select"
                      value={[0, 10, 15, 20, 30, 45, 60, 90, 120].includes(cfg.intervalSec) ? cfg.intervalSec : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          updateTool(TOOL_TYPES.PERIODIC_CUE, {}, { intervalSec: Number(e.target.value) });
                        }
                      }}
                    >
                      <option value={0}>{tr('Config.Off', 'Off')}</option>
                      <option value={10}>10s</option>
                      <option value={15}>15s</option>
                      <option value={20}>20s</option>
                      <option value={30}>30s</option>
                      <option value={45}>45s</option>
                      <option value={60}>60s</option>
                      <option value={90}>90s</option>
                      <option value={120}>120s</option>
                    </select>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{tr('Tools.CueMode', 'Cue Mode')}</label>
                    <select
                      className="form-select"
                      value={cfg.cueMode}
                      onChange={(e) => updateTool(TOOL_TYPES.PERIODIC_CUE, {}, { cueMode: e.target.value })}
                    >
                      <option value="both">{tr('Tools.CueMode_both', 'Sound + Voice')}</option>
                      <option value="sound">{tr('Tools.CueMode_sound', 'Sound')}</option>
                      <option value="voice">{tr('Tools.CueMode_voice', 'Voice')}</option>
                    </select>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{tr('Tools.Sound', 'Sound')}</label>
                    <select
                      className="form-select"
                      value={cfg.sound}
                      disabled={cfg.cueMode === 'voice'}
                      onChange={(e) => updateTool(TOOL_TYPES.PERIODIC_CUE, {}, { sound: e.target.value })}
                    >
                      {CUE_SOUNDS.map((s) => (
                        <option key={s} value={s}>{tr(`Tools.Sound_${s}`, s)}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-row" style={{ alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(cfg.midpointEnabled)}
                      onChange={(e) => updateTool(TOOL_TYPES.PERIODIC_CUE, {}, { midpointEnabled: e.target.checked })}
                    />
                    <span>{tr('Tools.MidpointCue', 'Announce midpoint (50%)')}</span>
                  </label>
                  <input
                    className="form-input"
                    type="text"
                    maxLength={60}
                    disabled={!cfg.midpointEnabled}
                    value={cfg.midpointLabel}
                    placeholder={tr('Tools.MidpointPlaceholder', 'e.g. Switch side!')}
                    onChange={(e) => updateTool(TOOL_TYPES.PERIODIC_CUE, {}, { midpointLabel: e.target.value })}
                  />
                </div>
              </>
            )}

            {(tool.type === TOOL_TYPES.TEMPO_PACER || tool.type === TOOL_TYPES.BREATHING_PACER) &&
              renderPhaseEditor(tool, tool.type === TOOL_TYPES.BREATHING_PACER)}

            {tool.type === TOOL_TYPES.REACTION_CUE && (
              <>
                <div className="form-row-3">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{tr('Tools.MinSec', 'Min Delay (s)')}</label>
                    <input
                      className="form-input"
                      type="number"
                      min={1}
                      max={30}
                      value={cfg.minSec}
                      onChange={(e) => updateTool(TOOL_TYPES.REACTION_CUE, {}, { minSec: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{tr('Tools.MaxSec', 'Max Delay (s)')}</label>
                    <input
                      className="form-input"
                      type="number"
                      min={1}
                      max={60}
                      value={cfg.maxSec}
                      onChange={(e) => updateTool(TOOL_TYPES.REACTION_CUE, {}, { maxSec: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{tr('Tools.CueMode', 'Cue Mode')}</label>
                    <select
                      className="form-select"
                      value={cfg.cueMode}
                      onChange={(e) => updateTool(TOOL_TYPES.REACTION_CUE, {}, { cueMode: e.target.value })}
                    >
                      <option value="both">{tr('Tools.CueMode_both', 'Sound + Voice')}</option>
                      <option value="sound">{tr('Tools.CueMode_sound', 'Sound')}</option>
                      <option value="voice">{tr('Tools.CueMode_voice', 'Voice')}</option>
                      <option value="visual">{tr('Tools.CueMode_visual', 'Visual Only')}</option>
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{tr('Tools.CommandsList', 'Commands (comma-separated)')}</label>
                    <input
                      className="form-input"
                      type="text"
                      maxLength={200}
                      value={cfg.commands}
                      placeholder={tr('Tools.CommandsPlaceholder', 'Jab, Cross, Hook, Slip')}
                      onChange={(e) => updateTool(TOOL_TYPES.REACTION_CUE, {}, { commands: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{tr('Tools.Sound', 'Sound')}</label>
                    <select
                      className="form-select"
                      value={cfg.sound}
                      disabled={cfg.cueMode === 'voice' || cfg.cueMode === 'visual'}
                      onChange={(e) => updateTool(TOOL_TYPES.REACTION_CUE, {}, { sound: e.target.value })}
                    >
                      {REACTION_SOUNDS.map((s) => (
                        <option key={s} value={s}>{tr(`Tools.Sound_${s}`, s)}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            {tool.type === TOOL_TYPES.REP_COUNTER && (
              <div className="form-row-3">
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">{tr('Tools.CounterLabel', 'Unit Label')}</label>
                  <input
                    className="form-input"
                    type="text"
                    maxLength={24}
                    value={cfg.unitLabel}
                    placeholder="Rounds / Reps"
                    onChange={(e) => updateTool(TOOL_TYPES.REP_COUNTER, {}, { unitLabel: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">{tr('Tools.CounterStep', 'Step')}</label>
                  <select
                    className="form-select"
                    value={cfg.step}
                    onChange={(e) => updateTool(TOOL_TYPES.REP_COUNTER, {}, { step: Number(e.target.value) })}
                  >
                    <option value={1}>+1</option>
                    <option value={5}>+5</option>
                    <option value={10}>+10</option>
                  </select>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">{tr('Tools.CounterTarget', 'Goal (0 = none)')}</label>
                  <input
                    className="form-input"
                    type="number"
                    min={0}
                    max={9999}
                    value={cfg.target}
                    onChange={(e) => updateTool(TOOL_TYPES.REP_COUNTER, {}, { target: Number(e.target.value) })}
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
