/**
 * JSCTrainer 2.0 Original Built-In Routine Library
 * 12 Categories across Beginner, Intermediate, and Advanced levels.
 */

export const LIBRARY_CATEGORIES = [
  { id: 'hiit', labelKey: 'Lib.CatHiit', defaultLabel: 'HIIT', icon: '⚡' },
  { id: 'tabata', labelKey: 'Lib.CatTabata', defaultLabel: 'Tabata', icon: '🔥' },
  { id: 'emom', labelKey: 'Lib.CatEmom', defaultLabel: 'EMOM', icon: '⏱️' },
  { id: 'amrap', labelKey: 'Lib.CatAmrap', defaultLabel: 'AMRAP', icon: '🔁' },
  { id: 'circuit', labelKey: 'Lib.CatCircuit', defaultLabel: 'Circuit Training', icon: '🔄' },
  { id: 'boxing', labelKey: 'Lib.CatBoxing', defaultLabel: 'Boxing', icon: '🥊' },
  { id: 'strength', labelKey: 'Lib.CatStrength', defaultLabel: 'Strength Intervals', icon: '🏋️' },
  { id: 'cardio', labelKey: 'Lib.CatCardio', defaultLabel: 'Cardio', icon: '🏃' },
  { id: 'mobility', labelKey: 'Lib.CatMobility', defaultLabel: 'Mobility', icon: '🌀' },
  { id: 'stretching', labelKey: 'Lib.CatStretching', defaultLabel: 'Stretching', icon: '🧘' },
  { id: 'warmup', labelKey: 'Lib.CatWarmup', defaultLabel: 'Warm-up', icon: '☀️' },
  { id: 'cooldown', labelKey: 'Lib.CatCooldown', defaultLabel: 'Cooldown', icon: '❄️' }
];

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
  }
];

