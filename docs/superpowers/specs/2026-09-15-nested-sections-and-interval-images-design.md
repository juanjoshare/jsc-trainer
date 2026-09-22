# 3-Level Nested Routine Sections & Interval Media (Images) Design Spec

## 1. Overview
This specification unites two major enhancements for **Routine Trainer**:
1. **3-Level Nested Sections & Hierarchical Templates**: Structuring routines with up to 3 levels of nested sections (Routine ➔ L1 Section ➔ L2 Sub-section ➔ L3 Sub-section ➔ Intervals), real-time recursive duration calculation, and hierarchical section template saving/insertion with depth validation.
2. **Interval Images (Subida de Imágenes a Intervalos)**: Supporting up to 5 images per interval, compressed client-side to strictly under 1 MB each, displayed during workout execution in an interactive grid with a full-size lightbox preview, and preserved in export/import (JSON and CSV).

---

## 2. Architecture & Data Model

### 2.1. Unified Recursive Schema

```typescript
type IntervalImage = {
  id: string;
  dataUrl: string; // Base64 data URL (WebP/JPEG compressed < 1 MB)
  name?: string;
  sizeBytes?: number;
};

type IntervalItem = {
  id: string;
  itemType: 'interval';
  duration: number; // positive integer
  unit: 'seconds' | 'minutes';
  type: string; // e.g. "work", "rest", "warmup", "cooldown"
  description: string;
  images?: IntervalImage[]; // Max 5 images per interval
};

type SectionItem = {
  id: string;
  itemType: 'section';
  name: string;
  description?: string;
  items: Array<IntervalItem | SectionItem>; // Recursive items array (up to depth 3)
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

---

## 3. Client-Side Image Compression & Processing

### 3.1. Compression Pipeline (`imageCompressor.js`)
- **Max File Size Constraint**: $\le 1\text{ MB}$ ($1,048,576$ bytes).
- **Processing Logic**:
  1. Load image via `FileReader` and `Image` / `createImageBitmap`.
  2. Scale maximum dimensions (e.g. max width/height 1600px, maintaining aspect ratio).
  3. Render to an offscreen `<canvas>`.
  4. Export to `image/webp` (or `image/jpeg` fallback) starting at quality $0.85$.
  5. If the resulting Base64 string / blob exceeds 1 MB, step down quality ($0.75$, $0.65$, $0.50$) and/or downscale until the size is strictly $< 1\text{ MB}$.
  6. Return `{ id: uuid(), dataUrl, name, sizeBytes }`.
- **Max Limit**: Exactly 5 images per interval. The UI blocks adding more than 5 and alerts the user.

---

## 4. 3-Level Nested Sections Rules & Calculations

### 4.1. Depth Rules & Gating
- **Root (Depth 0)**: Routine root. Contains standalone intervals and Level 1 Sections.
- **Level 1 Section (Depth 1)**: Contains intervals and Level 2 Sub-sections.
- **Level 2 Sub-section (Depth 2)**: Contains intervals and Level 3 Sub-sections.
- **Level 3 Sub-section (Depth 3)**: Leaf section container. Contains **only intervals**. The "+ Add Sub-section" button is disabled/hidden.

### 4.2. Mathematical Calculations & Stats (`routineCalculations.js`)
- `calculateSectionDuration(section)`: Recursively traverses `section.items`, summing interval durations and calling `calculateSectionDuration` for nested sections.
- `calculateRoutineDuration(routineOrItems)`: Recursively sums all intervals across all depths.
- `getRoutineStats(routineOrItems)`: Traverses all levels to return `{ totalSeconds, formattedDuration, sectionCount, intervalCount }`.
- `calculateSubtreeDepth(sectionOrItems)`: Determines the maximum nested section depth in any tree or subtree.
- `flattenRoutineItems(routineOrItems)`: Flattens the hierarchy into an execution queue for `Playback.jsx`, preserving:
  - `images: IntervalImage[]`
  - `sectionBreadcrumbs: [{ id, name, depth }]`
  - `sectionBreadcrumbText: "L1 > L2 > L3"`
  - `sectionName`, `sectionIntervalIndex`, `sectionIntervalTotal`, `sectionDurationSec`.

---

## 5. UI / UX Design

### 5.1. Interval Editor Modal with Image Uploader (`IntervalFormModal.jsx`)
- **Upload Zone**: Drag-and-drop or file input supporting `.jpg, .jpeg, .png, .webp, .gif`.
- **Image Thumbnail Strip**:
  - Displays thumbnail previews of currently attached images ($0$ to $5$).
  - Shows compression badge (e.g., `340 KB`).
  - Delete button (`🗑`) on hover/touch.
  - Image count badge: `X / 5 images`.
  - Disabled upload button when $5$ images are reached.

### 5.2. Routine Builder & Recursive Section Editor (`CreateEditRoutine.jsx` & `SectionItemEditor.jsx`)
- Distinct visual badges and colors for each level:
  - **Level 1**: Accent border (`--primary`), badge `L1 · Section`.
  - **Level 2**: Indentation (`16px`), violet border (`#a855f7`), badge `L2 · Sub-section`.
  - **Level 3**: Deeper indentation (`32px`), cyan border (`#06b6d4`), badge `L3 · Sub-section`.
- Interval cards display a small thumbnail / camera icon badge if images are attached (e.g., `📷 3`).
- Reordering and path-based updates at any depth level.

### 5.3. Hierarchical Section Templates (`SaveSectionTemplateModal.jsx` & `SectionTemplatePickerModal.jsx`)
- Save any section at any depth along with its subtree and all interval images.
- Insert template into any level with depth validation: blocks insertion if `targetDepth + templateDepth > 3`.

### 5.4. Playback Screen with Interactive Image Grid & Lightbox (`Playback.jsx`)
- **Top Section Banner**: Multi-level breadcrumbs (`📁 Warmup ❯ 📁 HIIT Circuit ❯ 📁 Tabata Sprint`).
- **Image Gallery Grid**:
  - If 1 image: Displayed as a large hero image card.
  - If 2 to 5 images: Displayed in a responsive 2-column or 3-column thumbnail grid with smooth hover zoom.
- **Lightbox Modal**:
  - Clicking any image opens a full-screen enlarged modal view with high-res display and a close button.
  - The workout timer and audio cues continue running uninterrupted in the background while the lightbox is open.

### 5.5. Import & Export (JSON and CSV)
- **JSON**: Fully preserves the recursive `items` tree with `images: [...]`.
- **CSV Export / Import**:
  - Exports routine structure into CSV with columns: `RoutineName, Description, Activity, SectionL1, SectionL2, SectionL3, IntervalType, DurationSec, Unit, Description, ImagesCount, ImageUrlsOrData`.
  - Imports both JSON and CSV files seamlessly.

---

## 6. Verification & Production Deployment

1. **Unit & Logic Testing**:
   - Image compressor unit tests (compression under 1 MB, aspect ratio preservation, invalid file handling).
   - 3-level duration and flattening tests.
2. **Interactive UI Testing**:
   - Upload 1, 3, and 5 images into intervals; verify compression under 1 MB and deletion.
   - Build 3-level nested routine and save/insert templates at L1 and L2.
   - Run workout playback; verify image grid, click to open full-size Lightbox, and close Lightbox without timer disruption.
3. **Build & Production Deployment**:
   - `npm run build && npx cap sync` in `client/`.
   - Copy `dist/*` to `/Volumes/192.168.0.177/WebApps/JSCTrainer/`.
   - Verify on `http://192.168.0.177:8017`.
