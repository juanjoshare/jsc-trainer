/**
 * Quick Routine Builder ("10-Second Routine Generator")
 * Generates valid, ready-to-save JSCTrainer routine structures across 4 popular presets:
 * hiit, emom, music_ramp, and focus_breath.
 */
import { clampBpm, clampInt } from './intervalTools.js';

const makeId = (prefix) =>
  `${prefix}_${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export const QUICK_BUILDER_MODES = ['hiit', 'emom', 'music_ramp', 'focus_breath'];

export function buildQuickRoutine(mode = 'hiit', rawOptions = {}, lang = 'en') {
  const isEs = lang === 'es';
  const opts = rawOptions || {};
  const includeWarmup = opts.includeWarmup !== false;
  const includeCooldown = opts.includeCooldown !== false;

  if (mode === 'emom') {
    const rounds = clampInt(opts.rounds ?? 10, 1, 60, 10);
    const roundSec = clampInt(opts.workSec ?? 60, 10, 300, 60);
    const items = [];
    if (includeWarmup) {
      items.push({
        id: makeId('iv'),
        itemType: 'interval',
        duration: 60,
        unit: 'seconds',
        type: 'warmup',
        description: isEs ? 'Calentamiento articular rápido' : 'Quick mobility warm-up'
      });
    }
    items.push({
      id: makeId('sec'),
      itemType: 'section',
      name: isEs ? `Bloque EMOM (${rounds} min)` : `EMOM Block (${rounds} min)`,
      repetitions: rounds,
      restBetweenRepsSec: 0,
      restAfterSectionSec: 0,
      items: [
        {
          id: makeId('iv'),
          itemType: 'interval',
          duration: roundSec,
          unit: 'seconds',
          type: 'work',
          description: opts.workLabel || (isEs ? 'Ejercicio objetivo del minuto' : 'Target reps on the minute'),
          repeatTarget: opts.repeatTarget || '10-12 reps'
        }
      ]
    });
    if (includeCooldown) {
      items.push({
        id: makeId('iv'),
        itemType: 'interval',
        duration: 60,
        unit: 'seconds',
        type: 'cooldown',
        description: isEs ? 'Vuelta a la calma y respiración' : 'Cooldown & deep breathing'
      });
    }
    return {
      name: opts.name || (isEs ? `EMOM Rápido ${rounds} min` : `Quick EMOM ${rounds} min`),
      activity: 'hiit',
      difficulty: 'intermediate',
      tags: ['EMOM', 'Quick'],
      items
    };
  }

  if (mode === 'music_ramp') {
    const rounds = clampInt(opts.rounds ?? 4, 1, 30, 4);
    const drillSec = clampInt(opts.workSec ?? 120, 15, 900, 120);
    const restSec = clampInt(opts.restSec ?? 15, 0, 180, 15);
    const startBpm = clampBpm(opts.startBpm ?? 90);
    const rampBpmPerRound = clampInt(opts.rampBpmPerRound ?? 5, -30, 30, 5);
    const rampMaxBpm = clampBpm(opts.rampMaxBpm ?? Math.min(240, startBpm + Math.max(0, rampBpmPerRound) * rounds + 10));
    const beatsPerBar = clampInt(opts.beatsPerBar ?? 4, 1, 12, 4);

    const items = [];
    if (includeWarmup) {
      items.push({
        id: makeId('iv'),
        itemType: 'interval',
        duration: 90,
        unit: 'seconds',
        type: 'warmup',
        description: isEs ? 'Calentamiento relajado de manos' : 'Relaxed hand warm-up',
        tools: [
          {
            id: makeId('tool'),
            type: 'metronome',
            enabled: true,
            config: {
              bpm: clampBpm(Math.max(40, startBpm - 15)),
              beatsPerBar,
              sound: 'woodblock',
              accentFirst: true,
              volume: 0.75,
              rampBpmPerRound: 0,
              rampMaxBpm: 220
            }
          }
        ]
      });
    }

    items.push({
      id: makeId('sec'),
      itemType: 'section',
      name: isEs ? 'Escalera de Velocidad (BPM)' : 'BPM Speed Ramp',
      repetitions: rounds,
      restBetweenRepsSec: restSec,
      restAfterSectionSec: 0,
      items: [
        {
          id: makeId('iv'),
          itemType: 'interval',
          duration: drillSec,
          unit: 'seconds',
          type: 'work',
          description: opts.workLabel || (isEs ? 'Ejercicio técnico / pasaje musical' : 'Technique drill / song passage'),
          tools: [
            {
              id: makeId('tool'),
              type: 'metronome',
              enabled: true,
              config: {
                bpm: startBpm,
                beatsPerBar,
                sound: 'click',
                accentFirst: true,
                volume: 0.8,
                rampBpmPerRound,
                rampMaxBpm
              }
            }
          ]
        }
      ]
    });

    if (includeCooldown) {
      items.push({
        id: makeId('iv'),
        itemType: 'interval',
        duration: 60,
        unit: 'seconds',
        type: 'cooldown',
        description: isEs ? 'Estiramiento de muñecas y toque libre' : 'Wrist stretch & free play'
      });
    }

    return {
      name:
        opts.name ||
        (isEs
          ? `Práctica Musical ${startBpm} BPM (+${rampBpmPerRound}/r)`
          : `Music Practice ${startBpm} BPM (+${rampBpmPerRound}/r)`),
      activity: 'music',
      difficulty: 'intermediate',
      tags: ['Music', 'Metronome', 'BPM Ramp'],
      items
    };
  }

  if (mode === 'focus_breath') {
    const breathSec = clampInt(opts.breathSec ?? 180, 30, 600, 180);
    const focusSec = clampInt(opts.workSec ?? 600, 60, 3600, 600);
    const items = [
      {
        id: makeId('iv'),
        itemType: 'interval',
        duration: breathSec,
        unit: 'seconds',
        type: 'warmup',
        description: isEs ? 'Respiración cuadrada (4-4-4-4)' : 'Box Breathing (4-4-4-4)',
        tools: [
          {
            id: makeId('tool'),
            type: 'breathing_pacer',
            enabled: true,
            config: { phases: [4, 4, 4, 4], cueMode: 'sound', sound: 'soft' }
          }
        ]
      },
      {
        id: makeId('iv'),
        itemType: 'interval',
        duration: focusSec,
        unit: 'seconds',
        type: 'work',
        description: opts.workLabel || (isEs ? 'Bloque de enfoque sin distracciones' : 'Distraction-free focus sprint'),
        tools: [
          {
            id: makeId('tool'),
            type: 'periodic_cue',
            enabled: true,
            config: {
              intervalSec: 0,
              midpointEnabled: true,
              midpointLabel: isEs ? 'Mitad del bloque' : 'Halfway there',
              cueMode: 'sound',
              sound: 'chime'
            }
          }
        ]
      }
    ];
    if (includeCooldown) {
      items.push({
        id: makeId('iv'),
        itemType: 'interval',
        duration: 90,
        unit: 'seconds',
        type: 'cooldown',
        description: isEs ? 'Pausa visual y estiramiento' : 'Eye rest & light stretch'
      });
    }
    return {
      name: opts.name || (isEs ? 'Respiración + Bloque de Enfoque' : 'Breathwork + Focus Sprint'),
      activity: 'focus',
      difficulty: 'beginner',
      tags: ['Breathing', 'Focus'],
      items
    };
  }

  // Default: HIIT / Tabata
  const workSec = clampInt(opts.workSec ?? 40, 5, 600, 40);
  const restSec = clampInt(opts.restSec ?? 20, 0, 300, 20);
  const rounds = clampInt(opts.rounds ?? 8, 1, 50, 8);
  const completionMode = opts.completionMode === 'manual' ? 'manual' : 'timed';

  const items = [];
  if (includeWarmup) {
    items.push({
      id: makeId('iv'),
      itemType: 'interval',
      duration: 60,
      unit: 'seconds',
      type: 'warmup',
      description: isEs ? 'Calentamiento dinámico' : 'Dynamic warm-up'
    });
  }

  const blockIntervals = [
    {
      id: makeId('iv'),
      itemType: 'interval',
      duration: workSec,
      unit: 'seconds',
      type: 'work',
      completionMode,
      description: opts.workLabel || (isEs ? 'Intervalo de trabajo' : 'Work interval')
    }
  ];
  if (restSec > 0) {
    blockIntervals.push({
      id: makeId('iv'),
      itemType: 'interval',
      duration: restSec,
      unit: 'seconds',
      type: 'rest',
      description: isEs ? 'Recuperación' : 'Rest'
    });
  }

  items.push({
    id: makeId('sec'),
    itemType: 'section',
    name: isEs ? `Circuito Principal (${rounds} rondas)` : `Main Circuit (${rounds} rounds)`,
    repetitions: rounds,
    restBetweenRepsSec: 0,
    restAfterSectionSec: 0,
    items: blockIntervals
  });

  if (includeCooldown) {
    items.push({
      id: makeId('iv'),
      itemType: 'interval',
      duration: 60,
      unit: 'seconds',
      type: 'cooldown',
      description: isEs ? 'Enfriamiento y respiración' : 'Cooldown & breathing'
    });
  }

  return {
    name: opts.name || (isEs ? `HIIT ${workSec}/${restSec} × ${rounds}` : `HIIT ${workSec}/${restSec} × ${rounds}`),
    activity: 'hiit',
    difficulty: 'intermediate',
    tags: ['HIIT', 'Quick'],
    items
  };
}
