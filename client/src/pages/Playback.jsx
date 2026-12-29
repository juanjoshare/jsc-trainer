import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { getRoutine, updateRoutine, getSessions, createSession, updateSession } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { playIntervalChange, playCountdownTick, playComplete, playSoundByKey, playMetronomeBeat, createMetronomeScheduler } from '../sounds';
import { flattenRoutineItems, intervalToSeconds, formatTimeMMSS, formatDuration } from '../utils/routineCalculations';
import {
  collectSessionPerformance,
  applyBpmUpdatesToRoutineItems,
  computeSessionCelebration
} from '../utils/sessionProgression';
import { buildAchievementCardModel } from '../utils/socialCommunity';
import { shareOrDownloadAchievementCard } from '../utils/achievementCardCanvas';
import {
  TOOL_TYPES,
  getActiveMetronomeTool,
  getToolByType,
  getPeriodicCueEvents,
  computePhaseState,
  pickNextReactionCue,
  clampBpm,
  computeRoundMetronomeBpm
} from '../utils/intervalTools';
import {
  TIMER_STATUS,
  createTimerState,
  startTimerState,
  pauseTimerState,
  resumeTimerState,
  restartCurrentInterval,
  jumpToInterval,
  advanceTimerState,
  resolveIntervalMode
} from '../utils/timerEngine';
import { speakText, stopSpeaking } from '../utils/speechService';
import {
  requestWakeLock,
  releaseWakeLock,
  updateMediaSession,
  clearMediaSession,
  requestNotificationPermission,
  sendBackgroundNotification
} from '../utils/wakeLockAndMedia';
import {
  isNativeAndroid,
  shouldUseNativeEmbeddedWebView,
  openNativeEmbeddedWebView,
  updateNativeEmbeddedWebViewHeader,
  closeNativeEmbeddedWebView,
  addNativeWebViewActionListener,
  startNativeWorkoutService,
  updateNativeWorkoutService,
  stopNativeWorkoutService,
  addNativeWorkoutActionListener,
  requestNativeNotificationPermission
} from '../utils/nativePlatform';
import { adsService } from '../services/adsService';
import { trackProductEvent, ANALYTICS_EVENTS } from '../services/analyticsService';
import {
  getAutoOpenMediaItem,
  shouldAutoOpenInPopup,
  prefetchEmbeddabilityForItems,
  openFloatingMediaWindow,
  closeFloatingMediaWindow
} from '../utils/intervalMedia';
import {
  DEFAULT_PIP_WIDTH,
  DEFAULT_PIP_HEIGHT,
  isDocumentPipSupported,
  isVideoPipSupported,
  routineHasExternalOrNonEmbeddableLinks,
  openDocumentPipWindow,
  closeDocumentPipWindow,
  createVideoPipController
} from '../utils/documentPip';
import {
  isSidePanelCompanionActive,
  subscribeSidePanelCompanion,
  shouldUseSidePanelCompanion,
  openUrlInSidePanelCompanion
} from '../utils/companionBridge';
import EmbeddedMediaModal from '../components/EmbeddedMediaModal';
import PipMiniTimer from '../components/PipMiniTimer';
import IntervalResourceChips from '../components/IntervalResourceChips';
import Modal from '../components/Modal';
import { hasPlayableTabSource } from '../utils/tablatureHelper';

const TablatureViewer = React.lazy(() => import('../components/TablatureViewer'));
import {
  ArrowLeftIcon,
  PlayIcon,
  PauseIcon,
  SquareIcon,
  SkipBackIcon,
  SkipForwardIcon,
  RotateCcwIcon,
  VolumeIcon,
  VolumeOffIcon,
  LockIcon,
  UnlockIcon,
  CloseIcon,
  SaveIcon,
  CheckIcon,
  ExternalLinkIcon,
  PictureInPictureIcon,
  FlameIcon,
  TargetIcon,
  ChartIcon,
  TrophyIcon
} from '../components/Icons';

export default function Playback() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { config, t } = useConfig();

  const typeMap = useMemo(() => {
    const map = {};
    (config?.intervalTypes || []).forEach((it) => {
      map[it.value] = it;
    });
    return map;
  }, [config?.intervalTypes]);

  const resolveType = useCallback(
    (typeValue, customColor = null) => {
      const def = typeMap[typeValue];
      return {
        label: def?.label || (typeValue ? typeValue.charAt(0).toUpperCase() + typeValue.slice(1) : '—'),
        color: customColor || def?.color || 'var(--text-2)',
        icon: def?.icon || '',
        sound: def?.sound || 'bell'
      };
    },
    [typeMap]
  );

  const [routine, setRoutine] = useState(null);
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [timerState, setTimerState] = useState(() => createTimerState([], { prepSec: 0 }));
  const timerStateRef = useRef(timerState);
  timerStateRef.current = timerState;

  const [muted, setMuted] = useState(false);
  const [metronomeMuted, setMetronomeMuted] = useState(false);
  const [bpmOverrides, setBpmOverrides] = useState({});
  const [activeBeat, setActiveBeat] = useState(0);
  const [reactionPrompt, setReactionPrompt] = useState(null);
  const [repCountsByIdx, setRepCountsByIdx] = useState({});
  const [volume, setVolume] = useState(() => config?.soundVolume ?? 0.8);
  const [isLocked, setIsLocked] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [activeEmbeddedMedia, setActiveEmbeddedMedia] = useState(null);
  const [blockedPopupMedia, setBlockedPopupMedia] = useState(null);
  const [nativeWebViewOpen, setNativeWebViewOpen] = useState(false);
  const [tabExpanded, setTabExpanded] = useState(false);
  const [sidePanelActive, setSidePanelActive] = useState(() => isSidePanelCompanionActive());
  const docPipSupported = useMemo(() => isDocumentPipSupported(), []);
  const videoPipSupported = useMemo(() => !docPipSupported && isVideoPipSupported(), [docPipSupported]);
  const pipSupported = docPipSupported || videoPipSupported;
  const [pipState, setPipState] = useState(null); // null | { win, container } (Document PiP)
  const [videoPipActive, setVideoPipActive] = useState(false); // Canvas Video PiP (works on HTTP LAN)
  const pipWinRef = useRef(null);
  const videoPipCtrlRef = useRef(null);
  const pipSnapshotRef = useRef({});
  const isAnyPipOpen = Boolean(pipState || videoPipActive);
  const [flash, setFlash] = useState(null);
  const [startedAtIso, setStartedAtIso] = useState(null);
  const [completedAtIso, setCompletedAtIso] = useState(null);
  const [savedSessionId, setSavedSessionId] = useState(null);
  const [sessionNotes, setSessionNotes] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [sessionPerformance, setSessionPerformance] = useState(null);
  const [sessionCelebration, setSessionCelebration] = useState(null);
  const [bpmSaving, setBpmSaving] = useState(false);
  const [bpmSavedToRoutine, setBpmSavedToRoutine] = useState(false);
  const [bpmSaveError, setBpmSaveError] = useState('');
  const [sharingCard, setSharingCard] = useState(false);

  const flashTimerRef = useRef(null);
  const tickerRef = useRef(null);
  const lastSpokenHalfwayRef = useRef(null);
  const metronomeSchedulerRef = useRef(null);
  const reactionTimerRef = useRef(null);
  const lastPhaseMarkerRef = useRef(null);
  const repCountsRef = useRef({});
  repCountsRef.current = repCountsByIdx;
  const bpmOverridesRef = useRef({});
  bpmOverridesRef.current = bpmOverrides;
  const mediaAutoOpenedRef = useRef(false);
  const lastAutoOpenKeyRef = useRef(null);
  const popupWindowRef = useRef(null);
  const popupAutoOpenedRef = useRef(false);
  const nativeWebViewOpenRef = useRef(false);
  nativeWebViewOpenRef.current = nativeWebViewOpen;
  const nativeWebViewAutoOpenedRef = useRef(false);

  const closeNativeWebViewIfAutoOpened = useCallback(() => {
    if (nativeWebViewAutoOpenedRef.current && nativeWebViewOpenRef.current) {
      closeNativeEmbeddedWebView();
      nativeWebViewOpenRef.current = false;
      setNativeWebViewOpen(false);
    }
    nativeWebViewAutoOpenedRef.current = false;
  }, []);

  const closeNativeWebViewNow = useCallback(() => {
    if (nativeWebViewOpenRef.current || nativeWebViewAutoOpenedRef.current) {
      closeNativeEmbeddedWebView();
    }
    nativeWebViewOpenRef.current = false;
    nativeWebViewAutoOpenedRef.current = false;
    setNativeWebViewOpen(false);
  }, []);

  const closePopupIfAutoOpened = useCallback(() => {
    if (popupWindowRef.current) {
      closeFloatingMediaWindow(popupWindowRef.current);
      popupWindowRef.current = null;
      try {
        window.focus();
      } catch {
        // ignore focus error
      }
    }
    popupAutoOpenedRef.current = false;
    setBlockedPopupMedia(null);
  }, []);

  const closePip = useCallback(() => {
    if (pipWinRef.current) {
      closeDocumentPipWindow(pipWinRef.current);
      pipWinRef.current = null;
    }
    setPipState(null);
    if (videoPipCtrlRef.current) {
      videoPipCtrlRef.current.close();
    }
    setVideoPipActive(false);
  }, []);

  const openPip = useCallback(async () => {
    if (!pipSupported) return false;
    if (docPipSupported) {
      if (pipWinRef.current && !pipWinRef.current.closed) {
        try {
          pipWinRef.current.focus?.();
        } catch {
          // ignore focus error
        }
        return true;
      }
      const res = await openDocumentPipWindow({
        width: DEFAULT_PIP_WIDTH,
        height: DEFAULT_PIP_HEIGHT,
        title: routine?.name ? `${routine.name} · JSCTrainer` : 'JSCTrainer Mini-Timer',
        onClose: () => {
          pipWinRef.current = null;
          setPipState(null);
        }
      });
      if (res.opened) {
        pipWinRef.current = res.win;
        setPipState({ win: res.win, container: res.container });
        return true;
      }
      return false;
    }

    if (videoPipSupported && videoPipCtrlRef.current) {
      if (videoPipCtrlRef.current.isOpen()) {
        setVideoPipActive(true);
        return true;
      }
      const res = await videoPipCtrlRef.current.open(pipSnapshotRef.current);
      if (res.opened) {
        setVideoPipActive(true);
        return true;
      }
    }
    return false;
  }, [pipSupported, docPipSupported, videoPipSupported, routine?.name]);

  const togglePip = useCallback(() => {
    const isDocOpen = Boolean(pipWinRef.current && !pipWinRef.current.closed);
    const isVidOpen = Boolean(videoPipCtrlRef.current?.isOpen());
    if (isDocOpen || isVidOpen) {
      closePip();
    } else {
      openPip();
    }
  }, [closePip, openPip]);

  // Pre-warm Canvas Video PiP stream when Document PiP is unavailable (e.g. plain HTTP LAN)
  useEffect(() => {
    if (!videoPipSupported || sidePanelActive) return undefined;
    const ctrl = createVideoPipController({
      onClose: () => setVideoPipActive(false)
    });
    videoPipCtrlRef.current = ctrl;
    ctrl.prewarm(pipSnapshotRef.current);
    return () => {
      ctrl.destroy();
      if (videoPipCtrlRef.current === ctrl) {
        videoPipCtrlRef.current = null;
      }
      setVideoPipActive(false);
    };
  }, [videoPipSupported, sidePanelActive]);

  const openMediaResource = useCallback(
    (media, { isAuto = false } = {}) => {
      if (!media || !media.item) return false;

      // Native Android Capacitor: render webpages/PDFs/popup links in top-level native WebView
      // (bypasses X-Frame-Options & CSP frame-ancestors with docked live workout header)
      if (shouldUseNativeEmbeddedWebView({ isAndroidNative: isNativeAndroid(), media })) {
        if (mediaAutoOpenedRef.current) {
          mediaAutoOpenedRef.current = false;
          setActiveEmbeddedMedia(null);
        }
        const curState = timerStateRef.current;
        const curIv = curState?.queue?.[curState.currentIdx] || null;
        const prep = curState?.status === TIMER_STATUS.PREP;
        const resolved = curIv ? resolveType(curIv.type, curIv.customColor) : { label: '', color: '#6c63ff' };
        const remSec = prep
          ? Math.ceil((curState?.prepRemainingMs || 0) / 1000)
          : Math.ceil((curState?.intervalRemainingMs || 0) / 1000);
        const isPaused = curState?.status !== TIMER_STATUS.RUNNING && curState?.status !== TIMER_STATUS.PREP;

        nativeWebViewAutoOpenedRef.current = Boolean(isAuto);
        nativeWebViewOpenRef.current = true;
        setNativeWebViewOpen(true);
        openNativeEmbeddedWebView({
          url: media.item.url,
          title: media.item.title || '',
          showWorkoutControls: true,
          timerText: formatTimeMMSS(remSec),
          intervalLabel: prep
            ? (t('Playback.GetReady') || 'Get Ready')
            : (curIv?.description || resolved.label || routine?.name || ''),
          isPaused,
          accentColor: prep ? '#fbbf24' : resolved.color
        }).then((res) => {
          if (!res?.opened) {
            nativeWebViewOpenRef.current = false;
            nativeWebViewAutoOpenedRef.current = false;
            setNativeWebViewOpen(false);
          }
        });
        return true;
      }

      // Chrome/Edge Side Panel Companion Extension: open webpages/PDFs/popup links in main tab
      if (shouldUseSidePanelCompanion({ isCompanionActive: sidePanelActive, media })) {
        if (mediaAutoOpenedRef.current) {
          mediaAutoOpenedRef.current = false;
          setActiveEmbeddedMedia(null);
        }
        const res = openUrlInSidePanelCompanion(media.item.url, media.item.title || '');
        if (res.sent) {
          setBlockedPopupMedia(null);
          return true;
        }
      }

      const isPopup = media.kind === 'link' && shouldAutoOpenInPopup(media.item);
      if (isPopup) {
        if (mediaAutoOpenedRef.current) {
          mediaAutoOpenedRef.current = false;
          setActiveEmbeddedMedia(null);
        }
        // Trigger Always-on-Top Mini-Timer PiP first while click gesture is active,
        // then open the external website in a full-size reusable browser tab.
        const pipOpenAlready = Boolean((pipWinRef.current && !pipWinRef.current.closed) || videoPipCtrlRef.current?.isOpen());
        if (pipSupported && !pipOpenAlready) {
          openPip();
        }
        const res = openFloatingMediaWindow(media.item.url, popupWindowRef.current);
        if (res.opened) {
          popupWindowRef.current = res.win;
          popupAutoOpenedRef.current = Boolean(isAuto);
          setBlockedPopupMedia(null);
          return true;
        }
        popupWindowRef.current = null;
        popupAutoOpenedRef.current = false;
        setBlockedPopupMedia(media);
        return false;
      }

      closePopupIfAutoOpened();
      closeNativeWebViewIfAutoOpened();
      mediaAutoOpenedRef.current = Boolean(isAuto);
      setActiveEmbeddedMedia(media);
      return true;
    },
    [closePopupIfAutoOpened, closeNativeWebViewIfAutoOpened, pipSupported, openPip, resolveType, routine?.name, t, sidePanelActive]
  );

  useEffect(() => subscribeSidePanelCompanion(setSidePanelActive), []);

  // Prefetch embeddability headers for webpage links so popup fallback is instant & gesture-safe
  useEffect(() => {
    if (queue && queue.length > 0) {
      prefetchEmbeddabilityForItems(queue);
    }
  }, [queue]);

  const syncAutoOpenForState = useCallback(
    (nextState, { force = false } = {}) => {
      if (!nextState || nextState.status !== TIMER_STATUS.RUNNING) return;
      const idx = nextState.currentIdx;
      const key = `${idx}`;
      if (!force && lastAutoOpenKeyRef.current === key) return;
      lastAutoOpenKeyRef.current = key;
      const iv = nextState.queue?.[idx];
      const autoMedia = iv ? getAutoOpenMediaItem(iv) : null;
      if (autoMedia) {
        openMediaResource(autoMedia, { isAuto: true });
      } else {
        if (mediaAutoOpenedRef.current) {
          mediaAutoOpenedRef.current = false;
          setActiveEmbeddedMedia(null);
        }
        closePopupIfAutoOpened();
        closeNativeWebViewIfAutoOpened();
      }
    },
    [openMediaResource, closePopupIfAutoOpened, closeNativeWebViewIfAutoOpened]
  );

  const effectiveSoundVol = muted || config?.soundEnabled === false ? 0 : volume;
  const effectiveVoiceVol = muted || !config?.voiceEnabled ? 0 : config?.voiceVolume ?? volume;

  const showFlash = useCallback((color, customLabel) => {
    clearTimeout(flashTimerRef.current);
    setFlash({ color: color || 'var(--primary)', label: customLabel });
    flashTimerRef.current = setTimeout(() => setFlash(null), 1800);
  }, []);

  const vibrateSafe = useCallback(
    (pattern) => {
      if (config?.vibrationEnabled !== false && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore
        }
      }
    },
    [config?.vibrationEnabled]
  );

  const announceInterval = useCallback(
    (iv, nextIv) => {
      if (!iv) return;
      const resolved = resolveType(iv.type, iv.customColor);
      const soundKey = iv.sound || resolved.sound || 'bell';
      playIntervalChange(soundKey, effectiveSoundVol);
      vibrateSafe([110, 50, 110]);

      if (effectiveVoiceVol > 0) {
        const lang = config?.language || 'en';
        const exerciseText = iv.description || resolved.label;
        const nextText = nextIv ? nextIv.description || resolveType(nextIv.type, nextIv.customColor).label : '';
        const spoken =
          lang === 'es'
            ? `${resolved.label}: ${exerciseText}${nextText ? `. Siguiente: ${nextText}` : ''}`
            : `${resolved.label}: ${exerciseText}${nextText ? `. Next: ${nextText}` : ''}`;
        speakText(spoken, { language: lang, volume: effectiveVoiceVol });
      }
    },
    [resolveType, effectiveSoundVol, effectiveVoiceVol, config?.language, vibrateSafe]
  );

  const saveCompletedSession = useCallback(
    (finalState, status = 'completed', customNotes = '') => {
      if (!routine) return;
      const completedAt = new Date().toISOString();
      setCompletedAtIso(completedAt);
      const totalPlannedSec = queue.reduce((s, iv) => s + intervalToSeconds(iv), 0);
      const actualSec = Math.max(1, Math.round(finalState.elapsedTotalMs / 1000));
      const uniqueBlocksCompleted = new Set(
        queue.slice(0, finalState.currentIdx + (status === 'completed' ? 1 : 0))
          .filter((iv) => iv.baseSectionId)
          .map((iv) => iv.baseSectionId)
      ).size;

      const repSummaryLines = Object.entries(repCountsRef.current || {})
        .filter(([, count]) => Number(count) > 0)
        .map(([idxStr, count]) => {
          const ivItem = queue[Number(idxStr)];
          const rc = getToolByType(ivItem, TOOL_TYPES.REP_COUNTER);
          const unit = rc?.config?.unitLabel || 'Reps';
          const ivName = ivItem?.description || resolveType(ivItem?.type).label;
          return `${ivName}: ${count} ${unit}`;
        });
      const combinedNotes = [customNotes, repSummaryLines.length > 0 ? repSummaryLines.join(' · ') : '']
        .filter(Boolean)
        .join('\n');

      const perf = collectSessionPerformance({
        queue,
        bpmOverrides: bpmOverridesRef.current,
        repCountsByIdx: repCountsRef.current
      });
      setSessionPerformance(perf);
      setBpmSavedToRoutine(false);
      setBpmSaveError('');

      const persistedPerf =
        perf.bpmSummary || perf.repSummary
          ? {
              ...(perf.bpmSummary ? { bpmSummary: perf.bpmSummary } : {}),
              ...(perf.repSummary ? { repSummary: perf.repSummary } : {})
            }
          : null;

      const overtimeTotalSec = Math.round((finalState.overtimeTotalMs || 0) / 1000);
      const intervalLog = Array.isArray(finalState.intervalLog) ? finalState.intervalLog : [];

      const sessionPayload = {
        routineId: routine.id,
        routineName: routine.name,
        activity: routine.activity,
        sessionType: 'routine',
        startedAt: startedAtIso || completedAt,
        completedAt,
        totalDurationSec: actualSec,
        plannedDurationSec: totalPlannedSec,
        intervalCount: queue.length,
        completedIntervals: status === 'completed' ? queue.length - finalState.skippedCount : finalState.completedCount,
        skippedIntervals: finalState.skippedCount,
        completedBlocks: uniqueBlocksCompleted,
        status,
        notes: combinedNotes,
        ...(overtimeTotalSec > 0 ? { overtimeTotalSec } : {}),
        ...(intervalLog.length > 0 ? { intervalLog } : {}),
        ...(persistedPerf ? { performance: persistedPerf } : {})
      };

      getSessions(null, null)
        .catch(() => [])
        .then((priorSessions) => {
          const optimisticCelebration = computeSessionCelebration({
            previousSessions: priorSessions,
            currentSession: { ...sessionPayload, id: '__pending__' },
            config
          });
          setSessionCelebration(optimisticCelebration);

          return createSession(sessionPayload).then((saved) => {
            if (saved?.id) setSavedSessionId(saved.id);
            trackProductEvent(ANALYTICS_EVENTS.SESSION_SAVED, { status, durationSec: actualSec });
            const finalCelebration = computeSessionCelebration({
              previousSessions: priorSessions,
              currentSession: saved || sessionPayload,
              config
            });
            setSessionCelebration(finalCelebration);
          });
        })
        .catch((err) => console.error('Failed to save session:', err));
    },
    [routine, queue, startedAtIso, config, resolveType]
  );

  // Enforce strict no-ads mode during active workout route
  useEffect(() => {
    adsService.syncRouteAndWorkoutState('/playback', true);
    return () => {
      adsService.syncRouteAndWorkoutState('/', false);
    };
  }, []);

  // Load routine
  useEffect(() => {
    setLoading(true);
    getRoutine(id)
      .then((r) => {
        setRoutine(r);
        const flat = flattenRoutineItems(r);
        setQueue(flat);
        const prepSec = Number(config?.prepTimeSec ?? 0);
        const initial = createTimerState(flat, { prepSec, manualAdvance: Boolean(r.manualAdvance) });
        setTimerState(initial);
        timerStateRef.current = initial;
      })
      .catch(() => navigate('/play-today'))
      .finally(() => setLoading(false));

    return () => {
      clearInterval(tickerRef.current);
      clearTimeout(flashTimerRef.current);
      clearTimeout(reactionTimerRef.current);
      if (metronomeSchedulerRef.current) {
        metronomeSchedulerRef.current.stop();
      }
      stopSpeaking();
      releaseWakeLock();
      clearMediaSession();
      stopNativeWorkoutService();
      closeNativeWebViewNow();
      closePip();
    };
  }, [id, navigate, closePip, closeNativeWebViewNow]);

  const processEvents = useCallback(
    (events, nextState) => {
      for (const ev of events) {
        if (ev.type === 'countdown_tick' || ev.type === 'pre_change_tick') {
          playCountdownTick(effectiveSoundVol, ev.seconds === 1);
          if (config?.voiceTimeRemaining && effectiveVoiceVol > 0 && ev.seconds <= 5) {
            speakText(String(ev.seconds), {
              language: config?.language || 'en',
              volume: effectiveVoiceVol,
              interrupt: false
            });
          }
        } else if (ev.type === 'interval_start' || ev.type === 'interval_change') {
          const iv = ev.interval;
          const nextIv = nextState.queue[ev.index + 1] || null;
          const resolved = resolveType(iv.type, iv.customColor);
          announceInterval(iv, nextIv);
          sendBackgroundNotification(
            `${routine?.name || 'JSCTrainer'} · ${resolved.label}`,
            iv.description || formatTimeMMSS(intervalToSeconds(iv))
          );

          if (iv.inSection) {
            const secLabel = iv.sectionBreadcrumbText || iv.sectionName;
            showFlash(resolved.color, `⚡ ${secLabel.toUpperCase()}: ${resolved.label.toUpperCase()}`);
          } else {
            showFlash(resolved.color, `${resolved.label.toUpperCase()}`);
          }
        } else if (ev.type === 'interval_target_reached') {
          const iv = ev.interval;
          const resolved = resolveType(iv?.type, iv?.customColor);
          const soundKey = iv?.sound || resolved.sound || 'bell';
          playIntervalChange(soundKey, effectiveSoundVol);
          vibrateSafe([120, 60, 120]);
          if (effectiveVoiceVol > 0) {
            const msg =
              config?.language === 'es'
                ? 'Tiempo cumplido. Pulsa siguiente cuando estés listo.'
                : 'Target time reached. Tap next when ready.';
            speakText(msg, { language: config?.language || 'en', volume: effectiveVoiceVol });
          }
          showFlash('#10b981', `🔔 ${t('Playback.TargetReachedFlash') || 'TIME UP · +OVERTIME'}`);
        } else if (ev.type === 'complete') {
          playComplete(effectiveSoundVol);
          vibrateSafe([150, 80, 150, 80, 250]);
          releaseWakeLock();
          clearMediaSession();
          trackProductEvent(ANALYTICS_EVENTS.ROUTINE_COMPLETED, {
            category: routine?.category || routine?.activity || 'custom',
            difficulty: routine?.difficulty || 'intermediate',
            durationSec: Math.round(nextState.elapsedTotalMs / 1000)
          });
          adsService.recordCompletedWorkoutTransition();
          if (effectiveVoiceVol > 0) {
            const msg = config?.language === 'es' ? 'Entrenamiento completado' : 'Workout complete';
            speakText(msg, { language: config?.language || 'en', volume: effectiveVoiceVol });
          }
          sendBackgroundNotification(
            routine?.name || 'JSCTrainer',
            t('Playback.Complete')
          );
          showFlash('var(--primary)', `🏆 ${t('Playback.Complete')}`);
          saveCompletedSession(nextState, 'completed');
        }
      }
    },
    [
      effectiveSoundVol,
      effectiveVoiceVol,
      config?.voiceTimeRemaining,
      config?.language,
      resolveType,
      announceInterval,
      routine?.name,
      showFlash,
      vibrateSafe,
      saveCompletedSession,
      t
    ]
  );

  // High-precision reconciliation tick (100ms UI poll + visibilitychange reconciliation)
  const reconcileClock = useCallback(() => {
    const cur = timerStateRef.current;
    if (cur.status !== TIMER_STATUS.RUNNING && cur.status !== TIMER_STATUS.PREP) return;

    const preWarn = Number(config?.preChangeWarningSec ?? 3);
    const { state: next, events } = advanceTimerState(cur, Date.now(), preWarn);

    // Optional remaining-time speech halfway or at 10s
    if (
      next.status === TIMER_STATUS.RUNNING &&
      config?.voiceTimeRemaining &&
      effectiveVoiceVol > 0 &&
      next.intervalDurationMs >= 20000
    ) {
      const remSec = Math.ceil(next.intervalRemainingMs / 1000);
      const marker = `${next.currentIdx}_${remSec}`;
      if (remSec === 10 && lastSpokenHalfwayRef.current !== marker) {
        lastSpokenHalfwayRef.current = marker;
        const phrase = config?.language === 'es' ? '10 segundos' : '10 seconds left';
        speakText(phrase, { language: config?.language || 'en', volume: effectiveVoiceVol });
      }
    }

    timerStateRef.current = next;
    setTimerState(next);
    if (events.length > 0) {
      processEvents(events, next);
    }

    // Per-interval runtime tools: periodic_cue, tempo_pacer, breathing_pacer
    if (cur.status === TIMER_STATUS.RUNNING && next.status === TIMER_STATUS.RUNNING && cur.currentIdx === next.currentIdx) {
      const curIv = next.queue[next.currentIdx];
      const prevElapsedMs = Math.max(0, cur.intervalDurationMs - cur.intervalRemainingMs);
      const nextElapsedMs = Math.max(0, next.intervalDurationMs - next.intervalRemainingMs);
      const lang = config?.language || 'en';

      // 1. Periodic & midpoint cues
      const periodicTool = getToolByType(curIv, TOOL_TYPES.PERIODIC_CUE);
      if (periodicTool) {
        const cueEvents = getPeriodicCueEvents(prevElapsedMs, nextElapsedMs, intervalToSeconds(curIv), periodicTool.config);
        for (const cev of cueEvents) {
          if (periodicTool.config.cueMode !== 'voice' && effectiveSoundVol > 0) {
            playSoundByKey(periodicTool.config.sound || 'chime', effectiveSoundVol);
          }
          vibrateSafe([75]);
          const fallbackMid = lang === 'es' ? 'Mitad del intervalo' : 'Halfway';
          const cueText = cev.kind === 'midpoint'
            ? (cev.label || fallbackMid)
            : (lang === 'es' ? `${cev.stepSec} segundos` : `${cev.stepSec} seconds`);
          showFlash('#fbbf24', `🔔 ${cueText}`);
          if (periodicTool.config.cueMode !== 'sound' && effectiveVoiceVol > 0) {
            speakText(cueText, { language: lang, volume: effectiveVoiceVol, interrupt: false });
          }
        }
      }

      // 2. Phase pacers (tempo_pacer & breathing_pacer)
      const tempoTool = getToolByType(curIv, TOOL_TYPES.TEMPO_PACER);
      const breathTool = getToolByType(curIv, TOOL_TYPES.BREATHING_PACER);
      const phaseEntries = [
        tempoTool ? { kind: TOOL_TYPES.TEMPO_PACER, tool: tempoTool } : null,
        breathTool ? { kind: TOOL_TYPES.BREATHING_PACER, tool: breathTool } : null
      ].filter(Boolean);

      for (const entry of phaseEntries) {
        const ps = computePhaseState(entry.tool.config.phases, nextElapsedMs);
        const marker = `${next.currentIdx}_${entry.kind}_${ps.cycleIndex}_${ps.phaseIndex}`;
        if (lastPhaseMarkerRef.current !== marker) {
          const isVeryFirstStart = ps.cycleIndex === 1 && nextElapsedMs < 350 && !lastPhaseMarkerRef.current?.startsWith(`${next.currentIdx}_${entry.kind}_`);
          lastPhaseMarkerRef.current = marker;
          if (!isVeryFirstStart && entry.tool.config.cueMode !== 'visual') {
            if (entry.tool.config.cueMode !== 'voice' && effectiveSoundVol > 0) {
              if (entry.tool.config.sound === 'click') {
                playMetronomeBeat('click', effectiveSoundVol, ps.phaseIndex === 0);
              } else {
                playSoundByKey(entry.tool.config.sound || 'soft', effectiveSoundVol * 0.85);
              }
            }
            if ((entry.tool.config.cueMode === 'voice' || entry.tool.config.cueMode === 'both') && effectiveVoiceVol > 0) {
              const phaseWords = entry.kind === TOOL_TYPES.BREATHING_PACER
                ? (lang === 'es' ? ['Inhala', 'Mantén', 'Exhala', 'Pausa'] : ['Inhale', 'Hold', 'Exhale', 'Pause'])
                : (lang === 'es' ? ['Baja', 'Mantén', 'Sube', 'Arriba'] : ['Lower', 'Hold', 'Drive', 'Pause']);
              speakText(phaseWords[ps.phaseIndex] || '', { language: lang, volume: effectiveVoiceVol, interrupt: true });
            }
          }
        }
      }
    }
  }, [config?.preChangeWarningSec, config?.voiceTimeRemaining, config?.language, effectiveVoiceVol, effectiveSoundVol, processEvents, showFlash, vibrateSafe]);

  useEffect(() => {
    const active = timerState.status === TIMER_STATUS.RUNNING || timerState.status === TIMER_STATUS.PREP;
    if (!active) {
      clearInterval(tickerRef.current);
      return;
    }

    tickerRef.current = setInterval(reconcileClock, 100);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        reconcileClock();
        if (config?.keepAwake !== false) requestWakeLock();
      }
    };
    const onFocus = () => reconcileClock();

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(tickerRef.current);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFocus);
    };
  }, [timerState.status, reconcileClock, config?.keepAwake]);

  // Controls
  const handleStart = () => {
    if (!queue.length) return;
    requestNotificationPermission();
    requestNativeNotificationPermission();
    if (config?.keepAwake !== false) requestWakeLock();
    setStartedAtIso(new Date().toISOString());
    setSavedSessionId(null);
    setSessionNotes('');
    setNotesSaved(false);
    setSessionPerformance(null);
    setSessionCelebration(null);
    setBpmSavedToRoutine(false);
    setBpmSaveError('');

    const next = startTimerState(timerStateRef.current, Date.now());
    timerStateRef.current = next;
    setTimerState(next);

    // Auto-launch Always-on-Top Mini-Timer PiP on Start (user gesture) when routine uses external/non-embeddable links
    // (Skipped when running inside the Chrome/Edge Side Panel Companion since JSCTrainer is already docked.)
    const pipOpenAlready = Boolean((pipWinRef.current && !pipWinRef.current.closed) || videoPipCtrlRef.current?.isOpen());
    if (
      !sidePanelActive &&
      pipSupported &&
      routineHasExternalOrNonEmbeddableLinks(queue) &&
      !pipOpenAlready
    ) {
      openPip();
    }

    const firstIv = queue[0];
    trackProductEvent(ANALYTICS_EVENTS.ROUTINE_STARTED, {
      category: routine?.category || routine?.activity || 'custom',
      difficulty: routine?.difficulty || 'intermediate',
      intervalCount: queue.length
    });
    startNativeWorkoutService({
      routineName: routine?.name || 'JSCTrainer',
      exerciseName: firstIv?.description || resolveType(firstIv?.type).label,
      remainingText: formatTimeMMSS(intervalToSeconds(firstIv)),
      isPaused: false
    });

    if (next.status === TIMER_STATUS.RUNNING) {
      const firstIv = queue[0];
      const resolved = resolveType(firstIv.type, firstIv.customColor);
      announceInterval(firstIv, queue[1] || null);
      showFlash(resolved.color, firstIv.inSection ? `⚡ ${firstIv.sectionBreadcrumbText}: ${resolved.label}` : resolved.label);
      syncAutoOpenForState(next, { force: true });
    } else {
      playCountdownTick(effectiveSoundVol, false);
      showFlash('var(--primary)', t('Playback.GetReady') || 'GET READY');
    }
  };

  const handlePause = useCallback(() => {
    clearTimeout(reactionTimerRef.current);
    setReactionPrompt(null);
    if (metronomeSchedulerRef.current) {
      metronomeSchedulerRef.current.stop();
    }
    setActiveBeat(0);
    const next = pauseTimerState(timerStateRef.current, Date.now());
    timerStateRef.current = next;
    setTimerState(next);
    stopSpeaking();
    releaseWakeLock();
  }, []);

  const handleResume = useCallback(() => {
    if (config?.keepAwake !== false) requestWakeLock();
    const next = resumeTimerState(timerStateRef.current, Date.now());
    timerStateRef.current = next;
    setTimerState(next);
  }, [config?.keepAwake]);

  const handleRestartInterval = () => {
    lastAutoOpenKeyRef.current = null;
    const next = restartCurrentInterval(timerStateRef.current, Date.now());
    timerStateRef.current = next;
    setTimerState(next);
    syncAutoOpenForState(next, { force: true });
  };

  const handleCompleteManualInterval = useCallback(() => {
    const cur = timerStateRef.current;
    const next = jumpToInterval(cur, cur.currentIdx + 1, Date.now(), { markSkipped: false, markCompleted: true });
    timerStateRef.current = next;
    setTimerState(next);
    if (next.status === TIMER_STATUS.DONE) {
      closePopupIfAutoOpened();
      playComplete(effectiveSoundVol);
      releaseWakeLock();
      clearMediaSession();
      adsService.recordCompletedWorkoutTransition();
      saveCompletedSession(next, 'completed');
    } else {
      const iv = next.queue[next.currentIdx];
      announceInterval(iv, next.queue[next.currentIdx + 1] || null);
      syncAutoOpenForState(next);
    }
  }, [announceInterval, effectiveSoundVol, saveCompletedSession, closePopupIfAutoOpened, syncAutoOpenForState]);

  const handleSkipInterval = useCallback(() => {
    trackProductEvent(ANALYTICS_EVENTS.INTERVAL_SKIPPED, {});
    const cur = timerStateRef.current;
    const next = jumpToInterval(cur, cur.currentIdx + 1, Date.now(), { markSkipped: true });
    timerStateRef.current = next;
    setTimerState(next);
    if (next.status === TIMER_STATUS.DONE) {
      closePopupIfAutoOpened();
      playComplete(effectiveSoundVol);
      releaseWakeLock();
      clearMediaSession();
      saveCompletedSession(next, 'completed');
    } else {
      const iv = next.queue[next.currentIdx];
      announceInterval(iv, next.queue[next.currentIdx + 1] || null);
      syncAutoOpenForState(next);
    }
  }, [announceInterval, effectiveSoundVol, saveCompletedSession, closePopupIfAutoOpened, syncAutoOpenForState]);

  const handlePrevInterval = useCallback(() => {
    const cur = timerStateRef.current;
    const next = jumpToInterval(cur, Math.max(0, cur.currentIdx - 1), Date.now(), { markSkipped: false });
    timerStateRef.current = next;
    setTimerState(next);
    const iv = next.queue[next.currentIdx];
    announceInterval(iv, next.queue[next.currentIdx + 1] || null);
    syncAutoOpenForState(next);
  }, [announceInterval, syncAutoOpenForState]);

  const resetToIdle = () => {
    clearInterval(tickerRef.current);
    clearTimeout(flashTimerRef.current);
    clearTimeout(reactionTimerRef.current);
    if (metronomeSchedulerRef.current) {
      metronomeSchedulerRef.current.stop();
    }
    setActiveBeat(0);
    setBpmOverrides({});
    setReactionPrompt(null);
    setRepCountsByIdx({});
    lastPhaseMarkerRef.current = null;
    mediaAutoOpenedRef.current = false;
    lastAutoOpenKeyRef.current = null;
    setActiveEmbeddedMedia(null);
    closePopupIfAutoOpened();
    closeNativeWebViewNow();
    closePip();
    stopSpeaking();
    releaseWakeLock();
    clearMediaSession();
    stopNativeWorkoutService();
    setFlash(null);
    setShowEndConfirm(false);
    setIsLocked(false);
    const prepSec = Number(config?.prepTimeSec ?? 0);
    const fresh = createTimerState(queue, { prepSec, manualAdvance: Boolean(routine?.manualAdvance) });
    timerStateRef.current = fresh;
    setTimerState(fresh);
  };

  const handleRequestFinish = () => {
    if (config?.confirmOnFinish !== false) {
      if (timerStateRef.current.status === TIMER_STATUS.RUNNING || timerStateRef.current.status === TIMER_STATUS.PREP) {
        handlePause();
      }
      setShowEndConfirm(true);
    } else {
      resetToIdle();
    }
  };

  const handleSavePartialAndExit = () => {
    trackProductEvent(ANALYTICS_EVENTS.ROUTINE_ABANDONED, {
      durationSec: Math.round(timerStateRef.current.elapsedTotalMs / 1000)
    });
    saveCompletedSession(timerStateRef.current, 'partial', sessionNotes);
    setShowEndConfirm(false);
    const doneState = { ...timerStateRef.current, status: TIMER_STATUS.DONE };
    timerStateRef.current = doneState;
    setTimerState(doneState);
  };

  const handleRestartRoutine = () => {
    resetToIdle();
    setTimeout(() => handleStart(), 50);
  };

  const handleSaveNotes = async () => {
    if (!savedSessionId) return;
    try {
      await updateSession(savedSessionId, { notes: sessionNotes });
      setNotesSaved(true);
    } catch {
      // ignore
    }
  };

  const handleSaveBpmToRoutine = async () => {
    if (!routine || !sessionPerformance?.bpmUpdates?.length || bpmSaving || bpmSavedToRoutine) return;
    setBpmSaving(true);
    setBpmSaveError('');
    try {
      const { items: nextItems, updatedCount } = applyBpmUpdatesToRoutineItems(
        routine.items || [],
        sessionPerformance.bpmUpdates
      );
      if (updatedCount > 0) {
        const updated = await updateRoutine(routine.id, {
          ...routine,
          items: nextItems
        });
        const nextRoutine = updated || { ...routine, items: nextItems };
        setRoutine(nextRoutine);
        setQueue(flattenRoutineItems(nextRoutine));
      }
      setBpmSavedToRoutine(true);
    } catch {
      setBpmSaveError(t('Victory.BpmSaveError') || 'Could not update BPM on this routine.');
    } finally {
      setBpmSaving(false);
    }
  };

  // MediaSession + Android ForegroundService synchronization
  useEffect(() => {
    const curIv = queue[timerState.currentIdx];
    if (!curIv || timerState.status === TIMER_STATUS.IDLE || timerState.status === TIMER_STATUS.DONE) {
      clearMediaSession();
      stopNativeWorkoutService();
      return;
    }
    const resolved = resolveType(curIv.type, curIv.customColor);
    const isPlaying = timerState.status === TIMER_STATUS.RUNNING || timerState.status === TIMER_STATUS.PREP;
    const remDisplay = formatTimeMMSS(
      timerState.status === TIMER_STATUS.PREP
        ? Math.ceil(timerState.prepRemainingMs / 1000)
        : Math.ceil(timerState.intervalRemainingMs / 1000)
    );
    updateMediaSession({
      title: curIv.description || resolved.label,
      artist: `${routine?.name || 'JSCTrainer'} · ${resolved.label}`,
      album: curIv.sectionBreadcrumbText || 'JSCTrainer',
      isPlaying,
      onPlay: handleResume,
      onPause: handlePause,
      onNext: handleSkipInterval,
      onPrev: handlePrevInterval
    });
    updateNativeWorkoutService({
      routineName: routine?.name || 'JSCTrainer',
      exerciseName: curIv.description || resolved.label,
      remainingText: remDisplay,
      isPaused: !isPlaying
    });
    if (nativeWebViewOpen) {
      updateNativeEmbeddedWebViewHeader({
        timerText: remDisplay,
        intervalLabel: timerState.status === TIMER_STATUS.PREP
          ? (t('Playback.GetReady') || 'Get Ready')
          : (curIv.description || resolved.label),
        isPaused: !isPlaying,
        accentColor: timerState.status === TIMER_STATUS.PREP ? '#fbbf24' : resolved.color
      });
    }
  }, [timerState.status, timerState.currentIdx, Math.ceil(timerState.intervalRemainingMs / 1000), queue, routine?.name, resolveType, handleResume, handlePause, handleSkipInterval, handlePrevInterval, nativeWebViewOpen, t]);

  useEffect(() => {
    let cleanupWorkout = () => {};
    let cleanupWebView = () => {};
    addNativeWorkoutActionListener((action) => {
      if (action === 'toggle_pause') {
        if (timerStateRef.current.status === TIMER_STATUS.PAUSED) handleResume();
        else handlePause();
      } else if (action === 'next') {
        handleSkipInterval();
      }
    }).then((fn) => {
      cleanupWorkout = fn;
    });
    addNativeWebViewActionListener((action) => {
      if (action === 'toggle_pause') {
        if (timerStateRef.current.status === TIMER_STATUS.PAUSED) handleResume();
        else if (timerStateRef.current.status === TIMER_STATUS.RUNNING || timerStateRef.current.status === TIMER_STATUS.PREP) handlePause();
      } else if (action === 'next') {
        handleSkipInterval();
      } else if (action === 'prev') {
        if (timerStateRef.current.currentIdx > 0) handlePrevInterval();
      } else if (action === 'closed') {
        nativeWebViewOpenRef.current = false;
        nativeWebViewAutoOpenedRef.current = false;
        setNativeWebViewOpen(false);
      }
    }).then((fn) => {
      cleanupWebView = fn;
    });
    return () => {
      cleanupWorkout();
      cleanupWebView();
    };
  }, [handleResume, handlePause, handleSkipInterval, handlePrevInterval]);

  const isPrep = timerState.status === TIMER_STATUS.PREP;
  const current = queue[timerState.currentIdx] || null;
  const nextIv = queue[timerState.currentIdx + 1] || null;
  const activeMode = !isPrep && current ? resolveIntervalMode(current, timerState.manualAdvance) : 'timed';
  const isManualInterval = activeMode === 'manual';
  const isConfirmInterval = activeMode === 'confirm';
  const isOvertime = !isPrep && Boolean(timerState.isOvertime);
  const overtimeSec = Math.floor((timerState.overtimeMs || 0) / 1000);
  const realCurrentIntervalElapsedSec = Math.floor((timerState.currentIntervalElapsedMs || 0) / 1000);

  const toggleLiveManualAdvance = () => {
    setTimerState((prev) => {
      const updated = { ...prev, manualAdvance: !prev.manualAdvance };
      timerStateRef.current = updated;
      return updated;
    });
  };
  const activeMetronome = !isPrep && current ? getActiveMetronomeTool(current) : null;
  const activeTempoTool = !isPrep && current ? getToolByType(current, TOOL_TYPES.TEMPO_PACER) : null;
  const activeBreathingTool = !isPrep && current ? getToolByType(current, TOOL_TYPES.BREATHING_PACER) : null;
  const activeReactionTool = !isPrep && current ? getToolByType(current, TOOL_TYPES.REACTION_CUE) : null;
  const activeRepCounter = !isPrep && current ? getToolByType(current, TOOL_TYPES.REP_COUNTER) : null;
  const activePeriodicTool = !isPrep && current ? getToolByType(current, TOOL_TYPES.PERIODIC_CUE) : null;
  const activeTablatureTool = !isPrep && current ? getToolByType(current, TOOL_TYPES.TABLATURE) : null;
  const hasActiveTablature = Boolean(activeTablatureTool && hasPlayableTabSource(activeTablatureTool.config));

  const roundMetronomeBpm = activeMetronome
    ? computeRoundMetronomeBpm(activeMetronome.config, current?.roundIndex || 1)
    : null;
  const effectiveMetronomeBpm = activeMetronome
    ? clampBpm(bpmOverrides[timerState.currentIdx] ?? roundMetronomeBpm)
    : null;

  // Auto-open configured link/file when an interval starts (and auto-close when leaving it)
  useEffect(() => {
    if (timerState.status === TIMER_STATUS.IDLE || timerState.status === TIMER_STATUS.DONE) {
      lastAutoOpenKeyRef.current = null;
      mediaAutoOpenedRef.current = false;
      setActiveEmbeddedMedia(null);
      closePopupIfAutoOpened();
      if (timerState.status === TIMER_STATUS.DONE) {
        closeNativeWebViewNow();
        closePip();
      }
      return;
    }

    if (timerState.status !== TIMER_STATUS.RUNNING || !current) {
      return;
    }

    syncAutoOpenForState(timerState);
  }, [timerState.status, timerState.currentIdx, current, syncAutoOpenForState, closePopupIfAutoOpened, closeNativeWebViewNow, closePip]);

  useEffect(() => () => {
    closePopupIfAutoOpened();
    closeNativeWebViewNow();
    closePip();
  }, [closePopupIfAutoOpened, closeNativeWebViewNow, closePip]);

  // Close expanded tablature modal if switching to an interval without tablature
  useEffect(() => {
    if (!hasActiveTablature && tabExpanded) {
      setTabExpanded(false);
    }
  }, [hasActiveTablature, tabExpanded]);

  // Keep Canvas Video PiP frame continuously updated when active (works on plain HTTP LAN)
  useEffect(() => {
    const curIv = queue[timerState.currentIdx] || null;
    const nextItem = queue[timerState.currentIdx + 1] || null;
    const prep = timerState.status === TIMER_STATUS.PREP;
    const resolved = curIv ? resolveType(curIv.type, curIv.customColor) : { label: '—', color: '#6c63ff', icon: '' };
    const nextRes = nextItem ? resolveType(nextItem.type, nextItem.customColor) : null;
    const remSec = prep
      ? Math.ceil(timerState.prepRemainingMs / 1000)
      : Math.ceil(timerState.intervalRemainingMs / 1000);
    const durSec = curIv ? intervalToSeconds(curIv) : 1;
    const elapsedSec = prep ? 0 : Math.max(0, durSec - timerState.intervalRemainingMs / 1000);
    const pct = prep
      ? Math.min(100, Math.round(((timerState.prepTotalMs - timerState.prepRemainingMs) / Math.max(1, timerState.prepTotalMs)) * 100))
      : durSec > 0
      ? Math.min(100, Math.round((elapsedSec / durSec) * 100))
      : 0;

    const snapshot = {
      theme: config?.theme || 'obsidian',
      accentColor: prep ? '#fbbf24' : resolved.color,
      typeLabel: prep ? (t('Playback.GetReady') || 'Prepare') : `${resolved.icon ? `${resolved.icon} ` : ''}${resolved.label}`,
      stepText: queue.length > 0 ? `${timerState.currentIdx + 1}/${queue.length}` : '',
      timerText: formatTimeMMSS(remSec),
      description: prep ? (routine?.name || '') : (curIv?.description || resolved.label || routine?.name || ''),
      routineName: routine?.name || '',
      nextText: nextItem && nextRes ? `${t('Playback.NextUp') || 'Next'}: ${nextItem.description || nextRes.label}` : '',
      intervalPct: pct,
      isPaused: timerState.status === TIMER_STATUS.PAUSED,
      metronomeBpm: !prep && activeMetronome ? effectiveMetronomeBpm : null,
      beatsPerBar: activeMetronome?.config?.beatsPerBar || 4,
      activeBeat,
      metronomeMuted
    };
    pipSnapshotRef.current = snapshot;
    if (videoPipCtrlRef.current) {
      videoPipCtrlRef.current.render(snapshot);
    }
  }, [
    queue,
    routine?.name,
    timerState.status,
    timerState.currentIdx,
    Math.ceil(timerState.intervalRemainingMs / 1000),
    Math.ceil(timerState.prepRemainingMs / 1000),
    activeMetronome,
    effectiveMetronomeBpm,
    activeBeat,
    metronomeMuted,
    config?.theme,
    resolveType,
    t
  ]);

  // Keep Document PiP theme synchronized if user switches theme
  useEffect(() => {
    if (pipState?.win && !pipState.win.closed && config?.theme) {
      try {
        pipState.win.document.documentElement.setAttribute('data-theme', config.theme);
      } catch {
        // ignore
      }
    }
  }, [pipState, config?.theme]);

  // Randomized reaction_cue scheduler when active interval is RUNNING
  useEffect(() => {
    clearTimeout(reactionTimerRef.current);
    setReactionPrompt(null);

    if (timerState.status !== TIMER_STATUS.RUNNING || !activeReactionTool) {
      return undefined;
    }

    let cancelled = false;
    const scheduleNextCue = () => {
      const { delayMs, command } = pickNextReactionCue(activeReactionTool.config);
      reactionTimerRef.current = setTimeout(() => {
        if (cancelled) return;
        const label = command || (t('Tools.ReactionGo') || 'GO!');
        setReactionPrompt({ text: label, ts: Date.now() });
        const mode = activeReactionTool.config.cueMode;
        if (mode !== 'voice' && mode !== 'visual' && effectiveSoundVol > 0) {
          playSoundByKey(activeReactionTool.config.sound || 'whistle', effectiveSoundVol);
        }
        vibrateSafe([80]);
        if (command && (mode === 'voice' || mode === 'both') && effectiveVoiceVol > 0) {
          speakText(command, { language: config?.language || 'en', volume: effectiveVoiceVol, interrupt: true });
        }
        scheduleNextCue();
      }, delayMs);
    };

    scheduleNextCue();
    return () => {
      cancelled = true;
      clearTimeout(reactionTimerRef.current);
    };
  }, [timerState.status, timerState.currentIdx, activeReactionTool, effectiveSoundVol, effectiveVoiceVol, config?.language, vibrateSafe, t]);

  // Synchronize Web Audio lookahead metronome with active interval & playback state
  useEffect(() => {
    if (
      timerState.status === TIMER_STATUS.RUNNING &&
      activeMetronome &&
      !metronomeMuted &&
      effectiveSoundVol > 0
    ) {
      if (!metronomeSchedulerRef.current) {
        metronomeSchedulerRef.current = createMetronomeScheduler({
          onBeat: ({ beatInBar }) => setActiveBeat(beatInBar)
        });
      }
      const params = {
        bpm: effectiveMetronomeBpm,
        beatsPerBar: activeMetronome.config.beatsPerBar,
        sound: activeMetronome.config.sound,
        accentFirst: activeMetronome.config.accentFirst,
        volume: Math.min(1, effectiveSoundVol * activeMetronome.config.volume)
      };
      if (metronomeSchedulerRef.current.isRunning()) {
        metronomeSchedulerRef.current.update(params);
      } else {
        metronomeSchedulerRef.current.start(params);
      }
    } else {
      if (metronomeSchedulerRef.current) {
        metronomeSchedulerRef.current.stop();
      }
      setActiveBeat(0);
    }
  }, [
    timerState.status,
    timerState.currentIdx,
    activeMetronome,
    effectiveMetronomeBpm,
    metronomeMuted,
    effectiveSoundVol
  ]);

  // Keyboard shortcuts for hands-free desktop / TV training
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (activeEmbeddedMedia) {
          mediaAutoOpenedRef.current = false;
          setActiveEmbeddedMedia(null);
          return;
        }
        if (showEndConfirm) {
          setShowEndConfirm(false);
          return;
        }
      }
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (showEndConfirm || activeEmbeddedMedia || timerStateRef.current.status === TIMER_STATUS.DONE) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'l') {
        e.preventDefault();
        setIsLocked((l) => !l);
        return;
      }
      if (key === 'm') {
        e.preventDefault();
        setMuted((m) => !m);
        return;
      }
      if (isLocked) return;

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        const st = timerStateRef.current.status;
        if (st === TIMER_STATUS.IDLE) handleStart();
        else if (st === TIMER_STATUS.RUNNING || st === TIMER_STATUS.PREP) handlePause();
        else if (st === TIMER_STATUS.PAUSED) handleResume();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (timerStateRef.current.status !== TIMER_STATUS.IDLE) {
          const curSt = timerStateRef.current;
          const curItem = curSt.queue?.[curSt.currentIdx];
          if (curItem?.completionMode === 'manual' || curSt.isOvertime) {
            handleCompleteManualInterval();
          } else {
            handleSkipInterval();
          }
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (timerStateRef.current.status !== TIMER_STATUS.IDLE && timerStateRef.current.currentIdx > 0) {
          handlePrevInterval();
        }
      } else if (key === 'r') {
        e.preventDefault();
        if (timerStateRef.current.status !== TIMER_STATUS.IDLE) handleRestartInterval();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeEmbeddedMedia, showEndConfirm, isLocked, handlePause, handleResume, handleSkipInterval, handleCompleteManualInterval, handlePrevInterval]);

  const handleSafeExit = () => {
    if (isLocked) return;
    const st = timerStateRef.current.status;
    if (st === TIMER_STATUS.RUNNING || st === TIMER_STATUS.PREP || st === TIMER_STATUS.PAUSED) {
      handleRequestFinish();
      return;
    }
    navigate('/play-today');
  };

  if (loading) {
    return (
      <div className="playback-immersive-wrap" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="skeleton skeleton-card" style={{ maxWidth: 560, width: '100%', height: 340 }} />
      </div>
    );
  }

  if (!routine || queue.length === 0) return null;

  const currentElapsedMs = Math.max(0, timerState.intervalDurationMs - timerState.intervalRemainingMs);
  const tempoPhaseState = activeTempoTool ? computePhaseState(activeTempoTool.config.phases, currentElapsedMs) : null;
  const breathingPhaseState = activeBreathingTool ? computePhaseState(activeBreathingTool.config.phases, currentElapsedMs) : null;
  const currentDurationSec = current ? intervalToSeconds(current) : 1;
  const manualElapsedSec = Math.floor((timerState.manualElapsedMs || 0) / 1000);
  const remainingSec = isPrep
    ? Math.ceil(timerState.prepRemainingMs / 1000)
    : isManualInterval
    ? manualElapsedSec
    : isOvertime
    ? overtimeSec
    : Math.ceil(timerState.intervalRemainingMs / 1000);

  const currentResolved = current ? resolveType(current.type, current.customColor) : { label: '—', color: 'var(--text-2)', icon: '' };
  const nextResolved = nextIv ? resolveType(nextIv.type, nextIv.customColor) : null;
  const currentImages = Array.isArray(current?.images) ? current.images : [];

  const totalRoutineSec = queue.reduce((s, iv) => s + intervalToSeconds(iv), 0);
  const elapsedPriorSec = queue.slice(0, timerState.currentIdx).reduce((s, iv) => s + intervalToSeconds(iv), 0);
  const currentIntervalElapsedSec = isPrep ? 0 : Math.max(0, currentDurationSec - timerState.intervalRemainingMs / 1000);
  const overallElapsedSec = elapsedPriorSec + currentIntervalElapsedSec;
  const totalRemainingSec = Math.max(0, Math.ceil(totalRoutineSec - overallElapsedSec));
  const overallPct = totalRoutineSec > 0 ? Math.min(100, Math.round((overallElapsedSec / totalRoutineSec) * 100)) : 0;
  const intervalPct = isPrep
    ? Math.min(100, Math.round(((timerState.prepTotalMs - timerState.prepRemainingMs) / Math.max(1, timerState.prepTotalMs)) * 100))
    : currentDurationSec > 0
    ? Math.min(100, Math.round((currentIntervalElapsedSec / currentDurationSec) * 100))
    : 0;

  let sectionElapsedSec = 0;
  let sectionTotalSec = 0;
  let sectionPct = 0;
  if (current?.inSection && current.sectionId) {
    const sectionIntervals = queue.filter((iv) => iv.sectionId === current.sectionId);
    sectionTotalSec = sectionIntervals.reduce((s, iv) => s + intervalToSeconds(iv), 0);
    const priorSecElapsed = queue
      .slice(0, timerState.currentIdx)
      .filter((iv) => iv.sectionId === current.sectionId)
      .reduce((s, iv) => s + intervalToSeconds(iv), 0);
    sectionElapsedSec = priorSecElapsed + currentIntervalElapsedSec;
    sectionPct = sectionTotalSec > 0 ? Math.min(100, Math.round((sectionElapsedSec / sectionTotalSec) * 100)) : 0;
  }

  const timerFontSize =
    config?.timerSize === 'xlarge' ? 'clamp(4rem, 12vw, 7rem)' : config?.timerSize === 'standard' ? 'clamp(2.8rem, 7vw, 4.2rem)' : undefined;

  const uniqueBlocksTotal = new Set(queue.filter((iv) => iv.baseSectionId).map((iv) => iv.baseSectionId)).size;

  // DONE Screen (Peak-End Victory Card + Streak/Goal + Live BPM Save)
  if (timerState.status === TIMER_STATUS.DONE) {
    const realElapsedSec = Math.max(1, Math.round(timerState.elapsedTotalMs / 1000));
    const cel = sessionCelebration;
    const bpmUpdates = sessionPerformance?.bpmUpdates || [];
    const maxBpm = sessionPerformance?.bpmSummary?.maxBpm || 0;
    const totalReps = sessionPerformance?.repSummary?.totalReps || 0;

    let peakBannerText = null;
    if (cel) {
      if (cel.headlineKey === 'new_bpm_record' && cel.bpmRecord) {
        peakBannerText = t('Victory.Headline_new_bpm_record', {
          bpm: cel.bpmRecord.currentMaxBpm,
          delta: cel.bpmRecord.delta
        });
      } else if (cel.headlineKey === 'new_reps_record' && cel.repsRecord) {
        peakBannerText = t('Victory.Headline_new_reps_record', {
          reps: cel.repsRecord.currentTotalReps,
          delta: cel.repsRecord.delta
        });
      } else if (cel.headlineKey === 'weekly_goal_reached') {
        peakBannerText = t('Victory.Headline_weekly_goal_reached', {
          done: cel.weekSessions,
          goal: cel.weeklySessionGoal
        });
      } else if (cel.headlineKey === 'new_streak_record') {
        peakBannerText = t('Victory.Headline_new_streak_record', {
          days: cel.currentStreak
        });
      } else if (cel.headlineKey === 'first_session') {
        peakBannerText = t('Victory.Headline_first_session');
      } else if (cel.headlineKey === 'streak_active') {
        peakBannerText = t('Victory.Headline_streak_active', {
          days: cel.currentStreak
        });
      }
    }

    return (
      <div className="playback-container">
        <div className="complete-card" style={{ maxWidth: 590, width: '100%' }}>
          <div className="complete-emoji" aria-hidden="true">
            {cel?.headlineKey === 'new_bpm_record' || cel?.headlineKey === 'new_reps_record'
              ? '🚀'
              : cel?.headlineKey === 'weekly_goal_reached'
              ? '🎯'
              : '🏆'}
          </div>

          {peakBannerText && (
            <div className="victory-badge">
              <TrophyIcon size={15} />
              <span>{peakBannerText}</span>
            </div>
          )}

          <h2 className="complete-title">{t('Playback.Complete')}</h2>
          <p className="complete-sub" style={{ marginBottom: 18 }}>
            <strong>{routine.name}</strong>
            {cel?.routineSessionCount > 1 && (
              <span> · {t('Victory.SessionNumber', { count: cel.routineSessionCount })}</span>
            )}
            {' · '}
            {completedAtIso ? new Date(completedAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
          </p>

          {/* Streak & Weekly Goal Progress Strip */}
          {cel && (
            <div className="victory-progress-strip">
              <div className="victory-strip-item">
                <div className="victory-strip-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <FlameIcon size={16} style={{ color: '#f59e0b' }} />
                    <span>{t('Victory.StreakLabel') || 'Current streak'}</span>
                  </span>
                  <strong style={{ color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                    {cel.currentStreak}d
                  </strong>
                </div>
                <div style={{ fontSize: '.76rem', color: 'var(--text-3)', textAlign: 'left' }}>
                  {t('Victory.BestStreak', { days: cel.bestStreak }) || `Best: ${cel.bestStreak}d`}
                </div>
              </div>

              <div className="victory-strip-item">
                <div className="victory-strip-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <TargetIcon size={16} style={{ color: 'var(--primary-text)' }} />
                    <span>{t('Victory.WeeklyGoal') || 'Weekly goal'}</span>
                  </span>
                  <strong style={{ color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                    {cel.weekSessions}/{cel.weeklySessionGoal}
                  </strong>
                </div>
                <div className="progress-track" style={{ height: 7, marginTop: 6 }}>
                  <div className="progress-fill overall" style={{ width: `${cel.weekGoalPct}%` }} />
                </div>
                <div style={{ fontSize: '.74rem', color: 'var(--text-3)', textAlign: 'left', marginTop: 4 }}>
                  {t('Victory.WeeklyMinutes', { done: cel.weekMinutes, goal: cel.weeklyMinutesGoal }) ||
                    `${cel.weekMinutes}/${cel.weeklyMinutesGoal} min`}
                </div>
              </div>
            </div>
          )}

          {/* Micro-Investment: 1-Click Save Live BPM Adjustments back to Routine */}
          {bpmUpdates.length > 0 && (
            <div className="victory-bpm-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span aria-hidden="true">🥁</span>
                <strong style={{ fontSize: '.94rem' }}>
                  {t('Victory.BpmSaveTitle') || 'You adjusted the metronome live'}
                </strong>
              </div>
              <p style={{ fontSize: '.8rem', color: 'var(--text-3)', margin: '0 0 10px' }}>
                {t('Victory.BpmSaveSubtitle') ||
                  'Save these BPM targets back to your routine so your next session starts right here.'}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {bpmUpdates.map((u) => (
                  <div key={u.intervalId} className="victory-bpm-row">
                    <span className="victory-bpm-label">{u.label}</span>
                    <span className="victory-bpm-diff">
                      <span style={{ color: 'var(--text-3)' }}>{u.oldBpm}</span>
                      {' → '}
                      <strong>{u.newBpm} BPM</strong>
                      <span
                        className="victory-delta-pill"
                        style={{
                          color: u.delta > 0 ? '#10b981' : '#f59e0b',
                          background: u.delta > 0 ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)'
                        }}
                      >
                        {u.delta > 0 ? `+${u.delta}` : u.delta}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              {bpmSaveError && (
                <div style={{ fontSize: '.78rem', color: 'var(--danger)', marginBottom: 8 }}>
                  {bpmSaveError}
                </div>
              )}
              <button
                type="button"
                className={`btn btn-sm ${bpmSavedToRoutine ? 'btn-ghost' : 'btn-primary'}`}
                style={{ width: '100%' }}
                disabled={bpmSaving || bpmSavedToRoutine}
                onClick={handleSaveBpmToRoutine}
              >
                {bpmSavedToRoutine ? <CheckIcon size={15} /> : <SaveIcon size={15} />}
                <span>
                  {bpmSavedToRoutine
                    ? (t('Victory.BpmSavedBtn') || 'Saved to routine')
                    : bpmSaving
                    ? (t('Victory.BpmSaving') || 'Saving…')
                    : (t('Victory.BpmSaveBtn') || 'Save new BPM to routine')}
                </span>
              </button>
            </div>
          )}

          <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, margin: '16px 0' }}>
            <div className="stat-card" style={{ padding: 12 }}>
              <div className="stat-value" style={{ fontSize: '1.4rem' }}>{formatTimeMMSS(realElapsedSec)}</div>
              <div className="stat-label">
                {t('Playback.Elapsed')}
                {Math.round((timerState.overtimeTotalMs || 0) / 1000) > 0 && (
                  <span style={{ display: 'block', color: '#10b981', fontWeight: 700, fontSize: '.72rem', marginTop: 2 }}>
                    +{formatDuration(Math.round((timerState.overtimeTotalMs || 0) / 1000))} {t('Playback.OvertimeShort') || 'extra'}
                  </span>
                )}
              </div>
            </div>
            <div className="stat-card" style={{ padding: 12 }}>
              <div className="stat-value" style={{ fontSize: '1.4rem' }}>{queue.length - timerState.skippedCount}/{queue.length}</div>
              <div className="stat-label">{t('Tracking.Intervals')}</div>
            </div>
            {maxBpm > 0 ? (
              <div className="stat-card" style={{ padding: 12 }}>
                <div className="stat-value" style={{ fontSize: '1.4rem' }}>{maxBpm}</div>
                <div className="stat-label">{t('Victory.MaxBpm') || 'Max BPM'}</div>
              </div>
            ) : (
              <div className="stat-card" style={{ padding: 12 }}>
                <div className="stat-value" style={{ fontSize: '1.4rem' }}>{uniqueBlocksTotal}</div>
                <div className="stat-label">{t('CreateEdit.SummarySections')}</div>
              </div>
            )}
            {totalReps > 0 ? (
              <div className="stat-card" style={{ padding: 12 }}>
                <div className="stat-value" style={{ fontSize: '1.4rem' }}>{totalReps}</div>
                <div className="stat-label">{t('Victory.TotalReps') || 'Total Reps'}</div>
              </div>
            ) : (
              <div className="stat-card" style={{ padding: 12 }}>
                <div className="stat-value" style={{ fontSize: '1.4rem' }}>{timerState.skippedCount}</div>
                <div className="stat-label">{t('Playback.Skipped') || 'Skipped'}</div>
              </div>
            )}
          </div>

          <div className="form-group" style={{ textAlign: 'left', marginBottom: 16 }}>
            <label className="form-label" htmlFor="session-notes">{t('Playback.SessionNotes') || 'Session Notes (Optional)'}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="session-notes"
                type="text"
                className="form-input"
                value={sessionNotes}
                onChange={(e) => { setSessionNotes(e.target.value); setNotesSaved(false); }}
                placeholder={t('Playback.SessionNotesPlaceholder') || 'How did this workout feel?'}
              />
              {savedSessionId && (
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveNotes}>
                  {notesSaved ? '✓' : (t('CreateEdit.SaveRoutine') || 'Save')}
                </button>
              )}
            </div>
          </div>

          <div className="complete-actions">
            <button
              type="button"
              className="btn btn-glow btn-lg"
              disabled={sharingCard}
              onClick={async () => {
                setSharingCard(true);
                try {
                  const cardModel = buildAchievementCardModel({
                    title: routine.name,
                    durationSec: realElapsedSec,
                    overtimeSec: Math.round((timerState.overtimeTotalMs || 0) / 1000),
                    streakDays: cel?.currentStreak || 0,
                    weekSessions: cel?.weekSessions || 0,
                    weekGoal: cel?.weeklySessionGoal || 3,
                    maxBpm,
                    totalReps,
                    badgeText: peakBannerText || '',
                    lang: config?.language || 'en'
                  });
                  await shareOrDownloadAchievementCard(cardModel, { theme: config?.theme || 'obsidian' });
                } catch {
                  // ignore share errors
                } finally {
                  setSharingCard(false);
                }
              }}
            >
              <span>📸 {sharingCard ? '...' : (t('Achievement.ShareBtn') || 'Share Achievement')}</span>
            </button>
            <button type="button" className="btn btn-primary btn-lg" onClick={handleRestartRoutine}>
              🔁 {t('Playback.Repeat') || 'Do it Again'}
            </button>
            <Link
              to="/tracking"
              className="btn btn-secondary btn-lg"
              onClick={() => {
                adsService.syncRouteAndWorkoutState('/tracking', false);
              }}
            >
              <ChartIcon size={17} />
              <span>{t('Victory.ViewProgress') || 'View Progress'}</span>
            </Link>
            <Link
              to="/play-today"
              className="btn btn-ghost btn-lg"
              onClick={() => {
                adsService.syncRouteAndWorkoutState('/play-today', false);
                adsService.maybeShowPostWorkoutInterstitial();
              }}
            >
              {t('Playback.BackToMenu')}
            </Link>
            <Link
              to="/"
              className="btn btn-ghost btn-lg"
              onClick={() => {
                adsService.syncRouteAndWorkoutState('/', false);
                adsService.maybeShowPostWorkoutInterstitial();
              }}
            >
              {t('Nav.Home')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="playback-immersive-wrap">
      {/* Screen-reader live region for interval transitions */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {isPrep
          ? t('Playback.GetReady')
          : `${currentResolved.label}: ${current?.description || ''}, ${formatTimeMMSS(remainingSec)}`}
      </div>

      {flash && (
        <div className="flash-overlay" style={{ background: `${flash.color}30` }} aria-hidden="true">
          <div className="flash-content">
            <span className="flash-label">{flash.label}</span>
          </div>
        </div>
      )}

      {activeEmbeddedMedia && (
        <EmbeddedMediaModal
          media={activeEmbeddedMedia}
          remainingBadge={
            timerState.status !== TIMER_STATUS.IDLE && timerState.status !== TIMER_STATUS.DONE
              ? {
                  text: formatTimeMMSS(remainingSec),
                  color: isPrep ? '#fbbf24' : currentResolved.color
                }
              : null
          }
          onClose={() => {
            mediaAutoOpenedRef.current = false;
            setActiveEmbeddedMedia(null);
          }}
          onOpenFloating={(url) => {
            const pipOpenAlready = Boolean((pipWinRef.current && !pipWinRef.current.closed) || videoPipCtrlRef.current?.isOpen());
            if (pipSupported && !pipOpenAlready) {
              openPip();
            }
            const res = openFloatingMediaWindow(url, popupWindowRef.current);
            if (res.opened) {
              popupWindowRef.current = res.win;
              popupAutoOpenedRef.current = false;
              setBlockedPopupMedia(null);
            }
            return res;
          }}
          onAutoFallback={(url, fallbackMedia) => {
            const wasAuto = mediaAutoOpenedRef.current;
            const pipOpenAlready = Boolean((pipWinRef.current && !pipWinRef.current.closed) || videoPipCtrlRef.current?.isOpen());
            if (pipSupported && !pipOpenAlready) {
              openPip();
            }
            const res = openFloatingMediaWindow(url, popupWindowRef.current);
            if (res.opened) {
              popupWindowRef.current = res.win;
              popupAutoOpenedRef.current = wasAuto;
              mediaAutoOpenedRef.current = false;
              setBlockedPopupMedia(null);
            } else if (fallbackMedia) {
              popupAutoOpenedRef.current = false;
              setBlockedPopupMedia(fallbackMedia);
            }
            return res;
          }}
        />
      )}

      {pipState?.container && (
        <PipMiniTimer
          container={pipState.container}
          routineName={routine.name}
          status={timerState.status}
          isPrep={isPrep}
          remainingSec={remainingSec}
          intervalPct={intervalPct}
          current={current}
          currentResolved={currentResolved}
          nextIv={nextIv}
          nextResolved={nextResolved}
          currentIdx={timerState.currentIdx}
          totalIntervals={queue.length}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          activeMetronome={activeMetronome}
          effectiveMetronomeBpm={effectiveMetronomeBpm}
          metronomeMuted={metronomeMuted}
          activeBeat={activeBeat}
          onDecreaseBpm={() =>
            activeMetronome &&
            setBpmOverrides((prev) => ({
              ...prev,
              [timerState.currentIdx]: clampBpm((prev[timerState.currentIdx] ?? activeMetronome.config.bpm) - 5)
            }))
          }
          onIncreaseBpm={() =>
            activeMetronome &&
            setBpmOverrides((prev) => ({
              ...prev,
              [timerState.currentIdx]: clampBpm((prev[timerState.currentIdx] ?? activeMetronome.config.bpm) + 5)
            }))
          }
          onToggleMetronomeMute={() => setMetronomeMuted((m) => !m)}
          onStart={handleStart}
          onPause={handlePause}
          onResume={handleResume}
          onPrev={handlePrevInterval}
          onSkip={handleSkipInterval}
          onRestart={handleRestartInterval}
          onOpenLink={(lnk) => {
            const isPopup = shouldAutoOpenInPopup(lnk);
            openMediaResource({ kind: 'link', item: lnk }, { isAuto: false });
            if (!isPopup) {
              try {
                window.focus();
              } catch {
                // ignore
              }
            }
          }}
          onFocusApp={() => {
            try {
              window.focus();
            } catch {
              // ignore
            }
          }}
          t={t}
        />
      )}

      {/* Expanded Tablature Modal */}
      {tabExpanded && hasActiveTablature && (
        <Modal
          title={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span>🎸 {activeTablatureTool.config.fileName || (t('Tools.TablatureName') || 'Tablature')}</span>
              {timerState.status !== TIMER_STATUS.IDLE && timerState.status !== TIMER_STATUS.DONE && (
                <span
                  className="type-badge"
                  style={{
                    background: 'var(--surface-2)',
                    border: `1px solid ${currentResolved.color}`,
                    color: currentResolved.color,
                    fontVariantNumeric: 'tabular-nums',
                    fontSize: '.82rem',
                    padding: '2px 10px'
                  }}
                >
                  {formatTimeMMSS(remainingSec)}
                </span>
              )}
            </span>
          }
          size="lg"
          onClose={() => setTabExpanded(false)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <button type="button" className="btn btn-primary" onClick={() => setTabExpanded(false)}>
              {t('Common.Close') || 'Close'}
            </button>
          }
        >
          <div className="modal-body" style={{ padding: 12 }}>
            <Suspense fallback={<div style={{ padding: 24, textAlign: 'center', color: 'var(--text-3)' }}>{t('Tools.TabLoading') || 'Rendering tablature…'}</div>}>
              <TablatureViewer
                key={`expanded_${timerState.currentIdx}_${activeTablatureTool.id}`}
                config={activeTablatureTool.config}
                isIntervalRunning={timerState.status === TIMER_STATUS.RUNNING}
                isIntervalPaused={timerState.status === TIMER_STATUS.PAUSED}
                isIntervalIdle={timerState.status === TIMER_STATUS.IDLE}
                masterMuted={muted || config?.soundEnabled === false}
                masterVolume={volume}
                expanded
                onToggleExpand={() => setTabExpanded(false)}
              />
            </Suspense>
          </div>
        </Modal>
      )}

      {/* Confirm Stop / Save Partial Modal */}
      {showEndConfirm && (
        <Modal
          title={t('Playback.EndConfirmTitle') || 'Finish Workout?'}
          size="sm"
          onClose={() => setShowEndConfirm(false)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => { setShowEndConfirm(false); handleResume(); }}>
                {t('Playback.KeepTraining') || 'Keep Training'}
              </button>
              <button type="button" className="btn btn-danger" onClick={resetToIdle}>
                {t('Playback.DiscardSession') || 'Discard'}
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSavePartialAndExit}>
                <SaveIcon size={16} />
                <span>{t('Playback.SavePartial') || 'Save Partial'}</span>
              </button>
            </>
          }
        >
          <div className="modal-body">
            <p className="confirm-text">
              {t('Playback.EndConfirmBody') || 'Do you want to save your progress as a partial session or discard it?'}
            </p>
          </div>
        </Modal>
      )}

      {/* Distraction-free top bar */}
      <div className="playback-top-bar">
        <button
          type="button"
          className="btn btn-ghost playback-touch-btn"
          onClick={handleSafeExit}
          disabled={isLocked}
          aria-label={t('Playback.Exit') || 'Exit workout'}
        >
          <ArrowLeftIcon size={18} />
          <span>{t('Playback.Exit') || 'Exit'}</span>
        </button>

        <div className="playback-routine-name" style={{ marginBottom: 0, textAlign: 'center', flex: '1 1 auto' }}>
          {routine.name}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className={`btn playback-touch-btn ${timerState.manualAdvance ? 'btn-primary' : 'btn-ghost'}`}
            onClick={toggleLiveManualAdvance}
            disabled={isLocked}
            aria-pressed={Boolean(timerState.manualAdvance)}
            title={t('Playback.LiveConfirmToggleHint') || 'Wait for confirmation before advancing intervals (tracks overtime)'}
            style={{ fontSize: '.8rem', padding: '6px 10px' }}
          >
            <span>🔔</span>
            <span>{timerState.manualAdvance ? (t('Playback.ConfirmOnShort') || 'Confirm') : (t('Playback.AutoShort') || 'Auto')}</span>
          </button>
          {sidePanelActive ? (
            <span
              className="section-level-badge"
              style={{
                background: 'rgba(67, 233, 123, 0.14)',
                color: '#43e97b',
                border: '1px solid rgba(67, 233, 123, 0.35)',
                fontSize: '.72rem'
              }}
              title="Chrome/Edge Side Panel Companion active"
            >
              Side Panel
            </span>
          ) : pipSupported ? (
            <button
              type="button"
              className={`btn playback-touch-btn ${isAnyPipOpen ? 'btn-primary' : 'btn-ghost'}`}
              onClick={togglePip}
              aria-pressed={isAnyPipOpen}
              aria-label={isAnyPipOpen ? (t('Pip.CloseMiniTimer') || 'Close Mini-Timer') : (t('Pip.OpenMiniTimer') || 'Open floating Mini-Timer')}
              title={isAnyPipOpen ? (t('Pip.CloseMiniTimer') || 'Close Mini-Timer') : (t('Pip.OpenMiniTimer') || 'Open floating Mini-Timer')}
            >
              <PictureInPictureIcon size={18} />
              <span>{t('Pip.ButtonLabel') || 'Mini-Timer'}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost playback-touch-btn"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? (t('Playback.Unmute') || 'Unmute') : (t('Playback.Mute') || 'Mute')}
            title={muted ? (t('Playback.Unmute') || 'Unmute') : (t('Playback.Mute') || 'Mute')}
          >
            {muted ? <VolumeOffIcon size={18} /> : <VolumeIcon size={18} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => { setMuted(false); setVolume(Number(e.target.value)); }}
            style={{ width: 76, accentColor: 'var(--primary)' }}
            aria-label="Volume"
          />
          <button
            type="button"
            className={`btn playback-touch-btn ${isLocked ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setIsLocked((l) => !l)}
            aria-pressed={isLocked}
            aria-label={isLocked ? (t('Playback.Unlock') || 'Unlock') : (t('Playback.LockControls') || 'Lock screen controls')}
            title={t('Playback.LockControls') || 'Lock screen controls'}
          >
            {isLocked ? <LockIcon size={18} /> : <UnlockIcon size={18} />}
            {isLocked && <span>{t('Playback.Unlock') || 'Unlock'}</span>}
          </button>
        </div>
      </div>

      <div className="playback-container" style={{ minHeight: 'auto', flex: 1, padding: '8px 0 16px' }}>
      <div className="playback-card dynamic playback-landscape-grid" style={{ '--interval-color': currentResolved.color }}>
        <div className="playback-primary-pane">

          {/* Section Breadcrumb & Round Indicator */}
          {current?.inSection && (
            <div className="playback-section-banner">
              <span className="playback-section-tag">📁 {current.sectionBreadcrumbText || current.sectionName}</span>
              {current.roundTotal > 1 && (
                <span className="playback-section-step">
                  🔁 {t('Section.Repetitions') || 'Round'} {current.roundIndex}/{current.roundTotal}
                </span>
              )}
              {current.sectionIntervalIndex != null && current.sectionIntervalTotal != null && (
                <span className="playback-section-step">({current.sectionIntervalIndex + 1}/{current.sectionIntervalTotal})</span>
              )}
              <span className="playback-section-sub">
                · {formatTimeMMSS(Math.max(0, Math.ceil(sectionTotalSec - sectionElapsedSec)))} {t('Playback.SectionRemaining')}
              </span>
            </div>
          )}

          <div className="playback-type-badge" style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              className="type-badge dynamic"
              style={{
                '--interval-color': isPrep ? '#fbbf24' : currentResolved.color,
                '--interval-color-alpha': isPrep ? '#fbbf2426' : `${currentResolved.color}26`,
                fontSize: '.95rem',
                padding: '5px 16px'
              }}
            >
              {isPrep ? `⏳ ${t('Playback.GetReady') || 'Prepare'}` : `${currentResolved.icon ? currentResolved.icon + ' ' : ''}${currentResolved.label}`}
            </span>
            {current?.repeatTarget && !isPrep && (
              <span className="type-badge" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--text)' }}>
                🎯 {current.repeatTarget}
              </span>
            )}
          </div>

          <div className="playback-desc" style={{ marginBottom: current?.notes ? 6 : 20 }}>
            {current?.description || '—'}
          </div>
          {current?.notes && (
            <div style={{ fontSize: '.88rem', color: 'var(--text-2)', marginBottom: 16 }}>
              📝 {current.notes}
            </div>
          )}

          {currentImages.length > 0 && (
            <div className="playback-media-container">
              {currentImages.length === 1 ? (
                <button
                  type="button"
                  className="playback-hero-image-wrap"
                  style={{ padding: 0, background: 'none' }}
                  onClick={() => {
                    mediaAutoOpenedRef.current = false;
                    setActiveEmbeddedMedia({ kind: 'image', item: currentImages[0] });
                  }}
                  aria-label={t('Hint.ZoomImage') || 'View full size image'}
                >
                  <img src={currentImages[0].dataUrl} alt={currentImages[0].name || 'Exercise'} className="playback-hero-img" />
                  <span className="playback-zoom-indicator">{t('Hint.ZoomImage')}</span>
                </button>
              ) : (
                <div className={`playback-image-grid count-${currentImages.length}`}>
                  {currentImages.map((img, idx) => (
                    <button
                      type="button"
                      key={img.id || idx}
                      className="playback-grid-thumb-card"
                      style={{ padding: 0 }}
                      onClick={() => {
                        mediaAutoOpenedRef.current = false;
                        setActiveEmbeddedMedia({ kind: 'image', item: img });
                      }}
                      aria-label={img.name || `View photo ${idx + 1}`}
                    >
                      <img src={img.dataUrl} alt={img.name || `Photo ${idx + 1}`} className="playback-grid-thumb-img" />
                      <span className="playback-grid-zoom-icon" aria-hidden="true">+</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {!isPrep && (
            <>
              <IntervalResourceChips
                interval={current}
                disabled={isLocked}
                onOpenMedia={(media) => openMediaResource(media, { isAuto: false })}
              />
              {blockedPopupMedia?.item && (
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ minHeight: 44 }}
                    disabled={isLocked}
                    onClick={() => openMediaResource(blockedPopupMedia, { isAuto: false })}
                  >
                    <ExternalLinkIcon size={15} />
                    <span>
                      {(t('Media.OpenFloating') || 'Open in floating window')}: {blockedPopupMedia.item.title}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}

          <div
            className="playback-timer dynamic"
            style={{
              '--interval-color': isPrep ? '#fbbf24' : isOvertime ? '#10b981' : currentResolved.color,
              fontSize: timerFontSize
            }}
          >
            {isOvertime ? `+${formatTimeMMSS(remainingSec)}` : formatTimeMMSS(remainingSec)}
          </div>
          <div className="playback-timer-label">
            {isPrep
              ? t('Playback.GetReady') || 'GET READY'
              : timerState.status === TIMER_STATUS.PAUSED
              ? t('Playback.Pause')
              : timerState.status === TIMER_STATUS.IDLE
              ? t('Playback.Ready')
              : isOvertime
              ? `🔔 ${t('Playback.OvertimeRunning', { total: formatTimeMMSS(realCurrentIntervalElapsedSec) }) || `Time up · Real interval time: ${formatTimeMMSS(realCurrentIntervalElapsedSec)}`}`
              : isManualInterval
              ? `✋ ${t('Playback.ManualElapsed') || 'Elapsed · Manual Finish'}`
              : isConfirmInterval
              ? `🔔 ${t('Playback.RemainingConfirm') || 'Remaining · Waits for Next'}`
              : t('Playback.Remaining') || 'Remaining'}
          </div>

          {!isPrep && (isManualInterval || isOvertime) && (timerState.status === TIMER_STATUS.RUNNING || timerState.status === TIMER_STATUS.PAUSED) && (
            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-glow btn-lg"
                disabled={isLocked}
                onClick={handleCompleteManualInterval}
                style={{
                  minHeight: 52,
                  padding: '12px 28px',
                  fontSize: '1.02rem',
                  ...(isOvertime ? { background: 'linear-gradient(135deg, #10b981, #059669)', boxShadow: '0 0 24px rgba(16,185,129,0.4)' } : {})
                }}
              >
                <CheckIcon size={19} />
                <span>
                  {timerState.currentIdx + 1 >= queue.length
                    ? (t('Playback.FinishRoutineBtn') || 'Finish Routine')
                    : isOvertime
                    ? (t('Playback.AdvanceNextBtn') || 'Advance to Next Interval')
                    : (t('Playback.CompleteManualBtn') || 'Complete Interval & Continue')}
                </span>
              </button>
            </div>
          )}

          {!isPrep && activeMetronome && (
            <div
              style={{
                marginTop: 14,
                padding: '8px 14px',
                borderRadius: 12,
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
                justifyContent: 'center'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>🥁</span>
                <strong style={{ fontSize: '.92rem', color: metronomeMuted ? 'var(--text-3)' : 'var(--text)' }}>
                  {effectiveMetronomeBpm} BPM
                </strong>
                {Boolean(activeMetronome.config.rampBpmPerRound) && (
                  <span
                    className="victory-delta-pill"
                    style={{
                      color: 'var(--primary-text)',
                      background: 'var(--primary-dim)'
                    }}
                  >
                    📈 {activeMetronome.config.rampBpmPerRound > 0 ? `+${activeMetronome.config.rampBpmPerRound}` : activeMetronome.config.rampBpmPerRound}/r
                  </span>
                )}
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginLeft: 4 }}>
                  {Array.from({ length: activeMetronome.config.beatsPerBar }).map((_, idx) => {
                    const isLit = !metronomeMuted && timerState.status === TIMER_STATUS.RUNNING && activeBeat === idx + 1;
                    return (
                      <span
                        key={idx}
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          background: isLit
                            ? idx === 0 && activeMetronome.config.accentFirst
                              ? '#f59e0b'
                              : '#2dd4bf'
                            : 'var(--border)',
                          transform: isLit ? 'scale(1.3)' : 'scale(1)',
                          transition: 'transform 0.08s ease'
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  opacity: isLocked ? 0.45 : 1,
                  pointerEvents: isLocked ? 'none' : 'auto'
                }}
              >
                <button
                  type="button"
                  className="btn btn-ghost playback-touch-btn"
                  style={{ minWidth: 44, minHeight: 40, padding: '6px 12px', fontSize: '.85rem' }}
                  onClick={() =>
                    setBpmOverrides((prev) => ({
                      ...prev,
                      [timerState.currentIdx]: clampBpm((prev[timerState.currentIdx] ?? roundMetronomeBpm) - 5)
                    }))
                  }
                  aria-label={t('Tools.DecreaseBpm') || 'Decrease 5 BPM'}
                  title={t('Tools.DecreaseBpm') || '-5 BPM'}
                >
                  -5
                </button>
                <button
                  type="button"
                  className="btn btn-ghost playback-touch-btn"
                  style={{ minWidth: 44, minHeight: 40, padding: '6px 12px', fontSize: '.85rem' }}
                  onClick={() =>
                    setBpmOverrides((prev) => ({
                      ...prev,
                      [timerState.currentIdx]: clampBpm((prev[timerState.currentIdx] ?? roundMetronomeBpm) + 5)
                    }))
                  }
                  aria-label={t('Tools.IncreaseBpm') || 'Increase 5 BPM'}
                  title={t('Tools.IncreaseBpm') || '+5 BPM'}
                >
                  +5
                </button>
                <button
                  type="button"
                  className={`btn playback-touch-btn ${metronomeMuted ? 'btn-danger' : 'btn-ghost'}`}
                  style={{ minWidth: 44, minHeight: 40, padding: '6px 10px' }}
                  onClick={() => setMetronomeMuted((m) => !m)}
                  aria-label={metronomeMuted ? t('Tools.UnmuteMetronome') || 'Unmute metronome' : t('Tools.MuteMetronome') || 'Mute metronome'}
                  title={metronomeMuted ? t('Tools.UnmuteMetronome') || 'Unmute metronome' : t('Tools.MuteMetronome') || 'Mute metronome'}
                >
                  {metronomeMuted ? <VolumeOffIcon size={16} /> : <VolumeIcon size={16} />}
                </button>
              </div>
            </div>
          )}

          {/* Active Tools Widgets (Periodic summary, Tempo, Breathing, Reaction, Rep Counter, Tablature) */}
          {!isPrep && (activeTempoTool || activeBreathingTool || activeReactionTool || activeRepCounter || activePeriodicTool || hasActiveTablature) && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', width: '100%' }}>
              {hasActiveTablature && !tabExpanded && (
                <div style={{ width: '100%', maxWidth: 680, textAlign: 'left' }}>
                  <Suspense fallback={<div style={{ padding: 16, textAlign: 'center', color: 'var(--text-3)', fontSize: '.84rem' }}>{t('Tools.TabLoading') || 'Rendering tablature…'}</div>}>
                    <TablatureViewer
                      key={`inline_${timerState.currentIdx}_${activeTablatureTool.id}`}
                      config={activeTablatureTool.config}
                      isIntervalRunning={timerState.status === TIMER_STATUS.RUNNING}
                      isIntervalPaused={timerState.status === TIMER_STATUS.PAUSED}
                      isIntervalIdle={timerState.status === TIMER_STATUS.IDLE}
                      masterMuted={muted || config?.soundEnabled === false}
                      masterVolume={volume}
                      height={270}
                      onToggleExpand={() => setTabExpanded(true)}
                    />
                  </Suspense>
                </div>
              )}
              {activePeriodicTool && (
                <div style={{ fontSize: '.78rem', color: '#fbbf24', opacity: 0.9 }}>
                  🔔 {activePeriodicTool.config.intervalSec > 0 ? `${activePeriodicTool.config.intervalSec}s` : ''}
                  {activePeriodicTool.config.intervalSec > 0 && activePeriodicTool.config.midpointEnabled ? ' · ' : ''}
                  {activePeriodicTool.config.midpointEnabled ? (activePeriodicTool.config.midpointLabel || t('Tools.MidpointShort') || '50%') : ''}
                </div>
              )}

              {tempoPhaseState && (() => {
                const phaseLabels = [
                  t('Tools.Phase_Tempo0') || 'Lower',
                  t('Tools.Phase_Tempo1') || 'Hold',
                  t('Tools.Phase_Tempo2') || 'Drive',
                  t('Tools.Phase_Tempo3') || 'Pause'
                ];
                return (
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 340,
                      padding: '10px 14px',
                      borderRadius: 12,
                      background: 'var(--surface-2)',
                      border: '1px solid rgba(167, 139, 250, 0.35)'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.85rem', fontWeight: 700, marginBottom: 6 }}>
                      <span>🏋️ {phaseLabels[tempoPhaseState.phaseIndex]}</span>
                      <span style={{ color: '#a78bfa' }}>
                        {t('Tools.RepLabel') || 'Rep'} #{tempoPhaseState.cycleIndex} · {Math.ceil(tempoPhaseState.phaseRemainingSec)}s
                      </span>
                    </div>
                    <div className="progress-track" style={{ height: 8 }}>
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.round(tempoPhaseState.phaseProgress * 100)}%`,
                          background: '#a78bfa'
                        }}
                      />
                    </div>
                  </div>
                );
              })()}

              {breathingPhaseState && (() => {
                const phaseLabels = [
                  t('Tools.Phase_Breath0') || 'Inhale',
                  t('Tools.Phase_Breath1') || 'Hold',
                  t('Tools.Phase_Breath2') || 'Exhale',
                  t('Tools.Phase_Breath3') || 'Pause'
                ];
                let scale = 1.0;
                if (breathingPhaseState.phaseIndex === 0) {
                  scale = 0.72 + 0.45 * breathingPhaseState.phaseProgress;
                } else if (breathingPhaseState.phaseIndex === 1) {
                  scale = 1.17;
                } else if (breathingPhaseState.phaseIndex === 2) {
                  scale = 1.17 - 0.45 * breathingPhaseState.phaseProgress;
                } else {
                  scale = 0.72;
                }
                return (
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 320,
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: 'var(--surface-2)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 14
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: '50%',
                          background: 'radial-gradient(circle, rgba(56,189,248,0.85), rgba(56,189,248,0.2))',
                          border: '2px solid #38bdf8',
                          transform: `scale(${scale.toFixed(2)})`,
                          transition: 'transform 0.1s linear'
                        }}
                      />
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 700, fontSize: '.92rem', color: '#38bdf8' }}>
                          🌬️ {phaseLabels[breathingPhaseState.phaseIndex]}
                        </div>
                        <div style={{ fontSize: '.76rem', color: 'var(--text-3)' }}>
                          {activeBreathingTool.config.phases.join('-')}
                        </div>
                      </div>
                    </div>
                    <strong style={{ fontSize: '1.1rem', color: 'var(--text)' }}>
                      {Math.ceil(breathingPhaseState.phaseRemainingSec)}s
                    </strong>
                  </div>
                );
              })()}

              {activeReactionTool && (
                <div
                  style={{
                    padding: '10px 18px',
                    borderRadius: 12,
                    background: reactionPrompt ? 'rgba(244, 114, 182, 0.2)' : 'var(--surface-2)',
                    border: reactionPrompt ? '2px solid #f472b6' : '1px solid var(--border)',
                    fontWeight: 700,
                    fontSize: reactionPrompt ? '1.15rem' : '.86rem',
                    color: reactionPrompt ? '#f472b6' : 'var(--text-3)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  ⚡ {reactionPrompt ? reactionPrompt.text : (t('Tools.ReactionArmed') || `Reaction cues ready (${activeReactionTool.config.minSec}-${activeReactionTool.config.maxSec}s)`)}
                </div>
              )}

              {activeRepCounter && (() => {
                const count = repCountsByIdx[timerState.currentIdx] || 0;
                const step = activeRepCounter.config.step || 1;
                const target = activeRepCounter.config.target || 0;
                return (
                  <div
                    style={{
                      padding: '8px 14px',
                      borderRadius: 12,
                      background: 'var(--surface-2)',
                      border: '1px solid rgba(67, 233, 123, 0.35)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 12,
                      opacity: isLocked ? 0.45 : 1,
                      pointerEvents: isLocked ? 'none' : 'auto'
                    }}
                  >
                    <span style={{ fontSize: '.88rem', fontWeight: 600 }}>
                      🔢 {activeRepCounter.config.unitLabel}:{' '}
                      <strong style={{ color: '#43e97b', fontSize: '1.05rem' }}>{count}</strong>
                      {target > 0 ? <span style={{ color: 'var(--text-3)' }}> / {target}</span> : null}
                    </span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-ghost playback-touch-btn"
                        style={{ minWidth: 48, minHeight: 44 }}
                        disabled={count <= 0}
                        aria-label={`-${step} ${activeRepCounter.config.unitLabel}`}
                        onClick={() =>
                          setRepCountsByIdx((prev) => ({
                            ...prev,
                            [timerState.currentIdx]: Math.max(0, (prev[timerState.currentIdx] || 0) - step)
                          }))
                        }
                      >
                        -{step}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary playback-touch-btn"
                        style={{ minWidth: 54, minHeight: 44 }}
                        aria-label={`+${step} ${activeRepCounter.config.unitLabel}`}
                        onClick={() =>
                          setRepCountsByIdx((prev) => ({
                            ...prev,
                            [timerState.currentIdx]: (prev[timerState.currentIdx] || 0) + step
                          }))
                        }
                      >
                        +{step}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        <div className="playback-secondary-pane">
          {/* Progress bars */}
          <div className="progress-section">
            <div className="progress-label">
              <span>{t('Playback.CurrentInterval')}</span>
              <span>{intervalPct}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill dynamic" style={{ width: `${intervalPct}%`, '--interval-color': currentResolved.color }} />
            </div>
          </div>

          {current?.inSection && (
            <div className="progress-section">
              <div className="progress-label">
                <span>{t('Playback.SectionProgress')} ({current.sectionName})</span>
                <span>{sectionPct}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill section-fill" style={{ width: `${sectionPct}%` }} />
              </div>
            </div>
          )}

          <div className="progress-section">
            <div className="progress-label">
              <span>{t('Playback.Overall')} ({timerState.currentIdx + 1}/{queue.length})</span>
              <span>{overallPct}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill overall" style={{ width: `${overallPct}%` }} />
            </div>
          </div>

          <div className="playback-info">
            {t('Playback.RemainingTotal') || 'Left'}: {formatDuration(totalRemainingSec)} · {t('Playback.Elapsed')}: {formatTimeMMSS(Math.round(overallElapsedSec))} · {t('Playback.Total')}: {formatDuration(totalRoutineSec)}
          </div>

          {/* Next Interval Preview */}
          {nextIv && nextResolved && (
            <div
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)',
                padding: '10px 14px',
                marginBottom: 18,
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10
              }}
            >
              <div>
                <div style={{ fontSize: '.72rem', textTransform: 'uppercase', color: 'var(--text-3)', letterSpacing: '.06em' }}>
                  {t('Playback.NextUp') || 'Next Up'}
                </div>
                <div style={{ fontWeight: 700, fontSize: '.92rem', color: 'var(--text)' }}>
                  {nextIv.description || nextResolved.label}
                </div>
              </div>
              <span
                className="type-badge"
                style={{
                  backgroundColor: `${nextResolved.color}26`,
                  color: nextResolved.color,
                  border: `1px solid ${nextResolved.color}55`
                }}
              >
                {nextResolved.label} · {formatTimeMMSS(intervalToSeconds(nextIv))}
              </span>
            </div>
          )}

          {/* Main Controls (gym-sized touch targets >= 44-52px) */}
          <div className="playback-controls" style={{ opacity: isLocked ? 0.45 : 1, pointerEvents: isLocked ? 'none' : 'auto' }}>
            {timerState.status === TIMER_STATUS.IDLE && (
              <button type="button" className="btn btn-glow playback-primary-btn" onClick={handleStart}>
                <PlayIcon size={20} />
                <span>{t('Playback.Start')}</span>
              </button>
            )}

            {(timerState.status === TIMER_STATUS.RUNNING || timerState.status === TIMER_STATUS.PREP) && (
              <>
                <button
                  type="button"
                  className="btn btn-ghost playback-touch-btn"
                  onClick={handlePrevInterval}
                  disabled={timerState.currentIdx === 0}
                  aria-label={t('Playback.PrevInterval') || 'Previous interval'}
                  title={t('Playback.PrevInterval') || 'Previous'}
                >
                  <SkipBackIcon size={20} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost playback-touch-btn"
                  onClick={handleRestartInterval}
                  aria-label={t('Playback.RestartInterval') || 'Restart interval'}
                  title={t('Playback.RestartInterval') || 'Restart Interval'}
                >
                  <RotateCcwIcon size={20} />
                </button>
                <button type="button" className="btn btn-ghost playback-primary-btn" onClick={handlePause}>
                  <PauseIcon size={20} />
                  <span>{t('Playback.Pause')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost playback-touch-btn"
                  onClick={handleSkipInterval}
                  aria-label={t('Playback.SkipInterval') || 'Skip interval'}
                  title={t('Playback.SkipInterval') || 'Skip'}
                >
                  <SkipForwardIcon size={20} />
                </button>
                <button type="button" className="btn btn-danger playback-touch-btn" onClick={handleRequestFinish}>
                  <SquareIcon size={16} />
                  <span>{t('Playback.Finish') || 'Finish'}</span>
                </button>
              </>
            )}

            {timerState.status === TIMER_STATUS.PAUSED && (
              <>
                <button
                  type="button"
                  className="btn btn-ghost playback-touch-btn"
                  onClick={handlePrevInterval}
                  disabled={timerState.currentIdx === 0}
                  aria-label={t('Playback.PrevInterval') || 'Previous interval'}
                  title={t('Playback.PrevInterval') || 'Previous'}
                >
                  <SkipBackIcon size={20} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost playback-touch-btn"
                  onClick={handleRestartInterval}
                  aria-label={t('Playback.RestartInterval') || 'Restart interval'}
                  title={t('Playback.RestartInterval') || 'Restart Interval'}
                >
                  <RotateCcwIcon size={20} />
                </button>
                <button type="button" className="btn btn-glow playback-primary-btn" onClick={handleResume}>
                  <PlayIcon size={20} />
                  <span>{t('Playback.Resume')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost playback-touch-btn"
                  onClick={handleSkipInterval}
                  aria-label={t('Playback.SkipInterval') || 'Skip interval'}
                  title={t('Playback.SkipInterval') || 'Skip'}
                >
                  <SkipForwardIcon size={20} />
                </button>
                <button type="button" className="btn btn-danger playback-touch-btn" onClick={handleRequestFinish}>
                  <SquareIcon size={16} />
                  <span>{t('Playback.Finish') || 'Finish'}</span>
                </button>
              </>
            )}
          </div>

          {isLocked && (
            <div style={{ marginTop: 10, fontSize: '.82rem', color: 'var(--primary-text)', fontWeight: 600 }}>
              {t('Playback.LockedHint') || 'Controls locked against accidental taps. Tap Unlock above.'}
            </div>
          )}

          {/* Desktop keyboard shortcut hints */}
          <div className="playback-kbd-hints" aria-hidden="true">
            <span className="kbd-chip"><span className="kbd-key">Space</span> {t('Playback.ShortcutSpace')}</span>
            <span className="kbd-chip"><span className="kbd-key">←/→</span> {t('Playback.ShortcutArrows')}</span>
            <span className="kbd-chip"><span className="kbd-key">R</span> {t('Playback.ShortcutRestart')}</span>
            <span className="kbd-chip"><span className="kbd-key">M</span> {t('Playback.ShortcutMute')}</span>
            <span className="kbd-chip"><span className="kbd-key">L</span> {t('Playback.ShortcutLock')}</span>
          </div>

          <div style={{ marginTop: 12, fontSize: '.76rem', color: 'var(--text-3)' }}>
            {t('Playback.BackgroundWebNote') || 'Tip: Keep screen active or use the Android app for uninterrupted background audio.'}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
