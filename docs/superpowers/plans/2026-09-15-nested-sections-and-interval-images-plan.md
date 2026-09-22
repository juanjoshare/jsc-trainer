# 3-Level Nested Routine Sections & Interval Media (Images) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Support 3-Level Nested Sections with hierarchical templates, real-time recursive duration calculations, plus up to 5 images per interval (compressed client-side strictly under 1 MB), interactive image grid in workout playback with full-size Lightbox preview, and JSON/CSV import/export.

**Architecture:** Polymorphic recursive tree (`items: Array<IntervalItem | SectionItem>`) bounded at depth 3. Client-side canvas image compressor producing WebP/JPEG data URLs under 1 MB. Interactive React lightbox and grid during playback.

**Tech Stack:** React 18, Vite, HTML5 Canvas, @dnd-kit/core, @dnd-kit/sortable, Vanilla CSS, Capacitor, LocalStorage.

---

### Task 1: Client-Side Image Compression & Helper Utilities
**Files:**
- Create: `client/src/utils/imageCompressor.js`
- Create: `client/src/utils/csvRoutineHelper.js`

- [ ] **Step 1:** Implement `compressImageFile(file, options)` in `imageCompressor.js` with canvas scaling and iterative quality reduction to enforce `< 1,000,000 bytes` (1 MB).
- [ ] **Step 2:** Implement `formatFileSize(bytes)` helper.
- [ ] **Step 3:** Implement `exportRoutineToCSV(routine)` and `parseRoutineFromCSV(csvText)` in `csvRoutineHelper.js`.

---

### Task 2: Core Math, Recursive Normalization & Data Layer
**Files:**
- Modify: `client/src/utils/routineCalculations.js`
- Modify: `client/src/api.js`

- [ ] **Step 1:** Upgrade `calculateSectionDuration` and `calculateRoutineDuration` to be fully recursive.
- [ ] **Step 2:** Implement `calculateSubtreeDepth` and recursive `normalizeItems`.
- [ ] **Step 3:** Upgrade `flattenRoutineItems` to preserve `images: []` and build multi-level breadcrumbs `sectionBreadcrumbs: [{ id, name, depth }]`.
- [ ] **Step 4:** Update `api.js` routine and template persistence to handle recursive items and interval images.

---

### Task 3: Interval Form Modal with Image Uploader & Thumbnail Strip
**Files:**
- Modify: `client/src/components/IntervalFormModal.jsx`
- Modify: `client/src/index.css`

- [ ] **Step 1:** Add dropzone & file picker for up to 5 images with instant client-side compression.
- [ ] **Step 2:** Render thumbnail previews with compression size badge and delete (`🗑`) buttons.
- [ ] **Step 3:** Restrict upload when 5 images are reached.

---

### Task 4: Recursive Section Editor & Routine Builder
**Files:**
- Modify: `client/src/components/SectionItemEditor.jsx`
- Modify: `client/src/components/IntervalListEditor.jsx`
- Modify: `client/src/pages/CreateEditRoutine.jsx`
- Modify: `client/src/index.css`

- [ ] **Step 1:** Update `SectionItemEditor` with `depth` (1, 2, 3), recursive child rendering, and depth gating (`+ Add Sub-section` disabled at depth 3).
- [ ] **Step 2:** Add depth styling (`.depth-1`, `.depth-2`, `.depth-3`) and interval camera icon badge (`📷 3`).
- [ ] **Step 3:** Update `CreateEditRoutine` to support recursive path mutations, template insertion, and CSV/JSON export/import.

---

### Task 5: Hierarchical Section Templates & Depth Validation Modals
**Files:**
- Modify: `client/src/components/SaveSectionTemplateModal.jsx`
- Modify: `client/src/components/SectionTemplatePickerModal.jsx`

- [ ] **Step 1:** Update `SaveSectionTemplateModal` to show recursive sub-sections and images preview.
- [ ] **Step 2:** Update `SectionTemplatePickerModal` to validate remaining allowed depth (`targetDepth + templateDepth <= 3`).

---

### Task 6: Playback Interactive Image Grid & Full-Size Lightbox
**Files:**
- Modify: `client/src/pages/Playback.jsx`
- Modify: `client/src/index.css`

- [ ] **Step 1:** Render multi-level section breadcrumbs (`📁 Warmup ❯ 📁 Circuit ❯ 📁 Tabata`).
- [ ] **Step 2:** Render interactive image gallery grid (hero if 1, responsive grid if 2-5).
- [ ] **Step 3:** Implement full-size Lightbox modal allowing enlarged viewing while the timer continues running in the background.

---

### Task 7: Internationalization & Translations
**Files:**
- Modify: `client/src/i18n/en.json`
- Modify: `client/src/i18n/es.json`

- [ ] **Step 1:** Add translation keys for images, max limit, file size, CSV export/import, and depth warnings.

---

### Task 8: Verification, Build & Production Deployment
- [ ] **Step 1:** Run verification test script on compression, calculations, and CSV parsing.
- [ ] **Step 2:** Build production bundle `npm run build && npx cap sync` in `client/`.
- [ ] **Step 3:** Deploy bundle to IIS SMB volume `/Volumes/192.168.0.177/WebApps/JSCTrainer/`.
- [ ] **Step 4:** Verify live app on `http://192.168.0.177:8017`.
