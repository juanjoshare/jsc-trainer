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
