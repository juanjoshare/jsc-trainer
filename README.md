# JSCTrainer 2.0

**JSCTrainer** is a specialized interval-training routine builder, timer, library, and progress tracker available as a **Web / PWA** application and **Android** app (Capacitor), backed by **ASP.NET** (`.ashx` + `App_Code` on IIS) with a local **Node.js** reference server.

---

## Key Capabilities

- **Advanced Routine Builder**: 3-level nested sections, block repetitions (`1–99×`), automatic rest between rounds and after blocks, 8 configurable interval types with icons/colors/sounds, coaching notes, repetition targets, up to 5 compressed images per interval, and categorized section templates.
- **High-Precision Workout Player**: Timestamp-based timer (`Date.now()` reconciliation), configurable prep countdown & pre-change alerts, spoken announcements (EN/ES), Web Audio tones, touch lock, Wake Lock, MediaSession lock-screen controls, partial session saving, and native Android `ForegroundService` support.
- **Routine Library & Sharing**: 12 curated categories, clone & customize, share via link, scannable offline QR SVG, or versioned JSON/CSV with duplicate-safe import and full backup.
- **Tracking, Calendar & Schedules**: Local-timezone streaks, weekly goals, monthly activity calendar, weekly/monthly evolution charts, and multi-day scheduling with timezone & reminder support.
- **Security & Sync**: Server-side Google ID Token cryptographic verification (RS256/JWKS), HMAC-SHA256 signed session tokens, strict per-user isolation, offline-first sync with conflict resolution, and non-destructive legacy migration.
- **Monetization & Compliance**: Environment-configured Google AdSense (Web) and Google AdMob (Android), Google-certified CMP consent hooks (UMP / TCF), strict zero-ads policy during workouts, privacy policy, account deletion, and consent-safe product analytics.

---

## Prerequisites

- **Node.js** `v18+` (verified on `v25.8.2`) and **npm**
- **Production Backend**: Windows IIS with ASP.NET `.NET Framework 4.7.2+` and URL Rewrite Module (optional SQL Server / LocalDB via `schema.sql`)
- **Android Build**: JDK 17 + Android SDK (configured in `.github/workflows/android-build.yml`)
- **Local C# Backend Tests (macOS/Linux)**: Mono (`mcs` / `mono`)

---

## Installation & Running Locally

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment
Copy `client/.env.example` to `client/.env.local` and adjust values as needed:
```bash
cp client/.env.example client/.env.local
```

### 3. Run Development Mode
- **Against local Node dev server (`http://localhost:3001`)**:
  ```bash
  VITE_API_TARGET=http://localhost:3001 npm run dev
  ```
- **Against IIS backend (`http://192.168.0.177:8017` default)**:
  ```bash
  npm run dev --prefix client
  ```

### 4. Build Production Web / PWA Bundle
```bash
npm run build --prefix client
```
Output is generated in `client/dist/` (including `api/*.ashx`, `App_Code/*.cs`, `App_Data/schema.sql`, `web.config`, `manifest.webmanifest`, `sw.js`, and `offline.html`).

### 5. Sync Android Capacitor Project
```bash
npx --prefix client cap sync android
```

---

## Documentation Index

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture & platform layers
- [DATA_MODEL.md](DATA_MODEL.md) — Relational schema & JSON sync entities
- [SECURITY.md](SECURITY.md) — Authentication, authorization, and threat mitigations
- [MONETIZATION.md](MONETIZATION.md) — AdSense, AdMob, and European CMP configuration
- [PRIVACY.md](PRIVACY.md) — Data handling, retention, and user rights
- [TESTING.md](TESTING.md) — Automated test suites and verification results
- [DEPLOYMENT.md](DEPLOYMENT.md) — IIS Web/PWA and Google Play Android deployment
- [CHANGELOG.md](CHANGELOG.md) — Version history

