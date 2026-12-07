# Linked Section Templates Design

**Date:** 2026-12-07  
**Feature:** Live two-way link between Section Templates and Routine Sections with explicit confirmation & permanent unlink.

---

## 1. Overview

When a section is inserted into a routine from a Section Template, it retains a reference (`sourceTemplateId`, `sourceTemplateVersion`) to that template alongside its local snapshot (`name`, `description`, `repetitions`, `restBetweenRepsSec`, `restAfterSectionSec`, `items`). This preserves 100% offline execution, export portability, and 3-level nesting support while enabling controlled propagation and explicit unlinking.

## 2. Data Model

- **Section node (`itemType === 'section'`)**:
  - `sourceTemplateId?: string | null`
  - `sourceTemplateVersion?: number | null`
- Preserved in `normalizeItems` (`routineCalculations.js`) and `normalizeTreeItems` (`api.js`).
- Propagating a template updates only matching linked section trees inside routines (`name`, `description`, `repetitions`, `restBetweenRepsSec`, `restAfterSectionSec`, `items` with fresh internal item IDs), leaving routine-level metadata (`name`, `description`, `schedule`, `isFavorite`, `difficulty`, `tags`, unrelated sections/intervals) untouched.

## 3. User Flows & Confirmations

1. **Insert Template (`CreateEditRoutine.jsx`)**:
   - Inserting a template creates a section with `sourceTemplateId = template.id` and `sourceTemplateVersion = template.version || 1`.
2. **Edit Template (`CreateEditTemplate.jsx`)**:
   - On Save, `findRoutinesUsingTemplate(templateId)` finds all active routines containing linked sections.
   - If affected routines > 0, a confirmation modal lists the affected routine names and requires confirmation before saving and propagating changes to all linked routines.
3. **Edit Routine (`CreateEditRoutine.jsx` & `SectionItemEditor.jsx`)**:
   - Linked sections display a `🔗 Linked` badge + template name and an optional quick **🔓 Unlink** button (with confirmation modal).
   - Linked sections are freely editable inline.
   - On Save, each linked section is compared against its source template (`areSectionStructuresEqual`).
   - For each modified linked section, a confirmation modal offers:
     - **Update Template & Propagate**: updates the source template and propagates to all other linked routines (showing count & names of affected routines), then saves the current routine.
     - **Unlink Permanently & Save Routine Only**: strips `sourceTemplateId` / `sourceTemplateVersion` from that section in the current routine only, keeping the template and other routines untouched.
     - **Cancel**: returns to editor without saving.
   - Deleting a linked section inside a routine removes it from that routine only without affecting the template.
4. **Delete Template (`ManageRoutines.jsx`, `SectionTemplatePickerModal.jsx`, `Config.jsx`)**:
   - Before deleting template(s), checks linked routine count.
   - Confirmation modal warns how many routines are linked; on confirm, deletes the template(s) and automatically unlinks matching sections in affected routines while preserving all intervals.

## 4. Testing

- Unit tests in `tests/frontend/templateLinking.test.mjs` verify:
  - Structural equality detection (`areSectionStructuresEqual`) ignoring local IDs
  - Recursive nested template propagation without clobbering unrelated sections/metadata
  - Permanent section unlinking by section ID
  - Bulk unlinking on template deletion preserving all intervals
