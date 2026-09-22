# Routine Sections & Duration Calculation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add optional "Section" grouping to routines with real-time duration summing per section and for the entire routine, nested drag-and-drop / editing, active section playback banner, and deploy the build to the IIS production folder.

**Architecture:** Routines use a polymorphic `items` array composed of standalone intervals (`itemType: 'interval'`) and section containers (`itemType: 'section'`). Legacy routines are auto-migrated on load. Centralized duration calculation utilities compute section sums and overall routine totals. The playback engine flattens items while preserving section metadata for rich playback UI.

**Tech Stack:** React 18, Vite, Vanilla CSS, React Context API, Web Audio API, IIS Production Host.

## Global Constraints
- Local-first architecture: All data persisted in `localStorage` under per-user keys (`rt_${uid}_routines`).
- No external backend dependencies for core timer and routine management.
- IIS Static Web App deploy path on macOS: `/Volumes/192.168.0.177/WebApps/JSCTrainer/`.
- Preserve Google Identity Services authentication and strict route guards.

---

### Task 1: Calculation & Data Model Utilities

**Files:**
- Create: `client/src/utils/routineCalculations.js`
- Modify: `client/src/api.js`

**Interfaces:**
- Consumes: Interval and Section objects
- Produces:
  - `intervalToSeconds(iv): number`
  - `calculateSectionDuration(section): number`
  - `calculateRoutineDuration(itemsOrRoutine): number`
  - `formatDuration(totalSec): string`
  - `getRoutineStats(itemsOrRoutine): { totalSeconds, formattedDuration, sectionCount, intervalCount }`
  - `flattenRoutineItems(itemsOrRoutine): Array<FlattenedInterval>`

- [ ] **Step 1: Create `client/src/utils/routineCalculations.js`**
Implement the math and normalization helpers for intervals, sections, formatting, and flattening.

- [ ] **Step 2: Update `client/src/api.js` for `items` and migration**
Update `validateRoutine`, `createRoutine`, `updateRoutine`, `duplicateRoutine`, and `ensureData` to support both `items` and legacy `intervals`.

---

### Task 2: Internationalization Keys

**Files:**
- Modify: `client/src/i18n/en.json`
- Modify: `client/src/i18n/es.json`

- [ ] **Step 1: Add Section and Duration translation keys in English (`en.json`)**
- [ ] **Step 2: Add Section and Duration translation keys in Spanish (`es.json`)**

---

### Task 3: Section UI Components & Interval List Editor

**Files:**
- Create: `client/src/components/SectionItemEditor.jsx`
- Modify: `client/src/components/IntervalListEditor.jsx`

**Interfaces:**
- `SectionItemEditor`: Renders a section container with header, live section duration badge, interval list inside the section, and section action buttons (Add Interval, Duplicate Section, Delete Section, Move Up/Down/Drag).
- `IntervalListEditor`: Renders the top-level list of polymorphic items (sections and standalone intervals), supporting top-level item reordering and modal triggers.

- [ ] **Step 1: Create `client/src/components/SectionItemEditor.jsx`**
- [ ] **Step 2: Update `client/src/components/IntervalListEditor.jsx` to render both Sections and standalone Intervals**

---

### Task 4: Create/Edit Routine Page Integration

**Files:**
- Modify: `client/src/pages/CreateEditRoutine.jsx`

- [ ] **Step 1: Update state and CRUD handlers in `CreateEditRoutine.jsx`**
Support `items` array, adding sections, adding intervals to root or to a specific section, duplicating sections, deleting sections, and importing/exporting json files with sections.
- [ ] **Step 2: Add Live Routine Duration Summary Bar**
Display the real-time calculated total duration and section/interval breakdown above the item editor.

---

### Task 5: Workout Playback Engine Integration

**Files:**
- Modify: `client/src/pages/Playback.jsx`

- [ ] **Step 1: Update playback queue generation using `flattenRoutineItems`**
Ensure each step carries `sectionId`, `sectionName`, `sectionIntervalIndex`, `sectionIntervalTotal`, and `sectionRemainingSec`.
- [ ] **Step 2: Render Active Section Banner and Progress Bar in Playback**
Display section details and section transition flash animations when active.

---

### Task 6: Manage Routines & Play Today Duration & Section Badges

**Files:**
- Modify: `client/src/pages/ManageRoutines.jsx`
- Modify: `client/src/pages/PlayToday.jsx`

- [ ] **Step 1: Update `ManageRoutines.jsx` to show total duration and section count**
- [ ] **Step 2: Update `PlayToday.jsx` to show calculated duration and section breakdown**

---

### Task 7: CSS Design Polish

**Files:**
- Modify: `client/src/index.css`

- [ ] **Step 1: Add styles for Section cards, section header, duration badges, live summary bar, and playback section header**

---

### Task 8: Verification, Production Build, and SMB Deployment

**Files:**
- Deploy destination: `/Volumes/192.168.0.177/WebApps/JSCTrainer/`

- [ ] **Step 1: Run Vite production build (`npm run build` in `client/`)**
- [ ] **Step 2: Copy `client/dist/*` to `/Volumes/192.168.0.177/WebApps/JSCTrainer/`**
- [ ] **Step 3: Verify the deployment on IIS `http://192.168.0.177:8017`**
