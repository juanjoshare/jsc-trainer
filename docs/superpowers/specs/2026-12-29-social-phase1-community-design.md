# Design Spec: Social Phase 1 — Routine Community, Creator Profiles (`@handle`) & Shareable Achievement Cards

**Date:** 2026-12-29  
**Status:** Draft for user approval  
**Scope:** Phase 1 of JSCTrainer Social Roadmap (lays the profile/privacy foundation for Phase 2: Friends, Feed, Direct Routine Sharing & Weekly Leaderboards).

---

## 1. Goals & Non-Goals

### Goals
1. **Routine Community inside Library (`/library?tab=community`):** Authenticated users can publish their own routines to a public Community catalog, browse/search/filter by discipline (`all`, `fitness`, `music`, `focus`) and sort (`popular`, `recent`), toggle likes, preview, run immediately (`playback`), or clone into *My Routines* (incrementing clone counter).
2. **Creator Profiles with Editable `@handle` (`/profile` & `/profile/:handle`):** Every user gets an auto-suggested, unique editable `@handle` (`a-z0-9_`, 3–24 chars), avatar, optional bio (≤160 chars), and opt-in privacy controls (`publicStats: false`, `allowFriendRequests: true`, `showStatsToFriends: true` — private by default).
3. **Shareable Achievement Cards (PNG / Web Share API):** One-click **"Share Achievement"** button on both `Playback.jsx` and `Stopwatch.jsx` victory screens generating a crisp `1080×1350` PNG summary card on HTML Canvas (routine/activity name, real duration + overtime badge, streak, BPM/reps record, subtle JSCTrainer branding) with native `navigator.share` on mobile and instant PNG download on desktop.
4. **Zero Navigation Bloat & Ads Policy Compliance:** Keep top/bottom navigation at the existing 5 destinations; serve existing safe `AdBanner` on Library/Community while preserving strict zero-ads during active Playback, Stopwatch, and Editors.

### Non-Goals (Deferred to Phase 2)
- Friendships, friend requests, activity feed, kudos, direct friend-to-friend routine inbox, and weekly friend leaderboards.
- Comments/chat threads on community routines (keeps moderation minimal in Phase 1).

---

## 2. Backend Architecture (IIS C# — `App_Code/` & `api/`)

### 2.1 Storage Layout (`App_Data/v2/social/`)
A dedicated thread-safe store `client/public/App_Code/JscSocialStore.cs` using atomic file writes (matching `StructuredFileDataStore` conventions; `App_Data/` is never overwritten during IIS deploys):

1. **`App_Data/v2/social/profiles.json`** (map keyed by `userId`):
   ```json
   {
     "usr_abc123": {
       "userId": "usr_abc123",
       "handle": "juanjo_gtr",
       "displayName": "Juanjo",
       "pictureUrl": "https://...",
       "bio": "Guitarra y HIIT diario",
       "focusProfile": "music",
       "privacy": {
         "publicStats": false,
         "allowFriendRequests": true,
         "showStatsToFriends": true
       },
       "createdAt": "2026-12-29T15:30:00Z",
       "updatedAt": "2026-12-29T15:30:00Z"
     }
   }
   ```
   - **Handle rules:** Lowercase `^[a-z0-9_]{3,24}$`, case-insensitive uniqueness enforced under `GlobalLock`, reserved words blocked (`admin`, `support`, `jsctrainer`, `official`, `system`, `profile`, `me`).
   - **Auto-generation on first access:** Derived from `user.Name` (normalized ASCII slug) with numeric suffix fallback if taken.

2. **`App_Data/v2/social/community_routines.json`** (map keyed by `communityId`):
   ```json
   {
     "com_9f2a1b3c4d": {
       "id": "com_9f2a1b3c4d",
       "sourceRoutineId": "r_123",
       "authorUserId": "usr_abc123",
       "title": "Guitar Speed Ramp 20m",
       "description": "Chromatic + pentatonic with live metronome",
       "discipline": "music",
       "category": "music",
       "activity": "music",
       "difficulty": "intermediate",
       "tags": ["Guitar", "Metronome"],
       "toolsSummary": ["metronome", "tablature"],
       "durationSec": 1200,
       "intervalCount": 8,
       "sectionCount": 2,
       "snapshot": { "...sanitized routine JSON..." },
       "likesCount": 14,
       "clonesCount": 6,
       "likedBy": ["usr_xyz"],
       "reportedBy": [],
       "hidden": false,
       "createdAt": "2026-12-29T15:35:00Z",
       "updatedAt": "2026-12-29T15:35:00Z"
     }
   }
   ```
   - **Upsert per `(authorUserId, sourceRoutineId)`:** Re-publishing the same routine updates its existing community entry (preserving `likesCount` and `clonesCount`) instead of creating duplicates.
   - **Size & safety guards:** Max published snapshot payload `350 KB` (strips heavy inline images >100 KB or strips private routine schedule/favorite flags before publishing); max 50 published routines per user; auto-hides routine if `reportedBy.Count >= 3` unique reporters.

### 2.2 API Endpoint (`client/public/api/community.ashx`)
All endpoints use `JscRequestPipeline.BeginApiRequest(context, "community", 90)` and `JscRequestPipeline.RequireAuth(context, store, appDataDir)` (consistent with JSCTrainer's Google-authenticated wall):

| Method | Action / Query | Purpose | Response |
| :--- | :--- | :--- | :--- |
| `GET` | `?action=list&discipline=all&q=&sort=popular&limit=40` | List non-hidden community routines with live `authorHandle`, `authorName`, `authorPicture`, `likedByMe`, `isMine` | `{ success, routines: [...], total }` |
| `GET` | `?action=detail&id=<comId>` | Fetch full community routine record including `snapshot` (for Preview / Run / Clone) | `{ success, routine }` |
| `GET` | `?action=me` | Get (or auto-create) current user's social profile + list of their published `sourceRoutineId`s | `{ success, profile, publishedRoutineIds, publishedRoutines }` |
| `GET` | `?action=profile&handle=<handle>` | View creator profile (`handle`, `displayName`, `pictureUrl`, `bio`, `focusProfile`, published routines; optional `stats` ONLY if `privacy.publicStats === true` or viewing own profile) | `{ success, profile, routines, isMe }` |
| `POST` | `?action=profile` | Update own `handle`, `bio`, `focusProfile`, `privacy` | `{ success, profile }` |
| `POST` | `?action=publish` | Publish/update sanitized routine snapshot in Community | `{ success, routine }` |
| `POST` | `?action=unpublish` | Remove own routine from Community by `id` or `sourceRoutineId` | `{ success, removed: true }` |
| `POST` | `?action=like` | Toggle like for `id` (idempotent per user) | `{ success, liked, likesCount }` |
| `POST` | `?action=clone` | Increment `clonesCount` for `id` when cloned | `{ success, clonesCount }` |
| `POST` | `?action=report` | Record report from user for `id` (auto-hide at ≥3 unique reporters) | `{ success, reported: true }` |

---

## 3. Frontend Architecture

### 3.1 Pure Utilities (100% Unit-Tested)
1. **`client/src/utils/socialCommunity.js`**:
   - `validateSocialHandle(raw)` — enforces lowercase `^[a-z0-9_]{3,24}$` and reserved-word checks.
   - `sanitizeRoutineForCommunity(routine)` — strips `schedule`, `isFavorite`, `coverImage`, and inline interval `images` (keeps `tools`, `links`, `description`, `notes`, `completionMode`, `manualAdvance`, sections/intervals), computes `durationSec`, `intervalCount`, `sectionCount`, `discipline`, `toolsSummary`.
   - `filterAndSortCommunityRoutines(list, { discipline, query, sort })` — pure client-side filtering/sorting for instant UI feedback & offline cache.
   - `buildAchievementCardModel({ title, activity, durationSec, overtimeSec, streakDays, weekSessions, weekGoal, maxBpm, totalReps, isStopwatch, lang })` — builds deterministic display lines for the Canvas PNG card.
2. **`client/src/utils/achievementCardCanvas.js`**:
   - `renderAchievementCardBlob(model, { theme })` — draws a clean `1080×1350` dark-gradient card on `<canvas>` (respecting user theme accent, crisp typography, stats pills, JSCTrainer watermark) and resolves to a `Blob` (`image/png`).
   - `shareOrDownloadAchievementCard(model, options)` — uses `navigator.share({ files: [file], title, text })` when `navigator.canShare` supports PNG files (Android/iOS/modern mobile), with automatic `<a download>` fallback on desktop browsers.
3. **`client/src/services/socialApi.js`**:
   - Clean authenticated client wrapper calling `/api/community.ashx` with local cache fallback (`rt_social_profile_cache`), normalizing responses and handling offline errors gracefully.

### 3.2 UI Integration Points
1. **`client/src/pages/Library.jsx` (2 top tabs: `Official` | `Community`):**
   - URL synced via `?tab=community`.
   - Community tab renders discipline pills (`All`, `Fitness`, `Music`, `Focus`), search input, sort toggle (`Popular` | `Recent`), and community routine cards displaying:
     - Title, difficulty badge, description, tool badges (`🥁`, `🎸`, `🌬️`, `🔔`), duration & interval count.
     - Clickable author pill (`@handle` → navigates to `/profile/:handle`).
     - Interactive **❤️ Like** toggle button (`likesCount`), clone count (`📥 clonesCount`), **Start** (`/playback/com:<id>`), **Details** modal (with report button), and **Clone & Edit**.
   - **Playback support for community routines (`/playback/com:<id>`):** `api.js` `getRoutine('com:...')` fetches the community routine snapshot via `socialApi.getCommunityRoutineDetail(id)` so users can try any community routine in 1 click before cloning!
2. **`client/src/components/ShareRoutineModal.jsx` & `client/src/pages/ManageRoutines.jsx`:**
   - Adds a dedicated **"Publish to Community"** section inside `ShareRoutineModal` (showing live published status, discipline selector, **Publish / Update in Community** button, and **Unpublish** button if already published).
   - Also shows a subtle `🌐` badge on published routines in `ManageRoutines.jsx`.
3. **`client/src/pages/Profile.jsx` (`/profile` and `/profile/:handle`):**
   - Accessible from Account Menu (`App.jsx` → "My Profile & `@handle`") and by clicking any `@handle` in Community.
   - Own profile (`/profile`): edit `@handle` (with live validation), `bio`, `focusProfile`, and **Social Privacy toggles** (`Show my stats on public profile`, `Allow friend requests`, `Share stats with friends` — clearly labeling Phase 2 friend switches as ready). Lists user's published routines with quick Unpublish / Edit actions.
   - Creator profile (`/profile/:handle`): shows avatar, display name, `@handle`, bio, focus badge, optional public stats (only if creator opted in), and grid of their published routines.
4. **Achievement Card Button in `client/src/pages/Playback.jsx` & `client/src/pages/Stopwatch.jsx`:**
   - Adds **"📸 Share Achievement"** button on both Victory screens, invoking `shareOrDownloadAchievementCard(...)` with toast feedback.

---

## 4. Error Handling, Privacy & Security
- **Privacy by default:** Personal routines, schedules, notes, and tracking stats remain strictly private unless the user explicitly clicks *Publish to Community* (for a routine) or toggles *Public stats* in Profile.
- **No sensitive data leaked:** `profiles.json` never exposes `email` or `googleSub` in public responses.
- **Graceful offline behavior:** Community tab and Profile editor detect offline/network errors cleanly with a clear retry banner; Achievement PNG card generation works **100% offline**.
- **Moderation guardrail:** Authenticated-only publishing, 350 KB snapshot limit, max 50 published routines per user, and one-click *Report* with auto-hide at ≥3 unique reporters.

---

## 5. Verification & Testing Plan
- **Unit tests (`tests/frontend/socialCommunity.test.mjs`):**
  - Handle validation (valid/invalid chars, length, reserved words).
  - Routine sanitization (strips schedule/favorite/cover/images, preserves tools/sections/overtime/manual modes, computes accurate stats & discipline).
  - Community filtering & sorting (`popular`, `recent`, discipline, text query).
  - Achievement card model formatting (routine with BPM record + overtime vs stopwatch session).
- **Full regression suite:** `node --test tests/frontend/*.test.mjs` + `npm run build --prefix client`.
- **Production IIS verification:** Deploy `client/dist/` (including `api/community.ashx` and `App_Code/JscSocialStore.cs`) to `A:\WebApps\JSCTrainer` without touching `App_Data/` or `web.config`, smoke-test `http://192.168.0.177:8017/` (`HTTP 200`), `/api/community.ashx` compilation check (`HTTP 401` unauthenticated JSON = C# compiled cleanly with zero runtime errors!), and `sw.js` version check.
- **Android Capacitor sync:** `npx cap sync android` + commit, annotated tag, and push to `origin/main`.
