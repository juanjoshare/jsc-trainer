# Architecture — JSCTrainer 2.0

## High-Level Architecture

JSCTrainer follows a **local-first, shared-core client + authenticated ASP.NET API + Capacitor Android native shell** architecture:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    SHARED CLIENT (React 18 + Vite)                      │
│  - Domain & Calculations: routineCalculations.js, trackingStats.js      │
│  - Timer Engine: timerEngine.js, sounds.js, speechService.js            │
│  - Transfer & QR: routineTransfer.js, csvRoutineHelper.js, qrCodeSvg.js │
│  - Sync & Offline: api.js, syncManager.js, Service Worker (sw.js)       │
│  - Monetization & Consent: adsConfig.js, adsService.js, adsPolicy.js    │
└──────────────────┬──────────────────────────────────┬───────────────────┘
                   │ HTTPS + Bearer JWT               │ Capacitor Bridge
                   ▼                                  ▼
┌─────────────────────────────────────┐ ┌─────────────────────────────────┐
│   ASP.NET BACKEND (IIS / .NET 4.7.2)│ │   ANDROID NATIVE (Capacitor 8)  │
│   - App_Code/JscSecurity.cs         │ │   - WorkoutForegroundService    │
│   - App_Code/JscDataStore.cs        │ │   - WorkoutServicePlugin        │
│   - App_Code/JscSyncEngine.cs       │ │   - ReminderReceiver            │
│   - api/{auth,sync,data,share}.ashx │ │   - @capacitor-community/admob  │
└─────────────────────────────────────┘ └─────────────────────────────────┘
```

## Client Modules (`client/src/`)

- **Contexts**: `AuthContext.jsx` (server-verified Google login & session lifecycle) and `ConfigContext.jsx` (i18n, 5 themes, 8 default interval types, audio/training preferences).
- **Pages**:
  - `Home.jsx`: Action-first dashboard (primary start CTA, weekly summary, upcoming schedules, favorites, recent routines).
  - `CreateEditRoutine.jsx` / `CreateEditTemplate.jsx`: 3-level nested section builder with repetitions, rests, drag & drop (`@dnd-kit`), and CSV/JSON import/export.
  - `ManageRoutines.jsx`: Routine & template management, filters (`All`, `Favorites`, `Imported`), sharing, importing, and full backup.
  - `Library.jsx`: 12-category built-in routine catalog with clone & instant playback (`/playback/lib:<id>`).
  - `SharedRoutine.jsx`: Public `/shared/:code` & inline `/shared?d=...` viewer with duplicate-safe import.
  - `PlayToday.jsx`: Today / Weekly / Monthly schedule views.
  - `Playback.jsx`: Timestamp-based workout player with voice, multi-tone audio, lock controls, Wake Lock, MediaSession, and Android ForegroundService sync.
  - `Tracking.jsx`: Local-timezone streaks, weekly goals, monthly calendar, evolution charts, and detailed history.
  - `Config.jsx`: Language, theme, training/audio settings, activities, interval types, account insights, and account deletion.
  - `Help.jsx` & `Privacy.jsx`: Bilingual help guide and privacy policy.

## Backend Layer (`client/public/App_Code/` & `api/`)

- Written in **C# 5-compatible .NET Framework 4.7.2** so IIS compiles `App_Code/*.cs` and `api/*.ashx` natively without extra NuGet build steps.
- Storage abstraction `IDataStore` supports:
  - **`StructuredFileDataStore`** (default zero-config store in `App_Data/v2/` with atomic file locking and normalized relational projections).
  - **`SqlServerDataStore`** (activated automatically when `ConnectionStrings["JSCTrainerDb"]` is configured in `web.config`, targeting `App_Data/schema.sql`).
- `server/server.js` mirrors `/api/auth/*`, `/api/sync`, `/api/data`, and `/api/share` for local Node.js development.

