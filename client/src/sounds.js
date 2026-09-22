// Web Audio API — bell/gong-style generator, zero external files
let ctx = null;

function getCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

/**
 * Play a bell/gong-like tone using layered harmonics with exponential decay.
 * Much richer and more noticeable than a plain sine beep.
 */
function playBellTone(baseFreq = 800, durationMs = 400, volume = 0.3) {
  try {
    const c = getCtx();
    const now = c.currentTime;
    const dur = durationMs / 1000;

    // Layer harmonics to create a metallic bell sound
    const harmonics = [
      { ratio: 1.0, gain: 1.0 },    // fundamental
      { ratio: 2.0, gain: 0.5 },    // octave
      { ratio: 3.0, gain: 0.25 },   // 5th above octave
      { ratio: 4.76, gain: 0.15 },  // inharmonic — gives bell character
      { ratio: 6.32, gain: 0.08 },  // more inharmonic shimmer
    ];

    const master = c.createGain();
    master.gain.setValueAtTime(volume, now);
    master.gain.exponentialRampToValueAtTime(0.001, now + dur);
    master.connect(c.destination);

    harmonics.forEach(({ ratio, gain: g }) => {
      const osc = c.createOscillator();
      const partialGain = c.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratio, now);
      partialGain.gain.setValueAtTime(g, now);
      partialGain.gain.exponentialRampToValueAtTime(0.001, now + dur * (1 / ratio + 0.3));

      osc.connect(partialGain).connect(master);
      osc.start(now);
      osc.stop(now + dur);
    });
  } catch {
    // silently fail if audio context not available
  }
}

/**
 * Interval end sound — single short bell strike.
 * Noticeable but quick (~350ms) so it doesn't overlap with the next interval.
 */
export function playIntervalChange() {
  playBellTone(900, 350, 0.35);
}

/**
 * Routine complete sound — 3 bell strikes in sequence, slightly ascending.
 * Distinctly different from the single interval bell, longer & more celebratory.
 */
export function playComplete() {
  playBellTone(800, 500, 0.35);
  setTimeout(() => playBellTone(1000, 500, 0.35), 420);
  setTimeout(() => playBellTone(1200, 700, 0.4), 840);
}
