# Section Templates Management & Visual Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide a full Section Templates management hub inside the "Gestionar / Manage" page via tabs (`[ 📋 Rutinas ]` | `[ 📁 Plantillas ]`), and a dedicated visual **Section Template Editor** to create, edit, duplicate, and delete templates using the 3-level nesting, interval, and image rules.

**Architecture:** Polymorphic recursive template items schema stored in `rt_${uid}_section_templates`. Tabbed manage interface in `ManageRoutines.jsx`, dedicated editor in `CreateEditTemplate.jsx`, and deep cloning with new UUIDs.

**Tech Stack:** React 18, Vite, @dnd-kit/core, @dnd-kit/sortable, Vanilla CSS, Capacitor, LocalStorage.

---

### Task 1: API Layer for Template CRUD & Duplication
**Files:**
- Modify: `client/src/api.js`

- [ ] **Step 1:** Implement `getSectionTemplate(id)` to load a single template by ID with normalized recursive `items`.
- [ ] **Step 2:** Implement `createSectionTemplate(body)` and `updateSectionTemplate(id, body)` with validation.
- [ ] **Step 3:** Implement `duplicateSectionTemplate(id)` and `bulkDeleteSectionTemplates(ids)`.

---

### Task 2: Tabbed Manage Hub (`ManageRoutines.jsx`)
**Files:**
- Modify: `client/src/pages/ManageRoutines.jsx`
- Modify: `client/src/index.css`

- [ ] **Step 1:** Add tab switcher `[ 📋 Rutinas ({routines.length}) ]` | `[ 📁 Plantillas ({templates.length}) ]` with URL search param sync (`?tab=templates`).
- [ ] **Step 2:** Render templates list with search filter, depth badges, stats breakdown, multi-select, and actions (`✏️ Edit`, `📋 Duplicate`, `🗑 Delete`).

---

### Task 3: Visual Section Template Editor (`CreateEditTemplate.jsx` & `App.jsx`)
**Files:**
- Create: `client/src/pages/CreateEditTemplate.jsx`
- Modify: `client/src/App.jsx`

- [ ] **Step 1:** Create `CreateEditTemplate.jsx` supporting 3-level sections, interval image uploads, live duration stats, and saving.
- [ ] **Step 2:** Register routes `/templates/create` and `/templates/edit/:id` in `App.jsx`.

---

### Task 4: Internationalization & Translations
**Files:**
- Modify: `client/src/i18n/en.json`
- Modify: `client/src/i18n/es.json`

- [ ] **Step 1:** Add translation keys for tabs, template editor, stats, and delete confirmations.

---

### Task 5: Verification, Build & Production Deployment
- [ ] **Step 1:** Run build `npm --prefix client run build && npx cap sync`.
- [ ] **Step 2:** Copy bundle to `/Volumes/WebApps/JSCTrainer/` and verify on `http://juanjoshare.sytes.net:8017`.
