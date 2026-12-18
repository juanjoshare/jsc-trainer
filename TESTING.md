# Testing & Verification Report — JSCTrainer 2.0

## Executed Automated Suites

### 1. ASP.NET Backend Security & Persistence (`tests/backend/SecurityAndPersistenceTests.cs`)
- **Runner**: Mono C# Compiler (`mcs`) + `mono`
- **Result**: **36 passed, 0 failed**
- **Verified Cases**:
  - Google ID Token RS256 cryptographic signature validation (valid token, tampered signature, wrong audience, wrong issuer, expired token).
  - Session JWT issuance, verification, expiration rejection, invalid signature rejection, token revocation on logout, and user isolation.
  - Cross-user `?user=` parameter tampering detection and shared-routine ownership checks.
  - Non-destructive legacy JSON migration from `App_Data/users/<legacyKey>/` to `App_Data/v2/`.
  - Sync merge conflict resolution (`server_kept` on stale client writes).
  - Sliding-window rate limiter (`429`) and malformed/path-traversal input rejection.
  - `JscEmbedInspector` SSRF validation (`localhost`, `127.0.0.1`, `169.254.169.254`, `192.168.x.x`, non-`http(s)`) and header inspection (`X-Frame-Options`, `CSP frame-ancestors`, HTTP `403`).

### 2. ASP.NET `.ashx` Handler Integration (`tests/backend/AshxHandlerIntegrationTests.cs`)
- **Runner**: Mono `mcs` + `mono` (`SimpleWorkerRequest` invoking `AuthHandler`, `SyncHandler`, `DataHandler`, `ShareHandler`)
- **Result**: **13 passed, 0 failed**
- **Verified Cases**:
  - Unauthenticated `GET data.ashx` & `GET sync.ashx` → `401 Unauthorized`
  - Tampered Bearer token → `401 Unauthorized`
  - Malformed JSON on `auth.ashx?action=google` → `400 Bad Request`
  - Cross-user `?user=<other>` → `403 Forbidden`
  - Authenticated write isolation between Alice and Bob via `sync.ashx`
  - Token revocation on `logout` → `401` on subsequent requests
  - Account deletion via `DELETE auth.ashx?action=account` → `200` and token invalidated (`401`)
  - `ShareHandler` `action=checkEmbed` blocks loopback SSRF and `javascript:` schemes (`400`)

### 3. Frontend Domain, Timer, Sync, Library, Tracking & Ads (`tests/frontend/*.test.mjs`)
- **Runner**: `node --test tests/frontend/*.test.mjs` (Node `v25.8.2`)
- **Result**: **38 passed, 0 failed**
- **Covered Files**:
  - `adsAndAnalytics.test.mjs`: route ad exclusion (`/playback/*`, `/create`, `/edit/*`), test-mode defaults, rewarded disabled, EEA non-personalized fallback, interstitial cooldown & workout lock, PII stripping in `analyticsService.js`.
  - `intervalMedia.test.mjs`: `http(s)` URL sanitization, embed conversion (YouTube/Vimeo/Dailymotion/MP4/webpage), `openMode` (`embedded` vs `popup`) normalization/template diffing/CSV roundtrip, embeddability cache/preflight detector/routine prefetching, safe floating popup fallback, attachment preview classification & UTF-8 text decode, `autoOpen` resolution, and linked-template structural equality/propagation.
  - `intervalTools.test.mjs`: optional `tools[]` normalization & bounds clamping across `metronome`, `periodic_cue`, `tempo_pacer`, `breathing_pacer`, `reaction_cue`, and `rep_counter`, `flattenRoutineItems` + CSV roundtrip preservation, multi-phase calculations, periodic split/midpoint cue detection, randomized reaction cues, and `templateLinking.js` structural diff/propagation/unlink behavior.
  - `libraryAndTransfer.test.mjs`: all 12 categories in `routineLibrary.js`, v1/v2 import validation, duplicate name resolution, sessions CSV export, offline QR SVG generation.
  - `routineCalculations.test.mjs`: HIIT multi-round duration calculation, section repetitions & auto-rest flattening, 3-level nesting validation, CSV roundtrip.
  - `syncManager.test.mjs`: legacy key normalization, merge conflict detection, tombstone filtering, sync status store.
  - `templateLinking.test.mjs`: structural diffing ignoring UUIDs, template-to-routine propagation across nested sections, selective permanent unlinking (`unlinkSectionAtPath`), batch template deletion unlinking (`unlinkTemplateIdInTree`), `normalizeItems` preservation of `sourceTemplateId` and `sourceTemplateVersion`.
  - `timerEngine.test.mjs`: prep countdown, pause/resume without drift, multi-interval catch-up across lag/background sleep, restart/skip/previous interval controls.
  - `trackingStats.test.mjs`: local-timezone streak calculation (`currentStreak`, `bestStreak`), weekly/monthly evolution aggregation, calendar cells, schedule active/date-range checks.

### 4. Production Build & Capacitor Sync
- `npm run build --prefix client`: **Passed** (`vite v5.4.21`, 129 modules).
- `npx cap sync android`: **Passed** (synced web bundle and plugins into `client/android/`).

## Pending Environment-Specific Verification
- **Android Gradle APK/AAB Compilation (`./gradlew assembleDebug` / `bundleRelease`)**: Not executed locally because no JDK runtime is installed on this macOS host (`Unable to locate a Java Runtime`); automated Android compilation is configured in [.github/workflows/android-build.yml](.github/workflows/android-build.yml) (Temurin JDK 17) or can be run locally once JDK 17 is installed.
- **Live IIS + SQL Server End-to-End**: Verified C# handlers via Mono `SimpleWorkerRequest`; live IIS (`192.168.0.177:8017`) deployment and optional SQL Server (`schema.sql`) connection should be smoke-tested in the target Windows IIS environment.
- **Google Play / AdSense Production Verification**: Requires substituting real AdSense/AdMob IDs and certified CMP script URL in production `.env` and testing on a physical Android device before release.

