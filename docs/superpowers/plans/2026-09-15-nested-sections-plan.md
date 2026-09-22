# 3-Level Nested Routine Sections & Hierarchical Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow routines to contain nested sections up to 3 levels deep (Routine ➔ Level 1 ➔ Level 2 ➔ Level 3), where each level can contain intervals and sub-sections, with real-time recursive duration summation, hierarchical section template saving and insertion with depth constraints, and multi-level breadcrumbs during playback.

**Architecture:** Polymorphic recursive tree structure where `items: Array<IntervalItem | SectionItem>`. Max depth is bounded at 3 levels. Calculations, stats, cloning, template storage, and flattening for playback operate recursively on the tree.

**Tech Stack:** React 18, Vite, @dnd-kit/core, @dnd-kit/sortable, Vanilla CSS, Capacitor, LocalStorage.

## Global Constraints
- Maximum nesting level is strictly 3.
- All user data remains local-first and isolated per user in localStorage.
- Web deployment path on macOS: `/Volumes/192.168.0.177/WebApps/JSCTrainer/` (`http://192.168.0.177:8017`).

---

### Task 1: Core Mathematical, Recursive & Normalization Utilities
**Files:**
- Modify: `client/src/utils/routineCalculations.js`
- Modify: `client/src/api.js`

- [ ] **Step 1:** Implement recursive `calculateSectionDuration(section)` to sum all nested intervals and sub-sections.
- [ ] **Step 2:** Implement `calculateSubtreeDepth(sectionOrItems)` to compute max section nesting depth.
- [ ] **Step 3:** Implement recursive `normalizeItems(routineOrItems)` ensuring legacy `intervals` on sections are transformed to `items` and all items have valid UUIDs.
- [ ] **Step 4:** Implement recursive `flattenRoutineItems(routineOrItems)` to generate execution queue with `sectionBreadcrumbs: [{ id, name, depth }]`, `sectionBreadcrumbText`, `sectionName`, `sectionIntervalIndex`, `sectionIntervalTotal`, `sectionDurationSec`.
- [ ] **Step 5:** Update `api.js` to support recursive routines, templates, cloning, and validations up to depth 3.

---

### Task 2: Recursive Tree Updates in Routine Builder (`CreateEditRoutine.jsx`)
**Files:**
- Modify: `client/src/pages/CreateEditRoutine.jsx`

- [ ] **Step 1:** Implement path-based tree traversal and mutation helpers (`getItemAtPath`, `updateItemAtPath`, `deleteItemAtPath`, `insertItemAtPath`, `duplicateItemAtPath`).
- [ ] **Step 2:** Update interval add/edit/delete/duplicate to work with arbitrary nesting paths `[...sectionIndices]`.
- [ ] **Step 3:** Update section add/sub-section add/duplicate/delete/rename to operate on nested paths.
- [ ] **Step 4:** Integrate template insertion at any path with depth validation (`targetDepth + templateDepth <= 3`).
- [ ] **Step 5:** Update JSON Import & Export to support recursive `items` structure.

---

### Task 3: Recursive Section Editor & Visual Nesting
**Files:**
- Modify: `client/src/components/SectionItemEditor.jsx`
- Modify: `client/src/components/IntervalListEditor.jsx`
- Modify: `client/src/index.css`

- [ ] **Step 1:** Refactor `SectionItemEditor.jsx` to take `depth` (1, 2, or 3) and `path: number[]`.
- [ ] **Step 2:** Render child `items` recursively: render nested `SectionItemEditor` when item is a section, or `NestedSortableInterval` when item is an interval.
- [ ] **Step 3:** Conditionally render `+ Add Sub-section` and `📑 From Template` at depths 1 and 2; hide `+ Add Sub-section` at depth 3.
- [ ] **Step 4:** Add CSS classes for depth levels (`depth-1`, `depth-2`, `depth-3`) with distinct border colors (primary, violet, cyan) and margin indentations.

---

### Task 4: Hierarchical Section Templates & Modals
**Files:**
- Modify: `client/src/components/SaveSectionTemplateModal.jsx`
- Modify: `client/src/components/SectionTemplatePickerModal.jsx`
- Modify: `client/src/i18n/en.json`
- Modify: `client/src/i18n/es.json`

- [ ] **Step 1:** Update `SaveSectionTemplateModal.jsx` to show recursive preview of nested sub-sections, total intervals, depth, and duration.
- [ ] **Step 2:** Update `SectionTemplatePickerModal.jsx` to accept `targetDepth`, compute `templateDepth`, and disable insertion with a badge if `targetDepth + templateDepth > 3`.
- [ ] **Step 3:** Add i18n keys in `en.json` and `es.json` for nested sections, sub-sections, and depth alerts.

---

### Task 5: Hierarchical Workout Playback Display (`Playback.jsx`)
**Files:**
- Modify: `client/src/pages/Playback.jsx`
- Modify: `client/src/index.css`

- [ ] **Step 1:** Display active hierarchical breadcrumbs during workout (`📁 Section L1 ❯ 📁 Sub-section L2 ❯ 📁 Sub-section L3`).
- [ ] **Step 2:** Display countdown timer and progress for the active innermost section.
- [ ] **Step 3:** Update visual flash overlay to announce section hierarchy transitions.

---

### Task 6: Verification, Build & Production Deployment
- [ ] **Step 1:** Run a node verification script to test recursive math, depth calculations, and flattening.
- [ ] **Step 2:** Build production bundle `npm run build && npx cap sync` in `client/`.
- [ ] **Step 3:** Deploy bundle to IIS SMB volume `/Volumes/192.168.0.177/WebApps/JSCTrainer/`.
- [ ] **Step 4:** Verify application live on `http://192.168.0.177:8017`.
