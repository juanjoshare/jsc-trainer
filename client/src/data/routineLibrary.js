/**
 * JSCTrainer Original Built-In Routine Library
 * 14 Categories across Fitness & HIIT, Music & Guitar Practice, and Mobility & Focus.
 */

export const LIBRARY_DISCIPLINES = [
  { id: 'all', labelKey: 'Focus.All', defaultLabel: 'All', icon: '✨' },
  { id: 'fitness', labelKey: 'Focus.Fitness', defaultLabel: 'Fitness & HIIT', icon: '⚡' },
  { id: 'music', labelKey: 'Focus.Music', defaultLabel: 'Music & Guitar', icon: '🎸' },
  { id: 'focus', labelKey: 'Focus.MobilityFocus', defaultLabel: 'Mobility & Focus', icon: '🌬️' }
];

export const LIBRARY_CATEGORIES = [
  { id: 'hiit', discipline: 'fitness', labelKey: 'Lib.CatHiit', defaultLabel: 'HIIT', icon: '⚡' },
  { id: 'tabata', discipline: 'fitness', labelKey: 'Lib.CatTabata', defaultLabel: 'Tabata', icon: '🔥' },
  { id: 'emom', discipline: 'fitness', labelKey: 'Lib.CatEmom', defaultLabel: 'EMOM', icon: '⏱️' },
  { id: 'amrap', discipline: 'fitness', labelKey: 'Lib.CatAmrap', defaultLabel: 'AMRAP', icon: '🔁' },
  { id: 'circuit', discipline: 'fitness', labelKey: 'Lib.CatCircuit', defaultLabel: 'Circuit Training', icon: '🔄' },
  { id: 'boxing', discipline: 'fitness', labelKey: 'Lib.CatBoxing', defaultLabel: 'Boxing', icon: '🥊' },
  { id: 'strength', discipline: 'fitness', labelKey: 'Lib.CatStrength', defaultLabel: 'Strength Intervals', icon: '🏋️' },
  { id: 'cardio', discipline: 'fitness', labelKey: 'Lib.CatCardio', defaultLabel: 'Cardio', icon: '🏃' },
  { id: 'music', discipline: 'music', labelKey: 'Lib.CatMusic', defaultLabel: 'Music & Guitar', icon: '🎸' },
  { id: 'focus', discipline: 'focus', labelKey: 'Lib.CatFocus', defaultLabel: 'Breathwork & Focus', icon: '🌬️' },
  { id: 'mobility', discipline: 'focus', labelKey: 'Lib.CatMobility', defaultLabel: 'Mobility', icon: '🌀' },
  { id: 'stretching', discipline: 'focus', labelKey: 'Lib.CatStretching', defaultLabel: 'Stretching', icon: '🧘' },
  { id: 'warmup', discipline: 'fitness', labelKey: 'Lib.CatWarmup', defaultLabel: 'Warm-up', icon: '☀️' },
  { id: 'cooldown', discipline: 'focus', labelKey: 'Lib.CatCooldown', defaultLabel: 'Cooldown', icon: '❄️' }
];

const CATEGORY_DISCIPLINE_MAP = Object.fromEntries(
  LIBRARY_CATEGORIES.map((c) => [c.id, c.discipline])
);

export function getRoutineDiscipline(routine) {
  if (!routine) return 'fitness';
  return routine.discipline || CATEGORY_DISCIPLINE_MAP[routine.category] || 'fitness';
}

export const LIBRARY_ROUTINES = [
  {
    id: 'lib_hiit_ignition',
    name: 'HIIT Full-Body Ignition',
    description: 'High-energy bodyweight intervals combining explosive cardio and core stability.',
    instructions: 'Keep crisp form on every rep. Use the rest periods to control your breathing.',
    category: 'hiit',
    activity: 'hiit',
    difficulty: 'intermediate',
    tags: ['HIIT', 'Bodyweight', 'Full Body'],
    icon: '⚡',
    items: [
      { id: 'h1', itemType: 'interval', duration: 90, unit: 'seconds', type: 'warmup', description: 'Jumping jacks & dynamic arm swings' },
      {
        id: 'h_blk1',
        itemType: 'section',
        name: 'Power Block A',
        repetitions: 4,
        restBetweenRepsSec: 20,
        restAfterSectionSec: 45,
        items: [
          { id: 'h2', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Burpees or step-back burpees', repeatTarget: 'Max clean reps' },
          { id: 'h3', itemType: 'interval', duration: 15, unit: 'seconds', type: 'rest', description: 'Shake out legs' },
          { id: 'h4', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Mountain climbers' }
        ]
      },
      {
        id: 'h_blk2',
        itemType: 'section',
        name: 'Legs & Core Finisher',
        repetitions: 3,
        restBetweenRepsSec: 15,
        restAfterSectionSec: 0,
        items: [
          { id: 'h5', itemType: 'interval', duration: 35, unit: 'seconds', type: 'work', description: 'Alternating reverse lunges' },
          { id: 'h6', itemType: 'interval', duration: 25, unit: 'seconds', type: 'active_rest', description: 'Forearm plank hold' }
        ]
      },
      { id: 'h7', itemType: 'interval', duration: 60, unit: 'seconds', type: 'cooldown', description: 'Deep nasal breathing & quad stretch' }
    ]
  },
  {
    id: 'lib_tabata_classic',
    name: 'Classic 4-Minute Tabata',
    description: 'Traditional 20s all-out effort / 10s rest protocol for maximum anaerobic output.',
    instructions: 'Alternate squats and push-ups across 8 intense rounds.',
    category: 'tabata',
    activity: 'tabata',
    difficulty: 'advanced',
    tags: ['Tabata', '20/10', 'Quick'],
    icon: '🔥',
    items: [
      { id: 't0', itemType: 'interval', duration: 10, unit: 'seconds', type: 'preparation', description: 'Get into starting position' },
      {
        id: 't_blk',
        itemType: 'section',
        name: 'Tabata Protocol (8 Rounds)',
        repetitions: 4,
        restBetweenRepsSec: 0,
        restAfterSectionSec: 0,
        items: [
          { id: 't1', itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Fast air squats / jump squats' },
          { id: 't2', itemType: 'interval', duration: 10, unit: 'seconds', type: 'rest', description: 'Quick recovery' },
          { id: 't3', itemType: 'interval', duration: 20, unit: 'seconds', type: 'work', description: 'Push-ups' },
          { id: 't4', itemType: 'interval', duration: 10, unit: 'seconds', type: 'rest', description: 'Quick recovery' }
        ]
      },
      { id: 't5', itemType: 'interval', duration: 60, unit: 'seconds', type: 'cooldown', description: 'Walk it off & slow breathing' }
    ]
  },
  {
    id: 'lib_emom_engine',
    name: 'EMOM 12-Minute Engine',
    description: 'Every Minute on the Minute alternating strength and conditioning tasks.',
    instructions: 'Complete the target reps inside each 60-second window and rest whatever time remains.',
    category: 'emom',
    activity: 'hiit',
    difficulty: 'intermediate',
    tags: ['EMOM', 'Conditioning', 'Pacing'],
    icon: '⏱️',
    items: [
      { id: 'e0', itemType: 'interval', duration: 60, unit: 'seconds', type: 'warmup', description: 'World’s greatest stretch & wrist mobility' },
      {
        id: 'e_blk',
        itemType: 'section',
        name: 'EMOM 10 Minutes',
        repetitions: 5,
        restBetweenRepsSec: 0,
        restAfterSectionSec: 0,
        items: [
          { id: 'e1', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Minute Odd: 12 Kettlebell Swings or Squat Thrusts', repeatTarget: '12 reps' },
          { id: 'e2', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Minute Even: 10 Push-ups + 10 Sit-ups', repeatTarget: '10 + 10 reps' }
        ]
      },
      { id: 'e3', itemType: 'interval', duration: 60, unit: 'seconds', type: 'cooldown', description: 'Child’s pose & shoulder stretch' }
    ]
  },
  {
    id: 'lib_amrap_sprint',
    name: 'AMRAP 10-Min Benchmark',
    description: 'Timed As-Many-Rounds-As-Possible block with structured warm-up and recovery.',
    instructions: 'Pace yourself smoothly during the 10-minute work block and record total rounds in your session notes.',
    category: 'amrap',
    activity: 'strength',
    difficulty: 'advanced',
    tags: ['AMRAP', 'Benchmark', '10 Min'],
    icon: '🔁',
    items: [
      { id: 'a1', itemType: 'interval', duration: 120, unit: 'seconds', type: 'warmup', description: 'Light jog in place, inchworms & air squats' },
      { id: 'a2', itemType: 'interval', duration: 10, unit: 'seconds', type: 'preparation', description: 'Set timer and chalk up' },
      { id: 'a3', itemType: 'interval', duration: 10, unit: 'minutes', type: 'work', description: 'AMRAP: 5 Push-ups · 10 Sit-ups · 15 Air Squats', repeatTarget: 'Max rounds' },
      { id: 'a4', itemType: 'interval', duration: 90, unit: 'seconds', type: 'cooldown', description: 'Slow walking & hamstring stretch' }
    ]
  },
  {
    id: 'lib_circuit_starter',
    name: 'Beginner Full-Body Circuit',
    description: 'Accessible 3-round circuit designed to build rhythm, balance, and foundational endurance.',
    instructions: 'Focus on controlled movement quality rather than speed.',
    category: 'circuit',
    activity: 'hiit',
    difficulty: 'beginner',
    tags: ['Beginner', 'Circuit', 'Low Impact'],
    icon: '🔄',
    items: [
      { id: 'c0', itemType: 'interval', duration: 90, unit: 'seconds', type: 'warmup', description: 'March in place & shoulder rolls' },
      {
        id: 'c_blk',
        itemType: 'section',
        name: '3-Round Circuit',
        repetitions: 3,
        restBetweenRepsSec: 45,
        restAfterSectionSec: 0,
        items: [
          { id: 'c1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Bodyweight squats to chair depth' },
          { id: 'c2', itemType: 'interval', duration: 20, unit: 'seconds', type: 'rest', description: 'Rest & breathe' },
          { id: 'c3', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Incline or knee push-ups' },
          { id: 'c4', itemType: 'interval', duration: 20, unit: 'seconds', type: 'rest', description: 'Rest & breathe' },
          { id: 'c5', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Glute bridges' }
        ]
      },
      { id: 'c6', itemType: 'interval', duration: 60, unit: 'seconds', type: 'cooldown', description: 'Gentle seated forward fold' }
    ]
  },
  {
    id: 'lib_boxing_rounds',
    name: 'Boxing 3-Minute Sparring Rounds',
    description: 'Classic 3-minute active rounds with 1-minute corner recovery for shadowboxing or heavy bag.',
    instructions: 'Keep your guard up, stay light on your feet, and work crisp combinations.',
    category: 'boxing',
    activity: 'boxing',
    difficulty: 'intermediate',
    tags: ['Boxing', 'Shadowboxing', 'Heavy Bag'],
    icon: '🥊',
    items: [
      { id: 'bx0', itemType: 'interval', duration: 120, unit: 'seconds', type: 'warmup', description: 'Jump rope / footwork & jab-cross looseners' },
      {
        id: 'bx_blk',
        itemType: 'section',
        name: 'Fight Rounds (5 × 3m)',
        repetitions: 5,
        restBetweenRepsSec: 60,
        restAfterSectionSec: 0,
        items: [
          { id: 'bx1', itemType: 'interval', duration: 180, unit: 'seconds', type: 'work', description: 'Active boxing round (jabs, crosses, slips, pivots)' }
        ]
      },
      { id: 'bx2', itemType: 'interval', duration: 90, unit: 'seconds', type: 'cooldown', description: 'Shoulder, forearm & calf stretches' }
    ]
  },
  {
    id: 'lib_strength_tempo',
    name: 'Strength Tempo Intervals',
    description: 'Time-under-tension strength blocks with full 60-second recovery between sets.',
    instructions: 'Use a controlled 3-second lowering phase on every repetition.',
    category: 'strength',
    activity: 'strength',
    difficulty: 'intermediate',
    tags: ['Strength', 'Tempo', 'Hypertrophy'],
    icon: '🏋️',
    items: [
      { id: 'st0', itemType: 'interval', duration: 120, unit: 'seconds', type: 'warmup', description: 'Band pull-aparts & goblet squat holds' },
      {
        id: 'st_blk',
        itemType: 'section',
        name: 'Upper & Lower Superset',
        repetitions: 4,
        restBetweenRepsSec: 60,
        restAfterSectionSec: 0,
        items: [
          { id: 'st1', itemType: 'interval', duration: 45, unit: 'seconds', type: 'work', description: 'Tempo goblet or split squats', repeatTarget: '8-10 reps' },
          { id: 'st2', itemType: 'interval', duration: 20, unit: 'seconds', type: 'rest', description: 'Transition to upper body' },
          { id: 'st3', itemType: 'interval', duration: 45, unit: 'seconds', type: 'work', description: 'Dumbbell rows or tempo push-ups', repeatTarget: '10-12 reps' }
        ]
      },
      { id: 'st4', itemType: 'interval', duration: 60, unit: 'seconds', type: 'cooldown', description: 'Chest & lat stretch' }
    ]
  },
  {
    id: 'lib_cardio_pyramid',
    name: 'Cardio Pyramid Intervals',
    description: 'Ascending and descending aerobic-threshold intervals for running, cycling, or rowing.',
    instructions: 'Increase cadence during work intervals and drop to an easy spin/jog on active rest.',
    category: 'cardio',
    activity: 'cardio',
    difficulty: 'intermediate',
    tags: ['Cardio', 'Pyramid', 'Endurance'],
    icon: '🏃',
    items: [
      { id: 'cd0', itemType: 'interval', duration: 180, unit: 'seconds', type: 'warmup', description: 'Easy pace aerobic build-up' },
      { id: 'cd1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Hard pace — 85% effort' },
      { id: 'cd2', itemType: 'interval', duration: 30, unit: 'seconds', type: 'active_rest', description: 'Easy pace recovery' },
      { id: 'cd3', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Sustained threshold effort' },
      { id: 'cd4', itemType: 'interval', duration: 45, unit: 'seconds', type: 'active_rest', description: 'Easy pace recovery' },
      { id: 'cd5', itemType: 'interval', duration: 90, unit: 'seconds', type: 'work', description: 'Peak pyramid interval' },
      { id: 'cd6', itemType: 'interval', duration: 45, unit: 'seconds', type: 'active_rest', description: 'Easy pace recovery' },
      { id: 'cd7', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Strong return interval' },
      { id: 'cd8', itemType: 'interval', duration: 30, unit: 'seconds', type: 'active_rest', description: 'Easy pace recovery' },
      { id: 'cd9', itemType: 'interval', duration: 30, unit: 'seconds', type: 'work', description: 'Final sprint finish' },
      { id: 'cd10', itemType: 'interval', duration: 120, unit: 'seconds', type: 'cooldown', description: 'Easy cool-down spin/walk' }
    ]
  },
  {
    id: 'lib_mobility_flow',
    name: 'Daily Joint Mobility Flow',
    description: 'Controlled articular rotations and hip/thoracic openers for desk workers and athletes.',
    instructions: 'Move slowly through pain-free ranges of motion and breathe steadily.',
    category: 'mobility',
    activity: 'mobility',
    difficulty: 'beginner',
    tags: ['Mobility', 'Joints', 'Daily'],
    icon: '🌀',
    items: [
      { id: 'm1', itemType: 'interval', duration: 45, unit: 'seconds', type: 'warmup', description: 'Neck & shoulder controlled circles' },
      { id: 'm2', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Cat-cow & thoracic spine rotations' },
      { id: 'm3', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: '90/90 hip switches' },
      { id: 'm4', itemType: 'interval', duration: 60, unit: 'seconds', type: 'work', description: 'Deep squat pry & ankle rocks' },
      { id: 'm5', itemType: 'interval', duration: 45, unit: 'seconds', type: 'recovery', description: 'Standing overhead reach & exhale' }
    ]
  },
  {
    id: 'lib_stretching_evening',
    name: 'Evening Decompression Stretch',
    description: 'Calm static holds to release lower back, hips, hamstrings, and shoulders.',
    instructions: 'Hold each position gently without bouncing. Exhale deeply to relax into the stretch.',
    category: 'stretching',
    activity: 'mobility',
    difficulty: 'beginner',
    tags: ['Stretching', 'Relax', 'Flexibility'],
    icon: '🧘',
    items: [
      { id: 's1', itemType: 'interval', duration: 60, unit: 'seconds', type: 'recovery', description: 'Seated hamstring fold' },
      { id: 's2', itemType: 'interval', duration: 45, unit: 'seconds', type: 'recovery', description: 'Figure-four glute stretch (left)' },
      { id: 's3', itemType: 'interval', duration: 45, unit: 'seconds', type: 'recovery', description: 'Figure-four glute stretch (right)' },
      { id: 's4', itemType: 'interval', duration: 60, unit: 'seconds', type: 'recovery', description: 'Supine spinal twist (both sides)' },
      { id: 's5', itemType: 'interval', duration: 60, unit: 'seconds', type: 'cooldown', description: 'Box breathing (4-4-4-4)' }
    ]
  },
  {
    id: 'lib_warmup_primer',
    name: '5-Minute Dynamic Warm-up',
    description: 'Fast pre-workout primer to elevate heart rate and activate hips, shoulders, and core.',
    instructions: 'Ideal before any strength, running, or HIIT session.',
    category: 'warmup',
    activity: 'hiit',
    difficulty: 'beginner',
    tags: ['Warm-up', '5 Min', 'Primer'],
    icon: '☀️',
    items: [
      { id: 'w1', itemType: 'interval', duration: 60, unit: 'seconds', type: 'warmup', description: 'Light bounce / jumping jacks' },
      { id: 'w2', itemType: 'interval', duration: 60, unit: 'seconds', type: 'warmup', description: 'Arm circles & torso twists' },
      { id: 'w3', itemType: 'interval', duration: 60, unit: 'seconds', type: 'warmup', description: 'Leg swings & hip openers' },
      { id: 'w4', itemType: 'interval', duration: 60, unit: 'seconds', type: 'warmup', description: 'Slow bodyweight squats' },
      { id: 'w5', itemType: 'interval', duration: 60, unit: 'seconds', type: 'preparation', description: 'High knees & readiness hops' }
    ]
  },
  {
    id: 'lib_cooldown_reset',
    name: 'Post-Workout Cooldown Reset',
    description: 'Structured heart-rate down-regulation and breathing sequence after intense training.',
    instructions: 'Transition smoothly from elevated heart rate to calm parasympathetic recovery.',
    category: 'cooldown',
    activity: 'mobility',
    difficulty: 'beginner',
    tags: ['Cooldown', 'Recovery', 'Breathing'],
    icon: '❄️',
    items: [
      { id: 'cl1', itemType: 'interval', duration: 90, unit: 'seconds', type: 'active_rest', description: 'Slow pace walk & shake out arms' },
      { id: 'cl2', itemType: 'interval', duration: 60, unit: 'seconds', type: 'cooldown', description: 'Standing calf & hamstring stretch' },
      { id: 'cl3', itemType: 'interval', duration: 60, unit: 'seconds', type: 'cooldown', description: 'Doorway chest & shoulder opener' },
      { id: 'cl4', itemType: 'interval', duration: 90, unit: 'seconds', type: 'recovery', description: '4-second inhale / 6-second exhale recovery' }
    ]
  },
  {
    id: 'lib_guitar_technique_20',
    name: 'Guitar Technique & Speed (20 min)',
    description: 'Structured chromatic warm-up, A minor pentatonic picking rounds with live metronome & interactive tablature, and clean chord transitions.',
    instructions: 'Start relaxed and prioritize clean notes over speed. Use +5/-5 BPM live during playback and save your new BPM at the end!',
    category: 'music',
    discipline: 'music',
    activity: 'music',
    difficulty: 'intermediate',
    tags: ['Guitar', 'Metronome', 'Tablature', 'Speed'],
    icon: '🎸',
    items: [
      {
        id: 'gt1',
        itemType: 'interval',
        duration: 3,
        unit: 'minutes',
        type: 'warmup',
        description: 'Chromatic 1-2-3-4 spider warm-up',
        tools: [
          {
            id: 'gt1_metro',
            type: 'metronome',
            enabled: true,
            config: { bpm: 80, beatsPerBar: 4, sound: 'woodblock', accentFirst: true, volume: 0.75 }
          },
          {
            id: 'gt1_tab',
            type: 'tablature',
            enabled: true,
            config: {
              sourceType: 'alphatex',
              alphaTex: '\\title "Chromatic 1-2-3-4" \\tempo 80 . 1.6.8 2.6.8 3.6.8 4.6.8 1.5.8 2.5.8 3.5.8 4.5.8 | 1.4.8 2.4.8 3.4.8 4.4.8 1.3.8 2.3.8 3.3.8 4.3.8',
              playbackSpeed: 1,
              zoom: 1,
              loop: true,
              audioEnabled: false,
              syncWithTimer: true
            }
          }
        ]
      },
      {
        id: 'gt_blk1',
        itemType: 'section',
        name: 'Pentatonic Picking Rounds',
        repetitions: 3,
        restBetweenRepsSec: 20,
        restAfterSectionSec: 30,
        items: [
          {
            id: 'gt2',
            itemType: 'interval',
            duration: 3,
            unit: 'minutes',
            type: 'work',
            description: 'A Minor Pentatonic alternate picking',
            tools: [
              {
                id: 'gt2_metro',
                type: 'metronome',
                enabled: true,
                config: { bpm: 100, beatsPerBar: 4, sound: 'click', accentFirst: true, volume: 0.75 }
              },
              {
                id: 'gt2_tab',
                type: 'tablature',
                enabled: true,
                config: {
                  sourceType: 'alphatex',
                  alphaTex: '\\title "A Minor Pentatonic" \\tempo 100 . 5.6.8 8.6.8 5.5.8 7.5.8 5.4.8 7.4.8 5.3.8 7.3.8 | 5.2.8 8.2.8 5.1.8 8.1.8 8.1.8 5.1.8 8.2.8 5.2.8',
                  playbackSpeed: 1,
                  zoom: 1,
                  loop: true,
                  audioEnabled: false,
                  syncWithTimer: true
                }
              }
            ]
          }
        ]
      },
      {
        id: 'gt3',
        itemType: 'interval',
        duration: 4,
        unit: 'minutes',
        type: 'work',
        description: 'Clean chord changes & strumming pocket',
        tools: [
          {
            id: 'gt3_metro',
            type: 'metronome',
            enabled: true,
            config: { bpm: 90, beatsPerBar: 4, sound: 'rimshot', accentFirst: true, volume: 0.75 }
          }
        ]
      },
      { id: 'gt4', itemType: 'interval', duration: 2, unit: 'minutes', type: 'cooldown', description: 'Hand, forearm & wrist stretch + free play' }
    ]
  },
  {
    id: 'lib_guitar_riff_tab',
    name: 'Song & Riff Tablature Study (12 min)',
    description: 'Master a tricky riff by isolating it slow, pushing tempo with metronome, and performing full run-throughs with built-in tablature.',
    instructions: 'Clone this routine to upload your own Guitar Pro (.gp/.gpx) or MusicXML file, or attach a Songsterr/YouTube link!',
    category: 'music',
    discipline: 'music',
    activity: 'music',
    difficulty: 'beginner',
    tags: ['Tablature', 'Guitar Pro', 'Riff', 'Song Study'],
    icon: '🎼',
    items: [
      { id: 'rt1', itemType: 'interval', duration: 90, unit: 'seconds', type: 'warmup', description: 'Tune up & light fret-hand stretch' },
      {
        id: 'rt2',
        itemType: 'interval',
        duration: 3,
        unit: 'minutes',
        type: 'work',
        description: 'Slow precision loop (75% speed)',
        tools: [
          {
            id: 'rt2_tab',
            type: 'tablature',
            enabled: true,
            config: {
              sourceType: 'alphatex',
              alphaTex: '\\title "Power Chord Groove" \\tempo 85 . (5.6 7.5).4 (5.6 7.5).8 (5.6 7.5).8 (3.6 5.5).4 (3.6 5.5).4 | (1.6 3.5).4 (1.6 3.5).8 (1.6 3.5).8 (3.6 5.5).2',
              playbackSpeed: 0.75,
              zoom: 1,
              loop: true,
              audioEnabled: true,
              syncWithTimer: true
            }
          }
        ]
      },
      {
        id: 'rt3',
        itemType: 'interval',
        duration: 4,
        unit: 'minutes',
        type: 'work',
        description: 'Target tempo groove (100% speed)',
        tools: [
          {
            id: 'rt3_metro',
            type: 'metronome',
            enabled: true,
            config: { bpm: 110, beatsPerBar: 4, sound: 'woodblock', accentFirst: true, volume: 0.75 }
          },
          {
            id: 'rt3_tab',
            type: 'tablature',
            enabled: true,
            config: {
              sourceType: 'alphatex',
              alphaTex: '\\title "Power Chord Groove" \\tempo 110 . (5.6 7.5).4 (5.6 7.5).8 (5.6 7.5).8 (3.6 5.5).4 (3.6 5.5).4 | (1.6 3.5).4 (1.6 3.5).8 (1.6 3.5).8 (3.6 5.5).2',
              playbackSpeed: 1,
              zoom: 1,
              loop: true,
              audioEnabled: true,
              syncWithTimer: true
            }
          }
        ]
      },
      {
        id: 'rt4',
        itemType: 'interval',
        duration: 3,
        unit: 'minutes',
        type: 'work',
        description: 'Full run-through without stopping',
        tools: [
          {
            id: 'rt4_reps',
            type: 'rep_counter',
            enabled: true,
            config: { targetReps: 3, unitLabel: 'clean takes' }
          }
        ]
      }
    ]
  },
  {
    id: 'lib_rhythm_pocket_10',
    name: 'Rhythm & Metronome Pocket (10 min)',
    description: 'Lock in your internal clock across 4/4 and 3/4 time signatures with progressive BPM blocks for any instrument.',
    instructions: 'Works for guitar, bass, drums, piano, or vocals. Focus on landing squarely on beat 1.',
    category: 'music',
    discipline: 'music',
    activity: 'music',
    difficulty: 'beginner',
    tags: ['Metronome', 'Rhythm', 'Timing', 'Any Instrument'],
    icon: '🥁',
    items: [
      {
        id: 'rp1',
        itemType: 'interval',
        duration: 3,
        unit: 'minutes',
        type: 'warmup',
        description: 'Quarter & eighth-note groove (4/4 @ 75 BPM)',
        tools: [
          { id: 'rp1_m', type: 'metronome', enabled: true, config: { bpm: 75, beatsPerBar: 4, sound: 'woodblock', accentFirst: true, volume: 0.8 } }
        ]
      },
      {
        id: 'rp2',
        itemType: 'interval',
        duration: 3,
        unit: 'minutes',
        type: 'work',
        description: 'Waltz / 3-4 accents (3/4 @ 95 BPM)',
        tools: [
          { id: 'rp2_m', type: 'metronome', enabled: true, config: { bpm: 95, beatsPerBar: 3, sound: 'rimshot', accentFirst: true, volume: 0.8 } }
        ]
      },
      {
        id: 'rp3',
        itemType: 'interval',
        duration: 4,
        unit: 'minutes',
        type: 'work',
        description: 'Tight 16th-note subdivisions (4/4 @ 105 BPM)',
        tools: [
          { id: 'rp3_m', type: 'metronome', enabled: true, config: { bpm: 105, beatsPerBar: 4, sound: 'click', accentFirst: true, volume: 0.8 } }
        ]
      }
    ]
  },
  {
    id: 'lib_musician_daily_30',
    name: 'Daily Musician Practice (30 min)',
    description: 'Balanced 30-minute conservatory-style session: warm-up, technique with metronome, repertoire study, and creative improvisation.',
    instructions: 'Use the midpoint cue during repertoire to switch between your A and B songs.',
    category: 'music',
    discipline: 'music',
    activity: 'music',
    difficulty: 'advanced',
    tags: ['Music', 'Daily Practice', 'Scales', 'Repertoire'],
    icon: '🎵',
    items: [
      {
        id: 'md1',
        itemType: 'interval',
        duration: 5,
        unit: 'minutes',
        type: 'warmup',
        description: 'Warm-up & articulation exercises',
        tools: [
          { id: 'md1_m', type: 'metronome', enabled: true, config: { bpm: 85, beatsPerBar: 4, sound: 'woodblock', accentFirst: true, volume: 0.7 } }
        ]
      },
      {
        id: 'md2',
        itemType: 'interval',
        duration: 8,
        unit: 'minutes',
        type: 'work',
        description: 'Scales, arpeggios & speed drill',
        tools: [
          { id: 'md2_m', type: 'metronome', enabled: true, config: { bpm: 112, beatsPerBar: 4, sound: 'click', accentFirst: true, volume: 0.75 } }
        ]
      },
      {
        id: 'md3',
        itemType: 'interval',
        duration: 10,
        unit: 'minutes',
        type: 'work',
        description: 'Repertoire & song sections',
        tools: [
          { id: 'md3_p', type: 'periodic_cue', enabled: true, config: { intervalSec: 0, midpointEnabled: true, midpointLabel: 'Switch to second song / section', cueMode: 'both', sound: 'chime' } }
        ]
      },
      { id: 'md4', itemType: 'interval', duration: 2, unit: 'minutes', type: 'rest', description: 'Short ear & hand reset' },
      { id: 'md5', itemType: 'interval', duration: 5, unit: 'minutes', type: 'cooldown', description: 'Improvisation, ear training & fun jam' }
    ]
  },
  {
    id: 'lib_breathing_478',
    name: '4-7-8 Deep Reset Breathing (6 min)',
    description: 'Guided parasympathetic breathing session using the interactive Breathing Pacer to calm stress or wind down before sleep.',
    instructions: 'Inhale quietly through your nose for 4s, hold gently for 7s, and exhale slowly through your mouth for 8s.',
    category: 'focus',
    discipline: 'focus',
    activity: 'focus',
    difficulty: 'beginner',
    tags: ['Breathing', '4-7-8', 'Calm', 'Recovery'],
    icon: '🌬️',
    items: [
      { id: 'b478_1', itemType: 'interval', duration: 30, unit: 'seconds', type: 'preparation', description: 'Sit or lie down comfortably and relax your jaw' },
      {
        id: 'b478_2',
        itemType: 'interval',
        duration: 5,
        unit: 'minutes',
        type: 'recovery',
        description: 'Guided 4-7-8 Breathing',
        tools: [
          {
            id: 'b478_tool',
            type: 'breathing_pacer',
            enabled: true,
            config: { phases: [4, 7, 8, 0], cueMode: 'both', sound: 'soft' }
          }
        ]
      },
      { id: 'b478_3', itemType: 'interval', duration: 30, unit: 'seconds', type: 'cooldown', description: 'Return to natural breathing' }
    ]
  },
  {
    id: 'lib_box_breathing_focus',
    name: 'Box Breathing & Focus Sprint (15 min)',
    description: '3 minutes of Box Breathing (4-4-4-4) to clear mental noise followed by a 10-minute deep work sprint with a midpoint check-in.',
    instructions: 'Great before studying, coding, creative work, or music practice.',
    category: 'focus',
    discipline: 'focus',
    activity: 'focus',
    difficulty: 'beginner',
    tags: ['Focus', 'Box Breathing', 'Deep Work', 'Productivity'],
    icon: '🧠',
    items: [
      {
        id: 'bf1',
        itemType: 'interval',
        duration: 3,
        unit: 'minutes',
        type: 'warmup',
        description: 'Box Breathing (4-4-4-4) mental reset',
        tools: [
          {
            id: 'bf1_breath',
            type: 'breathing_pacer',
            enabled: true,
            config: { phases: [4, 4, 4, 4], cueMode: 'sound', sound: 'soft' }
          }
        ]
      },
      {
        id: 'bf2',
        itemType: 'interval',
        duration: 10,
        unit: 'minutes',
        type: 'work',
        description: 'Distraction-free single-task sprint',
        tools: [
          {
            id: 'bf2_cue',
            type: 'periodic_cue',
            enabled: true,
            config: { intervalSec: 0, midpointEnabled: true, midpointLabel: 'Halfway — stay locked in', cueMode: 'sound', sound: 'chime' }
          }
        ]
      },
      { id: 'bf3', itemType: 'interval', duration: 2, unit: 'minutes', type: 'cooldown', description: 'Stand up, stretch & review what you completed' }
    ]
  }
];

export function getStarterRoutinesForFocus(focusProfile = 'all') {
  if (focusProfile === 'music') {
    return LIBRARY_ROUTINES.filter((r) => getRoutineDiscipline(r) === 'music').slice(0, 3);
  }
  if (focusProfile === 'focus') {
    return LIBRARY_ROUTINES.filter((r) => getRoutineDiscipline(r) === 'focus').slice(0, 3);
  }
  if (focusProfile === 'fitness') {
    return LIBRARY_ROUTINES.filter((r) => getRoutineDiscipline(r) === 'fitness').slice(0, 3);
  }
  // Balanced showcase across all 3 pillars when 'all'
  const pickIds = ['lib_hiit_ignition', 'lib_guitar_technique_20', 'lib_breathing_478'];
  const picked = pickIds.map((id) => LIBRARY_ROUTINES.find((r) => r.id === id)).filter(Boolean);
  return picked.length === 3 ? picked : LIBRARY_ROUTINES.slice(0, 3);
}


