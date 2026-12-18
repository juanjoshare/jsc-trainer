# Changelog — JSCTrainer

## [2.0.0] — 2026-12-07

### Security & Backend (Phase 1)
- Replaced trust-the-client `?user=` authentication with cryptographic RS256 Google ID Token verification against Google JWKS in ASP.NET (`App_Code/JscSecurity.cs`) and mirrored in `server/server.js`.
- Added HMAC-SHA256 signed session tokens, token revocation (`logout`), account deletion (`DELETE /api/auth/account`), sliding-window rate limiting, payload size caps, CORS allowlist, and strict `403` cross-user isolation.
- Added `IDataStore` with `StructuredFileDataStore`, `SqlServerDataStore` (`schema.sql` 12-table model), `JscSyncEngine` conflict resolution, offline sync queue, and non-destructive v1 → v2 data migration.

### Advanced Routine Builder (Phase 2)
- Added 8 configurable default interval types with icons, descriptions, visual behaviors, and selectable Web Audio transition sounds.
- Added section `repetitions`, `restBetweenRepsSec`, and `restAfterSectionSec` with recursive duration calculation, unrolling in `flattenRoutineItems`, and nested section drag-and-drop.
- Added routine difficulty, tags, favorite toggle, visibility, cover image, timestamps, interval custom color/notes/sound/countdown/rep target, and template categories.
- Added **Linked Section Templates** (`sourceTemplateId` / `sourceTemplateVersion`): linked blocks inserted from templates track their origin template, confirm propagation across all linked routines when editing the template, offer explicit confirmation on routine save to either update & propagate the template or permanently unlink the block, support confirmed manual unlinking (`🔓`), and warn before auto-unlinking when deleting linked templates.
- Added optional per-interval **Tools** (`tools[]`) supporting **Metronome** (`bpm`, `beatsPerBar`, `sound`, `accentFirst`, `volume`), **Periodic Cues** (`intervalSec`, 50% midpoint announcements), **Tempo Pacer** & **Guided Breathing** (4-phase cycles with voice/tone & animated breath circle), **Reaction Cues** (randomized min/max delay & commands), and **Rep/Round Counter** (live +/- controls saved to session notes), all pre-configurable across intervals/templates and wired into linked-template diff/propagation/unlink.
- Added per-interval **Links, Embedded Videos & Attached Files** (`links[]` + `attachments[]`) with embedded in-app viewer frame ([EmbeddedMediaModal.jsx](client/src/components/EmbeddedMediaModal.jsx)) supporting YouTube/Vimeo/web embeds, PDF/text/audio/video/image attachments, configurable per-link **open mode** (`embedded` frame vs reusable `popup` floating window), automatic frame-restriction detection (SSRF-safe backend `checkEmbed` probe in [JscEmbedInspector.cs](client/public/App_Code/JscEmbedInspector.cs)/[server.js](server/server.js), cached preflighting, CSP `securitypolicyviolation` + `iframe` error listeners) with automatic switch/fallback to floating window, live timer awareness pill, clickable resource chips across editors and playback, and configurable **auto-open when interval starts** (`autoOpen`).

### Precision Workout Engine (Phase 3)
- Rewrote workout timer in `timerEngine.js` using wall-clock timestamp reconciliation (`Date.now()`), surviving main-thread lag and background suspension without drift.
- Added prep countdown, pre-change warnings, prev/restart/skip controls, touch lock, mute/volume, bilingual Web Speech announcements, Wake Lock, MediaSession lock-screen controls, partial session saving, and post-workout notes.

### Library & Sharing (Phase 4)
- Added 12-category original routine library (`Library.jsx`) with instant execution and clone-to-edit.
- Added link sharing (`/api/share` + offline fallback), pure-JS scannable QR SVG generation, duplicate-safe JSON/CSV import preview, and full backup export.

### Tracking, Calendar & Schedules (Phase 5)
- Fixed local-timezone streak calculation (`trackingStats.js`), added best streak, weekly goals, interactive monthly calendar, weekly/monthly evolution charts, and detailed history export.
- Enhanced `ScheduleSection` and `PlayToday` with active toggle, timezone, reminders, and weekly/monthly schedule views.

### PWA & Android (Phase 6)
- Added action-first Dashboard (`Home.jsx`), mobile bottom navigation, PWA `manifest.webmanifest`, Service Worker (`sw.js`), offline fallback (`offline.html`), and install/update prompts.
- Implemented native Android `WorkoutForegroundService`, `WorkoutServicePlugin`, and `ReminderReceiver` for locked-screen training and local reminders.

### Monetization, Privacy & QA (Phases 7–8)
- Added centralized `adsConfig.js`, `adsService.js`, `adsPolicy.js`, `AdBanner.jsx`, Google UMP / TCF consent hooks, `Privacy.jsx`, and consent-safe `analyticsService.js`.
- Strictly prohibited ads during workouts and editor flows.
- Added automated C# backend security/ASHX integration tests, frontend unit test suite, and complete project documentation.

