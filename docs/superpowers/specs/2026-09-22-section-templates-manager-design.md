# Section Templates Management & Full Editor Design Spec

## 1. Overview
This design introduces a dedicated management hub (tabbed within **Gestionar / Manage**) and a full visual **Section Template Editor** to create, edit, duplicate, and delete Section Templates with the exact same 3-level nested section, interval, and image rules defined for routines.

---

## 2. Navigation & Architecture

### 2.1. Tabbed Manage Screen (`ManageRoutines.jsx`)
- Located at `/manage`.
- Header contains a prominent tab switcher:
  - **`📋 Rutinas ({count})`**: Existing routines management table.
  - **`📁 Plantillas ({count})`**: New section templates management view.
- **Templates View Actions**:
  - `+ Nueva Plantilla`: Navigates to `/templates/create`.
  - Search bar: Filter templates by name and description in real-time.
  - Multi-select checkbox bar: Bulk delete selected templates.
  - Individual Row/Card Actions:
    - `✏️ Editar`: Navigates to `/templates/edit/:id`.
    - `📋 Duplicar`: Creates a full clone with fresh UUIDs and `(copy)`.
    - `🗑 Eliminar`: Single item delete with confirmation modal.
  - Template Metadata badges:
    - Total calculated duration (`⏱ 4m 30s`).
    - Maximum depth badge (`L1`, `L2`, `L3`).
    - Breakdown (`[X] Sub-secciones · [Y] Intervalos · 🖼 [Z] Imágenes`).

### 2.2. Dedicated Section Template Editor (`CreateEditTemplate.jsx`)
- Routes:
  - `/templates/create` (Create new template)
  - `/templates/edit/:id` (Edit existing template)
- Features:
  - **Template Name & Description**: Required name and optional notes.
  - **Live Summary Bar**: Real-time duration summation, section counts, and interval counts.
  - **3-Level Nested Structure**:
    - Add standalone intervals or Level 1 / Level 2 / Level 3 sections.
    - Level 3 strictly restricted to intervals only.
  - **Interval Form & Image Uploads**:
    - Attach up to 5 images per interval (compressed client-side strictly under 1 MB).
  - **Reorder, Duplicate, & Delete**: Full Drag & Drop and path-based tree operations.
  - **Insert Sub-templates**: Insert other templates within depth limits ($\text{currentDepth} + \text{tplDepth} \le 3$).

---

## 3. Data Layer (`api.js`)
- `getSectionTemplates()`: Returns all templates normalized.
- `getSectionTemplate(id)`: Returns single normalized template by ID.
- `createSectionTemplate(body)`: Validates name and interval count, generates UUIDs, and saves to `rt_${uid}_section_templates`.
- `updateSectionTemplate(id, body)`: Updates existing template by ID.
- `duplicateSectionTemplate(id)`: Clones template subtree and images with fresh UUIDs.
- `deleteSectionTemplate(id)` / `bulkDeleteSectionTemplates(ids)`: Removes template(s).

---

## 4. Internationalization & UI Polish
- Translations in `en.json` and `es.json` for tab labels, template manager headers, empty states, and editor actions.
- Preserves local-first per-user data isolation under active Google OAuth session.
