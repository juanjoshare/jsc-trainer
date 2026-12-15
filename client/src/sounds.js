// Web Audio API — multi-tone generator, zero external files
let ctx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) ctx = new AudioCtx();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export const SOUND_OPTIONS = [
  { id: 'bell', labelKey: 'Sound.Bell', defaultLabel: 'Bell' },
  { id: 'chime', labelKey: 'Sound.Chime', defaultLabel: 'Chime' },
  { id: 'whistle', labelKey: 'Sound.Whistle', defaultLabel: 'Whistle' },
  { id: 'gong', labelKey: 'Sound.Gong', defaultLabel: 'Gong' },
  { id: 'soft', labelKey: 'Sound.Soft', defaultLabel: 'Soft Tick' },
  { id: 'none', labelKey: 'Sound.None', defaultLabel: 'Mute' }
];

function playTone(baseFreq = 800, durationMs = 400, volume = 0.35, harmonicsOverride = null, wave = 'sine') {
  try {
    const c = getCtx();
    if (!c || volume <= 0) return;
    const now = c.currentTime;
    const dur = durationMs / 1000;
    const safeVol = Math.max(0.01, Math.min(1, volume));

    const harmonics = harmonicsOverride || [
      { ratio: 1.0, gain: 1.0 },
      { ratio: 2.0, gain: 0.5 },
      { ratio: 3.0, gain: 0.25 },
      { ratio: 4.76, gain: 0.15 },
      { ratio: 6.32, gain: 0.08 }
    ];

    const master = c.createGain();
    master.gain.setValueAtTime(safeVol, now);
    master.gain.exponentialRampToValueAtTime(0.001, now + dur);
    master.connect(c.destination);

    harmonics.forEach(({ ratio, gain: g }) => {
      const osc = c.createOscillator();
      const partialGain = c.createGain();

      osc.type = wave;
      osc.frequency.setValueAtTime(baseFreq * ratio, now);
      partialGain.gain.setValueAtTime(g, now);
      partialGain.gain.exponentialRampToValueAtTime(0.001, now + dur * (1 / ratio + 0.3));

      osc.connect(partialGain).connect(master);
      osc.start(now);
      osc.stop(now + dur);
    });
  } catch {
    // silently fail if audio context is unavailable
  }
}

export function playSoundByKey(soundKey = 'bell', volume = 0.7) {
  const scaled = Math.max(0, Math.min(1, Number(volume) || 0)) * 0.45;
  if (scaled <= 0 || soundKey === 'none') return;

  switch (soundKey) {
    case 'chime':
      playTone(1046.5, 280, scaled, [{ ratio: 1, gain: 1 }, { ratio: 1.5, gain: 0.4 }]);
      setTimeout(() => playTone(1318.5, 320, scaled * 0.85, [{ ratio: 1, gain: 1 }]), 110);
      break;
    case 'whistle':
      playTone(2200, 180, scaled * 0.8, [{ ratio: 1, gain: 1 }, { ratio: 1.02, gain: 0.6 }], 'triangle');
      setTimeout(() => playTone(2600, 220, scaled * 0.85, [{ ratio: 1, gain: 1 }], 'triangle'), 130);
      break;
    case 'gong':
      playTone(320, 850, scaled, [
        { ratio: 1.0, gain: 1.0 },
        { ratio: 1.5, gain: 0.6 },
        { ratio: 2.35, gain: 0.3 },
        { ratio: 3.1, gain: 0.15 }
      ]);
      break;
    case 'soft':
      playTone(660, 120, scaled * 0.65, [{ ratio: 1, gain: 1 }]);
      break;
    case 'bell':
    default:
      playTone(900, 350, scaled);
      break;
  }
}

export function playCountdownTick(volume = 0.7, isFinal = false) {
  const scaled = Math.max(0, Math.min(1, Number(volume) || 0)) * 0.35;
  if (scaled <= 0) return;
  playTone(isFinal ? 1200 : 750, isFinal ? 240 : 120, scaled, [{ ratio: 1, gain: 1 }]);
}

export function playIntervalChange(soundKey = 'bell', volume = 0.7) {
  playSoundByKey(soundKey || 'bell', volume);
}

export function playComplete(volume = 0.7) {
  const scaled = Math.max(0, Math.min(1, Number(volume) || 0)) * 0.45;
  if (scaled <= 0) return;
  playTone(800, 450, scaled);
  setTimeout(() => playTone(1000, 450, scaled), 380);
  setTimeout(() => playTone(1200, 700, Math.min(0.6, scaled * 1.15)), 760);
}

/**
 * Plays a single crisp percussive metronome beat at `scheduledTime` (AudioContext time).
 */
export function playMetronomeBeat(soundKey = 'woodblock', volume = 0.75, isAccent = false, scheduledTime = null) {
  try {
    const c = getCtx();
    if (!c) return;
    const baseVol = Math.max(0, Math.min(1, Number(volume) || 0));
    if (baseVol <= 0) return;

    const when = typeof scheduledTime === 'number' && scheduledTime > 0 ? scheduledTime : c.currentTime;
    const gainLevel = Math.min(0.9, baseVol * (isAccent ? 0.55 : 0.36));

    const osc = c.createOscillator();
    const gain = c.createGain();

    let freq = 920;
    let wave = 'triangle';
    let durSec = 0.035;

    switch (soundKey) {
      case 'click':
        freq = isAccent ? 1850 : 1320;
        wave = 'square';
        durSec = 0.02;
        break;
      case 'beep':
        freq = isAccent ? 1175 : 880;
        wave = 'sine';
        durSec = 0.048;
        break;
      case 'soft':
        freq = isAccent ? 700 : 520;
        wave = 'sine';
        durSec = 0.032;
        break;
      case 'woodblock':
      default:
        freq = isAccent ? 1240 : 900;
        wave = 'triangle';
        durSec = 0.036;
        break;
    }

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, when);
    if (soundKey === 'woodblock' || soundKey === 'click') {
      osc.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 0.65), when + durSec);
    }

    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(gainLevel, when + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, when + durSec);

    osc.connect(gain).connect(c.destination);
    osc.start(when);
    osc.stop(when + durSec + 0.005);
  } catch {
    // silently fail if Web Audio API is unavailable
  }
}

/**
 * Lookahead Web Audio metronome scheduler.
 * Schedules clicks ~120ms ahead on AudioContext.currentTime to avoid JS timer jitter.
 */
export function createMetronomeScheduler({ onBeat } = {}) {
  const LOOKAHEAD_MS = 25;
  const SCHEDULE_AHEAD_SEC = 0.12;

  let timerId = null;
  let running = false;
  let nextBeatTime = 0;
  let beatIndex = 0;
  const visualTimers = new Set();

  let currentConfig = {
    bpm: 120,
    beatsPerBar: 4,
    sound: 'woodblock',
    accentFirst: true,
    volume: 0.75
  };

  const clearVisualTimers = () => {
    visualTimers.forEach((id) => clearTimeout(id));
    visualTimers.clear();
  };

  const scheduleBeat = (when, index) => {
    const beatsPerBar = Math.max(1, currentConfig.beatsPerBar || 4);
    const beatInBar = (index % beatsPerBar) + 1;
    const isAccent = Boolean(currentConfig.accentFirst && beatsPerBar > 1 && beatInBar === 1);

    playMetronomeBeat(currentConfig.sound, currentConfig.volume, isAccent, when);

    if (typeof onBeat === 'function') {
      const c = getCtx();
      const delayMs = c ? Math.max(0, Math.round((when - c.currentTime) * 1000)) : 0;
      const vt = setTimeout(() => {
        visualTimers.delete(vt);
        if (running) {
          onBeat({ beatIndex: index, beatInBar, beatsPerBar, isAccent });
        }
      }, delayMs);
      visualTimers.add(vt);
    }
  };

  const tick = () => {
    if (!running) return;
    const c = getCtx();
    if (!c) return;

    // Recover cleanly if main thread stalled > 150ms without firing a burst of catch-up clicks
    if (nextBeatTime < c.currentTime - 0.15) {
      nextBeatTime = c.currentTime + 0.02;
    }

    const secPerBeat = 60 / Math.max(30, Math.min(260, Number(currentConfig.bpm) || 120));
    while (nextBeatTime < c.currentTime + SCHEDULE_AHEAD_SEC) {
      scheduleBeat(nextBeatTime, beatIndex);
      nextBeatTime += secPerBeat;
      beatIndex += 1;
    }
  };

  return {
    start(config = {}) {
      currentConfig = { ...currentConfig, ...config };
      const c = getCtx();
      if (!c) return;

      if (running) {
        return;
      }

      running = true;
      beatIndex = 0;
      nextBeatTime = c.currentTime + 0.02;
      tick();
      timerId = setInterval(tick, LOOKAHEAD_MS);
    },
    update(config = {}) {
      currentConfig = { ...currentConfig, ...config };
    },
    stop() {
      running = false;
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
      clearVisualTimers();
    },
    isRunning() {
      return running;
    }
  };
}
