# UI Text Review & Tooltips Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Review all text across the app and add translated `title` attributes (hints) to all buttons, links, and clickable actions to improve accessibility and UX.

**Architecture:** Modify React components to utilize the `t()` function (from `useConfig`) for `title` attributes on all interactive elements. Add the corresponding translation keys to both English and Spanish localization files.

**Tech Stack:** React, JSX, internal `i18n` logic.

## Global Constraints

- Use the `t()` function for all visible text and `title` attributes.
- Translation keys for hints should follow a pattern like `Hint.[ActionName]` (e.g., `Hint.PlayRoutine`, `Hint.EditInterval`).
- English translations go in `client/src/i18n/en.json`, Spanish in `client/src/i18n/es.json`.
- Do not remove existing accessible labels; only add `title` to `<button>`, `<a>`, `<Link>`, and `onClick` interactive elements.
- The app uses CSS classes from Vanilla CSS, do not alter CSS logic during this plan.

---

### Task 1: Core Navigation and Main Pages

**Files:**
- Modify: `client/src/App.jsx` (Navbar buttons/links)
- Modify: `client/src/pages/Home.jsx`
- Modify: `client/src/pages/PlayToday.jsx`
- Modify: `client/src/pages/ManageRoutines.jsx`
- Modify: `client/src/pages/Tracking.jsx`
- Modify: `client/src/pages/Help.jsx`
- Modify: `client/src/pages/Config.jsx`
- Modify: `client/src/components/LoginPage.jsx`
- Modify: `client/src/i18n/en.json`
- Modify: `client/src/i18n/es.json`

**Interfaces:**
- Consumes: Existing interactive elements.
- Produces: Updated components with `title={t('Hint.SomeAction')}`.

- [ ] **Step 1: Identify all clickable elements in Core Navigation and Main Pages**
Scan the target files for `<button>`, `<Link>`, `<a href>`, and elements with `onClick`. Note down the required actions (e.g. Logout, Go to Settings, Edit Routine).

- [ ] **Step 2: Add translation keys for Task 1 to `en.json` and `es.json`**
```json
// Example addition to en.json
"Hint.GoToHome": "Go to Home",
"Hint.Logout": "Sign out of your account",
"Hint.DeleteRoutine": "Delete this routine",
// etc...
```

- [ ] **Step 3: Modify React components to include the `title` attribute**
```javascript
// Example modification in App.jsx
<button 
  className="nav-btn" 
  onClick={handleLogout} 
  title={t('Hint.Logout')}
>
  Logout
</button>
```

- [ ] **Step 4: Verify build succeeds**
Run: `npm run build` inside `client/`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add client/src/App.jsx client/src/pages/*.jsx client/src/components/LoginPage.jsx client/src/i18n/*.json
git commit -m "feat: add hints to core navigation and main pages"
```

### Task 2: Routine and Template Editors

**Files:**
- Modify: `client/src/pages/CreateEditRoutine.jsx`
- Modify: `client/src/pages/CreateEditTemplate.jsx`
- Modify: `client/src/components/EditorStickyBar.jsx`
- Modify: `client/src/pages/Playback.jsx`
- Modify: `client/src/i18n/en.json`
- Modify: `client/src/i18n/es.json`

**Interfaces:**
- Consumes: Action buttons like Save, Cancel, Add Interval, Play/Pause.

- [ ] **Step 1: Identify clickable elements in Editor and Playback files**

- [ ] **Step 2: Add translation keys for Task 2 to `en.json` and `es.json`**
```json
// Example addition to en.json
"Hint.SaveRoutine": "Save your routine",
"Hint.CancelEdit": "Cancel without saving",
"Hint.PlayPause": "Play or pause the timer",
```

- [ ] **Step 3: Modify React components to include the `title` attribute**
Update `CreateEditRoutine.jsx`, `CreateEditTemplate.jsx`, `EditorStickyBar.jsx`, and `Playback.jsx` to bind `title={t('Hint.XXX')}`.

- [ ] **Step 4: Verify build succeeds**
Run: `npm run build` inside `client/`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add client/src/pages/CreateEditRoutine.jsx client/src/pages/CreateEditTemplate.jsx client/src/components/EditorStickyBar.jsx client/src/pages/Playback.jsx client/src/i18n/*.json
git commit -m "feat: add hints to editors and playback"
```

### Task 3: Sections, Intervals, and Schedule Components

**Files:**
- Modify: `client/src/components/SectionItemEditor.jsx`
- Modify: `client/src/components/IntervalListEditor.jsx`
- Modify: `client/src/components/ScheduleSection.jsx`
- Modify: `client/src/i18n/en.json`
- Modify: `client/src/i18n/es.json`

**Interfaces:**
- Consumes: Drag-and-drop handles, remove interval buttons, add section buttons.

- [ ] **Step 1: Identify clickable elements in these granular components**

- [ ] **Step 2: Add translation keys for Task 3 to `en.json` and `es.json`**
```json
// Example addition to en.json
"Hint.DragToReorder": "Drag to reorder",
"Hint.RemoveInterval": "Remove this interval",
```

- [ ] **Step 3: Modify React components to include the `title` attribute**
Update the components with the newly added hint keys.

- [ ] **Step 4: Verify build succeeds**
Run: `npm run build` inside `client/`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add client/src/components/SectionItemEditor.jsx client/src/components/IntervalListEditor.jsx client/src/components/ScheduleSection.jsx client/src/i18n/*.json
git commit -m "feat: add hints to sections and intervals components"
```

### Task 4: Modals and Miscellaneous Components

**Files:**
- Modify: `client/src/components/IntervalFormModal.jsx`
- Modify: `client/src/components/SaveSectionTemplateModal.jsx`
- Modify: `client/src/components/SectionTemplatePickerModal.jsx`
- Modify: `client/src/components/Toast.jsx`
- Modify: `client/src/i18n/en.json`
- Modify: `client/src/i18n/es.json`

**Interfaces:**
- Consumes: Close modal buttons, form submits, template selection items.

- [ ] **Step 1: Identify clickable elements in modals**

- [ ] **Step 2: Add translation keys for Task 4 to `en.json` and `es.json`**
```json
// Example addition to en.json
"Hint.CloseModal": "Close without saving",
"Hint.ConfirmAction": "Confirm this action",
```

- [ ] **Step 3: Modify React components to include the `title` attribute**
Update modals to use the `title` attribute for buttons like 'X' close, Submit, or select template.

- [ ] **Step 4: Verify build succeeds**
Run: `npm run build` inside `client/`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add client/src/components/*Modal.jsx client/src/components/Toast.jsx client/src/i18n/*.json
git commit -m "feat: add hints to modals and miscellaneous components"
```

### Task 5: Final Review & Build

**Files:**
- Modify: None (Verification step)

- [ ] **Step 1: Grep search for any remaining `button` or `Link` missing a `title`**
Run: `grep -r "<button" client/src/ | grep -v "title="`
Note: Exclude edge cases where a title is explicitly unneeded or passed as props, but aim for full coverage.

- [ ] **Step 2: Final Production Build and Deploy Script Verification**
Run: `cd client && npm run build`
Expected: PASS

- [ ] **Step 3: Final Commit (if any lingering additions were made)**
```bash
git commit -m "chore: final ui text and hint review cleanup"
```
