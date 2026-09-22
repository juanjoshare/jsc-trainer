# 3-Level Nested Routine Sections & Hierarchical Templates Design Spec

## 1. Overview
This design extends the **Routine Trainer** application to support **Nested Sections (Secciones Anidadas)** up to **3 levels of depth** (e.g., Routine ➔ Section Level 1 ➔ Section Level 2 ➔ Section Level 3, where any level can contain both sub-sections and intervals).

Furthermore, the **Section Templates (Plantillas de Sección)** feature is upgraded to work hierarchically:
- Any section at any level (1, 2, or 3) can be saved as a persistent template, storing its complete nested subtree.
- Section templates can be inserted at any level in the routine, with automatic depth validation to ensure the 3-level ceiling is never exceeded.

---

## 2. Architecture & Data Model

### 2.1. Polymorphic Recursive `items` Schema
A Routine and any Section entity utilize a unified recursive `items` array:

```typescript
type IntervalItem = {
  id: string;
  itemType: 'interval';
  duration: number; // positive integer
  unit: 'seconds' | 'minutes';
  type: string; // e.g. "work", "rest", "warmup", "cooldown"
  description: string;
};

type SectionItem = {
  id: string;
  itemType: 'section';
  name: string; // Section Title (required)
  description?: string; // Optional notes
  items: Array<IntervalItem | SectionItem>; // Recursive items array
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

type SectionTemplate = {
  id: string;
  name: string;
  description?: string;
  items: Array<IntervalItem | SectionItem>; // Stores full recursive subtree
  createdAt: string;
};
```

### 2.2. Backward Compatibility & Data Migration
- **Legacy 1-Level Section Migration**:
  - In `client/src/utils/routineCalculations.js` and `client/src/api.js`, if a section has `intervals` but lacks `items`, it is transparently migrated to:
    `items: section.intervals.map(iv => ({ ...iv, itemType: 'interval' }))`.
  - Section templates with `intervals` are likewise normalized to `items`.
- **Derived Flat Intervals for Compatibility**:
  - `routine.intervals` continues to be populated as a flat projection for any legacy listeners/exports.

---

## 3. Depth Constraints & Subtree Math

### 3.1. Depth Rules
- **Depth 1 (Root Section)**: Located directly in the routine's `items`. Can contain intervals and Level 2 Sections.
- **Depth 2 (Sub-section)**: Located inside a Level 1 Section. Can contain intervals and Level 3 Sections.
- **Depth 3 (Sub-section L3)**: Located inside a Level 2 Section. Can contain **only Intervals** (no further sub-sections).

### 3.2. Subtree Depth Calculation
A helper function `calculateSubtreeDepth(sectionOrItems)` calculates the maximum section nesting level within a subtree:
- Pure interval list: depth = 0.
- Section containing only intervals: depth = 1.
- Section containing a sub-section of intervals: depth = 2.
- Section containing a sub-section with a sub-section: depth = 3.

When inserting a template into a parent at depth `currentDepth` (where root is 0, L1 is 1, L2 is 2):
$$\text{currentDepth} + \text{templateDepth} \le 3$$
If inserting would exceed 3 levels, the template is marked as incompatible in the template picker for that target level.

---

## 4. Recursive Calculations & Flattening

### 4.1. Core Utilities (`routineCalculations.js`)
- `intervalToSeconds(interval)`: Converts duration/unit to seconds.
- `calculateSectionDuration(section)`: Recursively traverses `section.items`, summing interval durations and calling `calculateSectionDuration` for nested sections.
- `calculateRoutineDuration(routineOrItems)`: Recursively computes the grand total duration in seconds.
- `getRoutineStats(routineOrItems)`: Returns `{ totalSeconds, formattedDuration, sectionCount, intervalCount }` traversing all nested levels.
- `flattenRoutineItems(routineOrItems)`: Flattens the hierarchy into a linear sequence of execution steps for `Playback.jsx`. Each step includes:
  - Interval properties (`id`, `duration`, `unit`, `type`, `description`).
  - Section context:
    - `inSection`: boolean.
    - `sectionBreadcrumbs`: Array of parent sections `[{ id, name, depth }]`.
    - `sectionName`: Name of the innermost section.
    - `sectionBreadcrumbText`: E.g. `"Warmup Block > Cardio Circuit > Tabata Sprint"`.
    - `sectionIntervalIndex`: 0-based index of interval within innermost section.
    - `sectionIntervalTotal`: Total count of intervals in innermost section.
    - `sectionDurationSec`: Total duration of innermost section.

---

## 5. UI / UX Design

### 5.1. Recursive Section Editor (`SectionItemEditor.jsx` & `IntervalListEditor.jsx`)
- **`SectionItemEditor`** accepts `depth` (1, 2, or 3) and `path` (index path like `[0, 2]`).
- **Visual Styling per Depth**:
  - **Level 1**: Accent border (`--primary`), subtle dark background, badge `L1 · Section`.
  - **Level 2**: Indented margin-left (`16px`), secondary border accent (e.g. Cyan/Purple tint), badge `L2 · Sub-section`.
  - **Level 3**: Further indented (`32px`), tertiary border accent (e.g. Amber/Emerald tint), badge `L3 · Sub-section`.
- **Level Actions**:
  - `+ Add Interval`: Available at Depth 1, 2, 3.
  - `+ Add Sub-section`: Available at Depth 1 (creates L2) and Depth 2 (creates L3). Hidden/disabled at Depth 3.
  - `📑 From Template`: Opens template picker filtered to templates that fit `depth + templateDepth <= 3`.
  - `💾 Save as Template`: Opens modal to save this specific section subtree as a reusable template.
  - `📋 Duplicate`: Duplicates this section with all its nested items (recursively generating new IDs).
  - `🗑 Delete`: Deletes this section and its children.

### 5.2. Section Template Picker & Save Modals
- **`SaveSectionTemplateModal`**: Displays recursive preview of nested sub-sections and intervals, total duration, and template name/description input.
- **`SectionTemplatePickerModal`**: Shows template depth badge (e.g. `Depth: 2 levels`, `⏱ 3m 45s · 4 intervals`), search filter, and disables/indicates if a template is too deep for the target insertion level.

### 5.3. Playback Screen (`Playback.jsx`)
- Displays hierarchical breadcrumbs during workout:
  `📁 Warmup Block ❯ 📁 Cardio Circuit ❯ 📁 Tabata Sprint (1/4)`
- Interval countdown timer and innermost section countdown timer.
- Section transition flash notifications reflecting the active section name.

---

## 6. Verification & Testing Plan

1. **Unit & Calculation Tests**:
   - Verify recursive duration summing across 1, 2, and 3 level nesting.
   - Verify flattening and breadcrumb generation for deeply nested structures.
   - Verify subtree depth validation logic.
2. **Interactive UI Verification**:
   - Create 3-level nested routine: L1 Section ➔ L2 Sub-section ➔ L3 Sub-section ➔ Intervals.
   - Verify L3 cannot add another sub-section (depth limit strictly enforced).
   - Save L2 and L3 sections as templates.
   - Insert multi-level templates into root, L1, and L2 sections.
   - Reorder and duplicate nested sections.
3. **Playback Execution**:
   - Run workout with 3-level nesting; verify breadcrumbs, progress bars, and transitions.
4. **Build & Production Deployment**:
   - Run `npm run build && npx cap sync` in `client/`.
   - Copy `dist/*` to IIS production path: `/Volumes/192.168.0.177/WebApps/JSCTrainer/`.
   - Verify live app at `http://192.168.0.177:8017`.
