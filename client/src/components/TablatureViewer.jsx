import React, { useEffect, useRef, useState } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { decodeDataUrlToUint8Array, hasPlayableTabSource } from '../utils/tablatureHelper';
import {
  PlayIcon,
  PauseIcon,
  RotateCcwIcon,
  VolumeIcon,
  VolumeOffIcon,
  RepeatIcon,
  ExternalLinkIcon
} from './Icons';

const SPEED_PRESETS = [0.5, 0.75, 0.85, 1.0, 1.15, 1.25];

export default function TablatureViewer({
  config,
  isIntervalRunning = false,
  isIntervalPaused = false,
  isIntervalIdle = true,
  masterMuted = false,
  masterVolume = 0.8,
  expanded = false,
  onToggleExpand = null,
  height = 290
}) {
  const { t } = useConfig();
  const scrollRef = useRef(null);
  const surfaceRef = useRef(null);
  const apiRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scoreTitle, setScoreTitle] = useState(config?.fileName || '');
  const [tracks, setTracks] = useState([]);
  const [activeTrackIdx, setActiveTrackIdx] = useState(() => Math.max(0, Number(config?.trackIndex) || 0));
  const [speed, setSpeed] = useState(() => Number(config?.playbackSpeed) || 1.0);
  const [loop, setLoop] = useState(() => config?.loop !== false);
  const [zoom, setZoom] = useState(() => Number(config?.zoom) || 1.0);
  const [localMuted, setLocalMuted] = useState(() => config?.audioEnabled === false);
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const sourceKey =
    config?.sourceType === 'file'
      ? `file:${config?.fileName || ''}:${(config?.fileDataUrl || '').length}:${(config?.fileDataUrl || '').slice(-32)}`
      : `tex:${config?.alphaTex || ''}`;

  const audioEnabled = config?.audioEnabled !== false;
  const syncWithPlayback = config?.syncWithPlayback !== false;

  const isRunningRef = useRef(isIntervalRunning);
  isRunningRef.current = isIntervalRunning;

  useEffect(() => {
    setActiveTrackIdx(Math.max(0, Number(config?.trackIndex) || 0));
    setSpeed(Number(config?.playbackSpeed) || 1.0);
    setLoop(config?.loop !== false);
    setZoom(Number(config?.zoom) || 1.0);
    setLocalMuted(config?.audioEnabled === false);
  }, [sourceKey]);

  // Mount & configure alphaTab engine lazily
  useEffect(() => {
    if (!hasPlayableTabSource(config)) {
      setLoading(false);
      setError('');
      return undefined;
    }

    let cancelled = false;
    let instance = null;

    setLoading(true);
    setError('');
    setPlayerReady(false);
    setIsPlaying(false);
    setTracks([]);

    (async () => {
      try {
        const alphaTab = await import('@coderline/alphatab');
        if (cancelled || !surfaceRef.current) return;

        const settings = {
          core: {
            scriptFile: '/alphatab/alphaTab.min.js',
            fontDirectory: '/alphatab/font/',
            useWorkers: true,
            includeNoteBounds: true
          },
          display: {
            layoutMode: alphaTab.LayoutMode.Page,
            scale: Number(config?.zoom) || 1.0
          },
          player: {
            playerMode: audioEnabled
              ? alphaTab.PlayerMode.EnabledAutomatic
              : alphaTab.PlayerMode.Disabled,
            soundFont: '/alphatab/soundfont/sonivox.bin',
            outputMode: alphaTab.PlayerOutputMode.WebAudioAudioWorklets,
            enableCursor: true,
            enableUserInteraction: true,
            scrollElement: scrollRef.current || undefined,
            scrollMode: alphaTab.ScrollMode.Continuous
          }
        };

        instance = new alphaTab.AlphaTabApi(surfaceRef.current, settings);
        apiRef.current = instance;

        instance.scoreLoaded.on((score) => {
          if (cancelled || !score) return;
          const trackList = (score.tracks || []).map((tr, idx) => ({
            index: idx,
            name: tr.name || `Track ${idx + 1}`
          }));
          setTracks(trackList);
          setScoreTitle(score.title || config?.fileName || 'Tablature');
          const desiredIdx = Math.max(0, Math.min(trackList.length - 1, Number(config?.trackIndex) || 0));
          setActiveTrackIdx(desiredIdx);
          if (trackList.length > 0 && score.tracks[desiredIdx]) {
            instance.renderTracks([score.tracks[desiredIdx]]);
          }
        });

        instance.renderFinished.on(() => {
          if (!cancelled) setLoading(false);
        });

        instance.playerReady.on(() => {
          if (cancelled || !instance) return;
          setPlayerReady(true);
          instance.isLooping = config?.loop !== false;
          instance.playbackSpeed = Number(config?.playbackSpeed) || 1.0;
          instance.masterVolume = masterMuted || config?.audioEnabled === false ? 0 : masterVolume;
          if (syncWithPlayback && isRunningRef.current) {
            try {
              instance.play();
            } catch {
              // Autoplay may wait for gesture
            }
          }
        });

        instance.playerStateChanged.on((e) => {
          if (!cancelled) {
            setIsPlaying(e?.state === 1);
          }
        });

        instance.error.on((err) => {
          if (!cancelled) {
            setLoading(false);
            setError(err?.message || 'Failed to render tablature.');
          }
        });

        // Load score from binary file or AlphaTex
        if (config.sourceType === 'file') {
          const bytes = decodeDataUrlToUint8Array(config.fileDataUrl);
          if (!bytes || bytes.length === 0) {
            setLoading(false);
            setError(t('Tools.TabErrorDecode') || 'Could not read tablature file.');
            return;
          }
          instance.load(bytes);
        } else {
          instance.tex(config.alphaTex || '');
        }
      } catch (err) {
        if (!cancelled) {
          setLoading(false);
          setError(err?.message || 'Could not initialize alphaTab viewer.');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (instance) {
        try {
          instance.stop();
          instance.destroy();
        } catch {
          // ignore destroy errors
        }
      }
      if (apiRef.current === instance) {
        apiRef.current = null;
      }
    };
  }, [sourceKey, audioEnabled]);

  // Synchronize playback state with active workout interval
  useEffect(() => {
    const api = apiRef.current;
    if (!api || !playerReady || !syncWithPlayback) return;
    try {
      if (isIntervalRunning) {
        api.play();
      } else if (isIntervalPaused) {
        api.pause();
      } else if (isIntervalIdle) {
        api.stop();
      }
    } catch {
      // ignore playback sync error
    }
  }, [isIntervalRunning, isIntervalPaused, isIntervalIdle, playerReady, syncWithPlayback]);

  // Synchronize speed, loop, and volume dynamically
  useEffect(() => {
    const api = apiRef.current;
    if (!api || !playerReady) return;
    try {
      api.playbackSpeed = speed;
      api.isLooping = loop;
      api.masterVolume = masterMuted || localMuted ? 0 : Math.max(0, Math.min(1, masterVolume));
    } catch {
      // ignore
    }
  }, [speed, loop, masterMuted, localMuted, masterVolume, playerReady]);

  // Apply zoom changes cleanly
  const handleZoomChange = (delta) => {
    const next = Number(Math.max(0.6, Math.min(1.6, zoom + delta)).toFixed(2));
    setZoom(next);
    const api = apiRef.current;
    if (api && api.settings?.display) {
      try {
        api.settings.display.scale = next;
        api.updateSettings();
        api.render();
      } catch {
        // ignore
      }
    }
  };

  const handleTrackChange = (idx) => {
    setActiveTrackIdx(idx);
    const api = apiRef.current;
    if (api?.score?.tracks?.[idx]) {
      try {
        api.renderTracks([api.score.tracks[idx]]);
      } catch {
        // ignore
      }
    }
  };

  const handleTogglePlay = () => {
    const api = apiRef.current;
    if (!api || !playerReady) return;
    try {
      api.playPause();
    } catch {
      // ignore
    }
  };

  const handleRestartTab = () => {
    const api = apiRef.current;
    if (!api || !playerReady) return;
    try {
      api.stop();
      if (isIntervalRunning || isPlaying) {
        api.play();
      }
    } catch {
      // ignore
    }
  };

  if (!hasPlayableTabSource(config)) {
    return null;
  }

  return (
    <div className={`tab-viewer-card${expanded ? ' is-expanded' : ''}`}>
      {/* Toolbar */}
      <div className="tab-viewer-toolbar">
        <div className="tab-viewer-toolbar-group">
          <span className="tab-viewer-title" title={scoreTitle}>
            🎸 {scoreTitle || (t('Tools.TablatureName') || 'Tablature')}
          </span>
          {tracks.length > 1 && (
            <select
              className="form-select tab-viewer-select"
              aria-label={t('Tools.TabTrack') || 'Track'}
              value={activeTrackIdx}
              onChange={(e) => handleTrackChange(Number(e.target.value))}
            >
              {tracks.map((tr) => (
                <option key={tr.index} value={tr.index}>
                  {tr.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="tab-viewer-toolbar-group">
          {audioEnabled && (
            <>
              <button
                type="button"
                className={`btn btn-xs ${isPlaying ? 'btn-primary' : 'btn-ghost'}`}
                disabled={!playerReady}
                onClick={handleTogglePlay}
                title={isPlaying ? (t('Playback.Pause') || 'Pause') : (t('Playback.Start') || 'Play')}
                aria-label={isPlaying ? (t('Playback.Pause') || 'Pause') : (t('Playback.Start') || 'Play')}
              >
                {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                disabled={!playerReady}
                onClick={handleRestartTab}
                title={t('Tools.TabRestart') || 'Restart score'}
                aria-label={t('Tools.TabRestart') || 'Restart score'}
              >
                <RotateCcwIcon size={14} />
              </button>
              <button
                type="button"
                className={`btn btn-xs ${loop ? 'btn-primary' : 'btn-ghost'}`}
                disabled={!playerReady}
                onClick={() => setLoop((l) => !l)}
                aria-pressed={loop}
                title={t('Tools.TabLoop') || 'Loop'}
              >
                <RepeatIcon size={14} />
              </button>
              <button
                type="button"
                className={`btn btn-xs ${localMuted ? 'btn-danger' : 'btn-ghost'}`}
                disabled={!playerReady}
                onClick={() => setLocalMuted((m) => !m)}
                aria-pressed={localMuted}
                title={localMuted ? (t('Playback.Unmute') || 'Unmute') : (t('Playback.Mute') || 'Mute')}
              >
                {localMuted ? <VolumeOffIcon size={14} /> : <VolumeIcon size={14} />}
              </button>
              <select
                className="form-select tab-viewer-select"
                aria-label={t('Tools.TabSpeed') || 'Speed'}
                value={SPEED_PRESETS.includes(speed) ? speed : 1.0}
                onChange={(e) => setSpeed(Number(e.target.value))}
                disabled={!playerReady}
              >
                {SPEED_PRESETS.map((sp) => (
                  <option key={sp} value={sp}>
                    {Math.round(sp * 100)}%
                  </option>
                ))}
              </select>
            </>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => handleZoomChange(-0.1)}
            title="Zoom -"
            aria-label="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => handleZoomChange(0.1)}
            title="Zoom +"
            aria-label="Zoom in"
          >
            +
          </button>

          {onToggleExpand && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={onToggleExpand}
              title={expanded ? (t('Common.Close') || 'Close') : (t('Tools.TabExpand') || 'Expand')}
              aria-label={expanded ? (t('Common.Close') || 'Close') : (t('Tools.TabExpand') || 'Expand')}
            >
              <ExternalLinkIcon size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Sheet Surface */}
      <div
        ref={scrollRef}
        className="tab-viewer-scroll"
        style={{ height: expanded ? '68dvh' : height }}
      >
        {loading && !error && (
          <div className="tab-viewer-status">
            {t('Tools.TabLoading') || 'Rendering tablature…'}
          </div>
        )}
        {error && (
          <div className="tab-viewer-error" role="alert">
            ⚠️ {error}
          </div>
        )}
        <div ref={surfaceRef} className="tab-viewer-surface" />
      </div>
    </div>
  );
}
