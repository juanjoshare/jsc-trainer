# Monetization & Consent Guide — JSCTrainer 2.0

## Business Model

- JSCTrainer 2.0 is **100% free** for core workout creation, execution, library, and tracking features.
- Monetization uses **Google AdSense (Web)** and **Google AdMob (Android)**. Subscriptions, IAP, and rewarded ads are disabled in this version.

## Environment Configuration

Configure all ad identifiers via environment variables (see [client/.env.example](client/.env.example)):

- **Web (AdSense)**:
  - `VITE_ADSENSE_PUBLISHER_ID` (`ca-pub-...`)
  - `VITE_ADSENSE_SLOT_DASHBOARD`, `VITE_ADSENSE_SLOT_LIBRARY`, `VITE_ADSENSE_SLOT_HISTORY`, `VITE_ADSENSE_SLOT_INFO`
  - `VITE_CMP_SCRIPT_URL`: URL of your Google-certified TCF v2.2 CMP (e.g., Google Funding Choices).
- **Android (AdMob)**:
  - `VITE_ADMOB_APP_ID`: Also set `com.google.android.gms.ads.APPLICATION_ID` in `client/android/app/src/main/AndroidManifest.xml` before Play Store release (currently set to Google's official test App ID).
  - `VITE_ADMOB_BANNER_ID`, `VITE_ADMOB_INTERSTITIAL_ID`.
- **Test vs Production Switch**:
  - `VITE_ADS_TEST_MODE=true` uses Google's official test AdMob IDs and renders safe test placeholders on web.
  - Set `VITE_ADS_TEST_MODE=false` ONLY in production builds once real IDs and CMP configuration are verified.

## Ad Placement & Frequency Rules

- **Allowed**: Dashboard (`/`), Library (`/library`), History (`/tracking`), Info pages (`/help`, `/privacy`).
- **Strictly Forbidden**: Workout Execution (`/playback/*`), Routine/Template Editors (`/create`, `/edit/*`, `/templates/*`), and near pause/stop controls.
- **Interstitials (Android)**: Triggered **only** at natural post-workout navigation transitions (`maybeShowPostWorkoutInterstitial`), rate-limited by `minSessionsBetweenInterstitials` (default `2`) and `interstitialCooldownMs` (default `300000` ms / 5 min). Never shown before accessing features or during active workouts.

## European Consent (EEA / GDPR)

- **Android**: `adsService.syncAndroidUmpConsent()` uses Google UMP via `@capacitor-community/admob` (`requestConsentInfo` / `showConsentForm` / `showPrivacyOptionsForm`).
- **Web**: `adsService.initWebCmpHook()` integrates with `window.__tcfapi` (TCF v2.2) and sets `window.adsbygoogle.requestNonPersonalizedAds = 1` whenever explicit consent for personalized ads has not been granted.
- **Health Data Policy**: No sensitive health data, Health Connect data, or private routine names/descriptions are ever passed to ad SDKs.

