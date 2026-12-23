import React from 'react';
import { createPortal } from 'react-dom';
import { TIMER_STATUS } from '../utils/timerEngine';
import { formatTimeMMSS } from '../utils/routineCalculations';
import {
  PlayIcon,
  PauseIcon,
  SkipBackIcon,
  SkipForwardIcon,
  RotateCcwIcon,
  VolumeIcon,
  VolumeOffIcon,
  ExternalLinkIcon,
  GlobeIcon
} from './Icons';

export default function PipMiniTimer({
  container,
  routineName,
  status,
  isPrep,
  remainingSec,
  intervalPct,
  current,
  currentResolved,
  nextIv,
  nextResolved,
  currentIdx,
  totalIntervals,
  muted,
  onToggleMute,
  activeMetronome,
  effectiveMetronomeBpm,
  metronomeMuted,
  activeBeat,
  onDecreaseBpm,
  onIncreaseBpm,
  onToggleMetronomeMute,
  onStart,
  onPause,
  onResume,
  onPrev,
  onSkip,
  onRestart,
  onOpenLink,
  onFocusApp,
  t
}) {
  if (!container) return null;

  const isRunning = status === TIMER_STATUS.RUNNING || status === TIMER_STATUS.PREP;
  const isPaused = status === TIMER_STATUS.PAUSED;
  const isIdle = status === TIMER_STATUS.IDLE;
  const accentColor = isPrep ? '#fbbf24' : currentResolved?.color || 'var(--primary)';
  const links = !isPrep && Array.isArray(current?.links) ? current.links : [];

  const content = (
    <div className="pip-shell" style={{ '--interval-color': accentColor }}>
      {/* Top Bar: Type Badge + Step + Return to App */}
      <div className="pip-header">
        <div className="pip-header-left">
          <span
            className="pip-type-badge"
            style={{
              backgroundColor: `${accentColor}26`,
              color: accentColor,
              borderColor: `${accentColor}66`
            }}
          >
            {isPrep
              ? t('Playback.GetReady') || 'Prepare'
              : `${currentResolved?.icon ? `${currentResolved.icon} ` : ''}${currentResolved?.label || '—'}`}
          </span>
          <span className="pip-step-pill">
            {currentIdx + 1}/{totalIntervals}
          </span>
        </div>

        <button
          type="button"
          className="pip-focus-btn"
          onClick={onFocusApp}
          title={t('Pip.BackToApp') || 'Back to JSCTrainer'}
        >
          <span>{t('Pip.BackToAppShort') || 'App'}</span>
          <ExternalLinkIcon size={12} />
        </button>
      </div>

      {/* Main Countdown + Current / Next Description */}
      <div className="pip-main">
        <div className="pip-timer" style={{ color: accentColor }}>
          {formatTimeMMSS(remainingSec)}
        </div>
        <div className="pip-meta">
          <div className="pip-desc" title={current?.description || routineName}>
            {isPrep
              ? routineName
              : current?.description || currentResolved?.label || routineName}
          </div>
          {nextIv && nextResolved ? (
            <div className="pip-next" title={nextIv.description || nextResolved.label}>
              <span className="pip-next-label">{t('Playback.NextUp') || 'Next'}:</span>{' '}
              <span>{nextIv.description || nextResolved.label}</span>
            </div>
          ) : (
            <div className="pip-next">{routineName}</div>
          )}
        </div>
      </div>

      {/* Interval Progress Track */}
      <div className="pip-progress-track" aria-hidden="true">
        <div
          className="pip-progress-fill"
          style={{ width: `${Math.max(0, Math.min(100, intervalPct || 0))}%`, background: accentColor }}
        />
      </div>

      {/* Compact Metronome Strip */}
      {!isPrep && activeMetronome && (
        <div className="pip-metronome">
          <div className="pip-metronome-left">
            <span>🥁</span>
            <strong className={metronomeMuted ? 'is-muted' : ''}>{effectiveMetronomeBpm} BPM</strong>
            <span className="pip-beats">
              {Array.from({ length: activeMetronome.config.beatsPerBar }).map((_, idx) => {
                const isLit = !metronomeMuted && status === TIMER_STATUS.RUNNING && activeBeat === idx + 1;
                const dotColor = isLit
                  ? idx === 0 && activeMetronome.config.accentFirst
                    ? '#f59e0b'
                    : '#2dd4bf'
                  : 'var(--border-hover)';
                return (
                  <span
                    key={idx}
                    className={`pip-beat-dot${isLit ? ' lit' : ''}`}
                    style={{ background: dotColor }}
                  />
                );
              })}
            </span>
          </div>
          <div className="pip-metronome-actions">
            <button
              type="button"
              className="pip-mini-btn"
              onClick={onDecreaseBpm}
              aria-label={t('Tools.DecreaseBpm') || '-5 BPM'}
            >
              -5
            </button>
            <button
              type="button"
              className="pip-mini-btn"
              onClick={onIncreaseBpm}
              aria-label={t('Tools.IncreaseBpm') || '+5 BPM'}
            >
              +5
            </button>
            <button
              type="button"
              className={`pip-mini-btn${metronomeMuted ? ' is-danger' : ''}`}
              onClick={onToggleMetronomeMute}
              aria-label={metronomeMuted ? (t('Tools.UnmuteMetronome') || 'Unmute metronome') : (t('Tools.MuteMetronome') || 'Mute metronome')}
            >
              {metronomeMuted ? <VolumeOffIcon size={13} /> : <VolumeIcon size={13} />}
            </button>
          </div>
        </div>
      )}

      {/* Quick Link Chips for Current Interval */}
      {links.length > 0 && (
        <div className="pip-links-row">
          {links.map((lnk) => (
            <button
              key={lnk.id}
              type="button"
              className="pip-link-chip"
              onClick={() => onOpenLink(lnk)}
              title={lnk.url}
            >
              <GlobeIcon size={12} />
              <span className="pip-link-chip-text">{lnk.title}</span>
              <ExternalLinkIcon size={11} />
            </button>
          ))}
        </div>
      )}

      {/* Controls Footer */}
      <div className="pip-controls">
        <button
          type="button"
          className="pip-ctrl-btn"
          onClick={onPrev}
          disabled={isIdle || currentIdx === 0}
          aria-label={t('Playback.PrevInterval') || 'Previous interval'}
          title={t('Playback.PrevInterval') || 'Previous'}
        >
          <SkipBackIcon size={16} />
        </button>

        <button
          type="button"
          className="pip-ctrl-btn"
          onClick={onRestart}
          disabled={isIdle}
          aria-label={t('Playback.RestartInterval') || 'Restart interval'}
          title={t('Playback.RestartInterval') || 'Restart'}
        >
          <RotateCcwIcon size={15} />
        </button>

        {isIdle && (
          <button
            type="button"
            className="pip-ctrl-btn pip-ctrl-primary"
            onClick={onStart}
            aria-label={t('Playback.Start') || 'Start'}
          >
            <PlayIcon size={16} />
            <span>{t('Playback.Start') || 'Start'}</span>
          </button>
        )}

        {isRunning && (
          <button
            type="button"
            className="pip-ctrl-btn pip-ctrl-primary"
            onClick={onPause}
            aria-label={t('Playback.Pause') || 'Pause'}
          >
            <PauseIcon size={16} />
            <span>{t('Playback.Pause') || 'Pause'}</span>
          </button>
        )}

        {isPaused && (
          <button
            type="button"
            className="pip-ctrl-btn pip-ctrl-primary"
            onClick={onResume}
            aria-label={t('Playback.Resume') || 'Resume'}
          >
            <PlayIcon size={16} />
            <span>{t('Playback.Resume') || 'Resume'}</span>
          </button>
        )}

        <button
          type="button"
          className="pip-ctrl-btn"
          onClick={onSkip}
          disabled={isIdle}
          aria-label={t('Playback.SkipInterval') || 'Skip interval'}
          title={t('Playback.SkipInterval') || 'Skip'}
        >
          <SkipForwardIcon size={16} />
        </button>

        <button
          type="button"
          className={`pip-ctrl-btn${muted ? ' is-danger' : ''}`}
          onClick={onToggleMute}
          aria-label={muted ? (t('Playback.Unmute') || 'Unmute') : (t('Playback.Mute') || 'Mute')}
          title={muted ? (t('Playback.Unmute') || 'Unmute') : (t('Playback.Mute') || 'Mute')}
        >
          {muted ? <VolumeOffIcon size={16} /> : <VolumeIcon size={16} />}
        </button>
      </div>
    </div>
  );

  return createPortal(content, container);
}
