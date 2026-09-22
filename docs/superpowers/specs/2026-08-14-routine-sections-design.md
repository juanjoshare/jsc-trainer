# Routine Sections & Duration Calculation Design Spec

## 1. Overview
The **Routine Trainer** application currently supports flat lists of intervals within routines. This design introduces **Sections** — a flexible, optional grouping layer within routines.

A Routine can contain:
- 0, 1, or more Sections.
- 0, 1, or more standalone Intervals.
- Standalone Intervals and Sections can be interleaved in any sequence (e.g. *Intro Warmup Interval* ➔ *Section A (Circuit 1)* ➔ *Mid-workout Rest Interval* ➔ *Section B (Circuit 2)* ➔ *Cooldown Interval*).

Each Section displays the real-time sum of the intervals within it. Each Routine displays the aggregate sum of all sections and standalone intervals composing it.

---

## 2. Architecture & Data Model

### 2.1. Polymorphic `items` Schema
A Routine entity will use an `items` array where each element is typed:

```typescript
type IntervalItem = {
  id: string;
  itemType: 'interval';
  duration: number; // positive integer
  unit: 'seconds' | 'minutes';
  type: string; // matches config.intervalTypes value (e.g. "work", "rest", "warmup", "cooldown")
  description: string;
};

type SectionItem = {
  id: string;
  itemType: 'section';
  name: string; // Section Title (required)
  description?: string; // Optional notes
  intervals: Array<Omit<IntervalItem, 'itemType'>>; // list of intervals inside the section
};

type Routine = {
  id: string;
  name: string;
  description?: string;
  activity?: string;
  items: Array<IntervalItem | SectionItem>;
  schedule?: {
    daysOfWeek: string[];
    timeOfDay?: string;
  };
};
```

### 2.2. Backward Compatibility & Data Migration
- In `client/src/api.js`, the initialization and loader functions will inspect legacy routines:
  - If `routine.intervals` exists and `routine.items` does not, it converts `routine.intervals` into `items: routine.intervals.map(iv => ({ ...iv, itemType: 'interval' }))`.
  - For backward compatibility with any external tool or session record, a utility `flattenRoutineIntervals(routine)` extracts a linear list of intervals (with attached section metadata).
- JSON Export/Import:
  - Supports both legacy exports (with `intervals`) and new exports (with `items`).

---

## 3. Real-Time Duration & Count Calculations

### 3.1. Calculation Utilities
- `intervalToSeconds(interval)`: Converts `duration` and `unit` to seconds.
- `calculateSectionDuration(section)`: Sums `intervalToSeconds(iv)` for all intervals in `section.intervals`.
- `calculateRoutineDuration(routineOrItems)`:
  - Sums durations of all standalone intervals (`itemType === 'interval'`) and all section intervals (`itemType === 'section'`).
- `formatDuration(totalSeconds)`: Returns human-friendly string (e.g. `45s`, `4m 30s`, `1h 15m`).
- `getRoutineItemCounts(routineOrItems)`: Returns `{ sectionCount, intervalCount }` (where `intervalCount` is total intervals across all sections + standalone).

---

## 4. UI / UX Design

### 4.1. Routine Builder (`CreateEditRoutine.jsx` & `IntervalListEditor.jsx`)
1. **Live Summary Bar**:
   - Placed prominently above the item list.
   - Shows: `⏱ Total Duration: [Formatted Sum]` and `📊 [X] Sections · [Y] Total Intervals`.
   - Live updates on every add, edit, reorder, duplicate, or delete action.
2. **Action Bar**:
   - `+ Add Interval`: Opens interval modal to add a standalone interval.
   - `+ Add Section`: Prompts or adds a new Section container.
3. **Section Container Card**:
   - Distinct themed card with accent border/background.
   - Header with:
     - Section Title input/inline edit.
     - Section Duration Badge (e.g. `⏱ 4m 30s · 3 intervals`).
     - Actions: `+ Add Interval to Section`, `📋 Duplicate Section` (clones section & nested intervals), `🗑 Delete Section`.
     - Drag handle to reorder the entire section block relative to other items.
   - Body:
     - Nested sortable list of intervals inside the section.
     - Edit, duplicate, delete, and reorder controls for individual intervals within the section.
4. **Standalone Intervals**:
   - Standard sortable cards interleaved in the main list.

### 4.2. Workout Playback Engine (`Playback.jsx`)
1. **Queue Linearization**:
   - The playback queue flattens `items` into a sequential step list where each step retains:
     - All interval properties (`duration`, `unit`, `type`, `description`).
     - Optional section context: `{ sectionId, sectionName, sectionIntervalIndex, sectionIntervalTotal, sectionRemainingSec }`.
2. **Active Section UI**:
   - When executing an interval inside a section:
     - Display a prominent Section Header Pill: `📁 [Section Name] (Interval [X] of [Y])`.
     - Section remaining countdown timer / progress.
     - Visual flash notification on section transition: `⚡ SECTION: [NAME]`.
   - When executing a standalone interval:
     - Section header collapses cleanly.
3. **Progress Indicators**:
   - Interval Progress (% and remaining time).
   - Section Progress (% and remaining time) if inside a section.
   - Overall Routine Progress (% and remaining total time).

### 4.3. Routine Management & Play Today (`ManageRoutines.jsx` & `PlayToday.jsx`)
- Cards and table rows display:
  - Routine Name, Activity badge.
  - Calculated **Total Duration Sum** (e.g. `⏱ 14m 30s`).
  - Breakdown: `[X] Sections · [Y] Intervals` (or `[Y] Intervals` if 0 sections).

### 4.4. Internationalization (`i18n`)
Add translation keys in `en.json` and `es.json`:
- `CreateEdit.AddSection` ("+ Add Section" / "+ Añadir Sección")
- `CreateEdit.SectionName` ("Section Name" / "Nombre de la Sección")
- `CreateEdit.SectionNamePlaceholder` ("e.g., Warmup Circuit, Core Blast" / "ej., Circuito de Calentamiento, Abdominales")
- `CreateEdit.SectionTotal` ("Section Total" / "Total de la Sección")
- `CreateEdit.DuplicateSection` ("Duplicate Section" / "Duplicar Sección")
- `CreateEdit.DeleteSection` ("Delete Section" / "Eliminar Sección")
- `CreateEdit.AddIntervalToSection` ("+ Add Interval" / "+ Añadir Intervalo")
- `CreateEdit.TotalDuration` ("Total Duration" / "Duración Total")
- `CreateEdit.SectionsCount` ("{count} Sections" / "{count} Secciones")
- `CreateEdit.IntervalsTotalCount` ("{count} Total Intervals" / "{count} Intervalos Totales")
- `Playback.Section` ("Section" / "Sección")

---

## 5. Verification & Testing Plan
1. **Unit & Logic Verification**:
   - Calculation helper tests for mixed items, empty sections, single-item routines.
   - Data migration test: Verify legacy routines with `intervals` convert without loss.
2. **UI & Interaction Verification**:
   - Create routine with 0 sections, mixed intervals.
   - Create routine with multiple sections and standalone intervals.
   - Add/edit/delete intervals inside and outside sections; verify section duration sum and routine total sum update instantly.
   - Test section duplication and reordering.
3. **Playback Verification**:
   - Run workout with mixed sections; verify active section banner, step progression, sounds, and visual transition flashes.
4. **Build & Production Deployment**:
   - Run `npm run build` in `client/` to generate `dist/`.
   - Copy `dist/*` to the target IIS SMB volume: `/Volumes/192.168.0.177/WebApps/JSCTrainer/`.
   - Verify web app loads and functions properly on `http://192.168.0.177:8017`.
