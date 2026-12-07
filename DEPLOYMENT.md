# Deployment Guide — JSCTrainer 2.0

## 1. Web / PWA Deployment (IIS + ASP.NET)

1. Configure `client/.env.production` with production Google Client ID, AdSense IDs, and `VITE_ADS_TEST_MODE=false`.
2. Build the client bundle:
   ```bash
   npm run build --prefix client
   ```
3. Review `client/dist/web.config`:
   - Set `<appSettings>` values (`GoogleClientId`, `AuthSessionSecret` >= 32 chars, `AllowedCorsOrigins`, `RequireHttps="true"` behind HTTPS).
   - Optionally configure `<connectionStrings><add name="JSCTrainerDb" ... /></connectionStrings>` and initialize your SQL Server database with `client/public/App_Data/schema.sql`.
4. Deploy `client/dist/` contents to your IIS site directory (e.g. `D:\WebApps\JSCTrainer\`), preserving any existing `App_Data/` directory so user data and legacy `App_Data/users/` files are retained for automatic non-destructive migration.
5. Verify IIS requirements:
   - ASP.NET 4.7.2+ Application Pool
   - IIS URL Rewrite Module installed
   - HTTPS certificate configured (required for PWA installation, Service Worker, Wake Lock, and production Google Sign-In).

## 2. Android Deployment (Capacitor + Google Play)

1. Update production AdMob App ID in `client/android/app/src/main/AndroidManifest.xml` (`com.google.android.gms.ads.APPLICATION_ID`) and production Banner/Interstitial IDs in `client/.env.production`.
2. Update `versionCode` and `versionName` in `client/android/app/build.gradle`.
3. Build web assets & sync Capacitor:
   ```bash
   npm run build --prefix client
   npx --prefix client cap sync android
   ```
4. Build signed release AAB/APK (using JDK 17 + Android SDK):
   ```bash
   cd client/android
   ./gradlew bundleRelease   # Play Store AAB
   ./gradlew assembleRelease # Signed APK
   ```
5. Complete Google Play Console Data Safety, Advertising ID, Privacy Policy URL (`/privacy`), and Account Deletion declarations matching [PRIVACY.md](PRIVACY.md).

