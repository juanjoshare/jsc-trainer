import React, { useState } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { buildQuickRoutine } from '../utils/quickRoutineBuilder';
import { ZapIcon, ChevronDownIcon } from './Icons';

const PRESET_TABS = [
  { id: 'hiit', icon: '⚡', labelKey: 'QuickBuilder.ModeHiit', fallback: 'HIIT / Tabata' },
  { id: 'emom', icon: '⏱️', labelKey: 'QuickBuilder.ModeEmom', fallback: 'EMOM' },
  { id: 'music_ramp', icon: '🎸', labelKey: 'QuickBuilder.ModeMusic', fallback: 'Music BPM Ramp' },
  { id: 'focus_breath', icon: '🌬️', labelKey: 'QuickBuilder.ModeFocus', fallback: 'Breath & Focus' }
];

export default function QuickRoutineBuilderPanel({ defaultOpen = false, onApply }) {
  const { t, config } = useConfig();
  const [open, setOpen] = useState(defaultOpen);
  const [mode, setMode] = useState(() => (config?.focusProfile === 'music' ? 'music_ramp' : config?.focusProfile === 'focus' ? 'focus_breath' : 'hiit'));
  const [workSec, setWorkSec] = useState(40);
  const [restSec, setRestSec] = useState(20);
  const [rounds, setRounds] = useState(8);
  const [startBpm, setStartBpm] = useState(90);
  const [rampBpmPerRound, setRampBpmPerRound] = useState(5);
  const [rampMaxBpm, setRampMaxBpm] = useState(140);
  const [completionMode, setCompletionMode] = useState('timed');
  const [includeWarmup, setIncludeWarmup] = useState(true);
  const [includeCooldown, setIncludeCooldown] = useState(true);

  const selectMode = (nextMode) => {
    setMode(nextMode);
    if (nextMode === 'hiit') {
      setWorkSec(40);
      setRestSec(20);
      setRounds(8);
    } else if (nextMode === 'emom') {
      setWorkSec(60);
      setRestSec(0);
      setRounds(10);
    } else if (nextMode === 'music_ramp') {
      setWorkSec(120);
      setRestSec(15);
      setRounds(4);
      setStartBpm(90);
      setRampBpmPerRound(5);
      setRampMaxBpm(140);
    } else if (nextMode === 'focus_breath') {
      setWorkSec(600);
      setRestSec(0);
      setRounds(1);
    }
  };

  const handleGenerate = () => {
    const generated = buildQuickRoutine(
      mode,
      {
        workSec: Number(workSec),
        restSec: Number(restSec),
        rounds: Number(rounds),
        startBpm: Number(startBpm),
        rampBpmPerRound: Number(rampBpmPerRound),
        rampMaxBpm: Number(rampMaxBpm),
        completionMode,
        includeWarmup,
        includeCooldown
      },
      config?.language || 'en'
    );
    if (onApply) onApply(generated);
    setOpen(false);
  };

  return (
    <div className="disclosure-box" style={{ marginBottom: 18, borderColor: 'var(--border-hover)' }}>
      <button
        type="button"
        className="disclosure-trigger"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{ background: 'linear-gradient(135deg, var(--primary-dim), transparent)' }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ZapIcon size={16} style={{ color: 'var(--primary-text)' }} />
          <span>{t('QuickBuilder.Title') || 'Quick Builder (Generate in 10s)'}</span>
        </span>
        <ChevronDownIcon
          size={16}
          style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform .2s ease' }}
        />
      </button>

      {open && (
        <div className="disclosure-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {PRESET_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`focus-pill-btn${mode === tab.id ? ' active' : ''}`}
                onClick={() => selectMode(tab.id)}
              >
                <span aria-hidden="true">{tab.icon}</span>
                <span>{t(tab.labelKey) || tab.fallback}</span>
              </button>
            ))}
          </div>

          <div className="form-row-3">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="qb-work">
                {mode === 'music_ramp'
                  ? (t('QuickBuilder.DrillSec') || 'Drill (sec)')
                  : mode === 'focus_breath'
                  ? (t('QuickBuilder.FocusSec') || 'Focus block (sec)')
                  : (t('QuickBuilder.WorkSec') || 'Work (sec)')}
              </label>
              <input
                id="qb-work"
                type="number"
                min={5}
                max={3600}
                className="form-input"
                value={workSec}
                onChange={(e) => setWorkSec(e.target.value)}
              />
            </div>

            {mode !== 'emom' && mode !== 'focus_breath' && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="qb-rest">
                  {t('QuickBuilder.RestSec') || 'Rest (sec)'}
                </label>
                <input
                  id="qb-rest"
                  type="number"
                  min={0}
                  max={300}
                  className="form-input"
                  value={restSec}
                  onChange={(e) => setRestSec(e.target.value)}
                />
              </div>
            )}

            {mode !== 'focus_breath' && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="qb-rounds">
                  {t('Section.Repetitions') || 'Rounds'}
                </label>
                <input
                  id="qb-rounds"
                  type="number"
                  min={1}
                  max={60}
                  className="form-input"
                  value={rounds}
                  onChange={(e) => setRounds(e.target.value)}
                />
              </div>
            )}
          </div>

          {mode === 'music_ramp' && (
            <div className="form-row-3">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="qb-bpm">{t('QuickBuilder.StartBpm') || 'Start BPM'}</label>
                <input
                  id="qb-bpm"
                  type="number"
                  min={30}
                  max={260}
                  className="form-input"
                  value={startBpm}
                  onChange={(e) => setStartBpm(e.target.value)}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="qb-ramp">{t('Tools.RampPerRound') || '+BPM / round'}</label>
                <input
                  id="qb-ramp"
                  type="number"
                  min={-30}
                  max={30}
                  className="form-input"
                  value={rampBpmPerRound}
                  onChange={(e) => setRampBpmPerRound(e.target.value)}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="qb-cap">{t('Tools.RampCap') || 'Max BPM cap'}</label>
                <input
                  id="qb-cap"
                  type="number"
                  min={30}
                  max={260}
                  className="form-input"
                  value={rampMaxBpm}
                  onChange={(e) => setRampMaxBpm(e.target.value)}
                />
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: '.84rem' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={includeWarmup} onChange={(e) => setIncludeWarmup(e.target.checked)} />
              <span>{t('QuickBuilder.IncludeWarmup') || 'Include Warm-up'}</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={includeCooldown} onChange={(e) => setIncludeCooldown(e.target.checked)} />
              <span>{t('QuickBuilder.IncludeCooldown') || 'Include Cooldown'}</span>
            </label>
            {mode === 'hiit' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={completionMode === 'manual'}
                  onChange={(e) => setCompletionMode(e.target.checked ? 'manual' : 'timed')}
                />
                <span>✋ {t('IntervalModal.ModeManual') || 'Manual finish (Until Done)'}</span>
              </label>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerate}>
              <ZapIcon size={14} />
              <span>{t('QuickBuilder.GenerateBtn') || 'Generate Routine Structure'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
