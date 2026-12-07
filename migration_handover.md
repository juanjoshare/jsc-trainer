# Session Migration & Handover: Routine Trainer

**System Instruction for Antigravity AI**: 
You are resuming a high-priority front-end refactor of the "Routine Trainer" (WorkForge OS) application. Read this entire document before taking any action or making any assumptions about the project state.

---

## 🎯 Project Overview & Architecture
**Routine Trainer** is a comprehensive, **local-first** workout timer and tracking application. It allows users to create custom routines, configure personalized intervals, and track their statistics entirely on their device.

**Key Architectural Decision (Hybrid Client-Server Sync):**
The application contains core business logic within the client, but now synchronizes data to a backend server (`/api/data` ASP.NET ASHX handler) to ensure cross-device consistency. It uses a dual-sync strategy: attempting to read/write to the server first, falling back to `localStorage` caching for performance and offline capabilities.

- **Frontend Core**: React 18, Vite, Vanilla CSS.
- **State & Data Management**: Built-in React Context API (`ConfigContext.jsx`) and a local data management layer (`client/src/api.js`) utilizing `localStorage` to persist data on the device.
- **Mobile Strategy**: The repository contains dual configurations (Capacitor in `client` and a bare Expo project in `mobile`). Both should adhere to the local-first architecture.
- **Internationalization (i18n)**: Structured JSON files in `client/src/i18n/` (`en.json`, `es.json`) using a custom `t()` function.

*(Note: The actual production backend uses ASP.NET `ASHX` handlers located in `client/public/api/`. The `server/` directory containing a Node.js Express API exists as a development reference).*

---

## 🖥️ OS-Specific Notes (Windows 10 / macOS)
- **Shell**: The project supports standard CMD, PowerShell, or Git Bash on Windows, and zsh on macOS.
- **Paths**: Ensure Node.js is added to System PATH.
- **Node Version**: Recommended v18+ for compatibility with current dependencies.

---

## 📡 Deployment & SMB Storage Paths
When deploying static builds (`npm run build`), copy the contents of `client/dist/` to the target IIS web server path based on the OS where Antigravity is running:

- **Running on macOS / Darwin (Current)**:
  - **SMB Mounted Volume**: `/Volumes/192.168.0.177/WebApps/JSCTrainer/`
  - **Command**: `cp -R "client/dist/"* "/Volumes/192.168.0.177/WebApps/JSCTrainer/"`
  - **Target IIS Machine Directory**: `D:\WebApps\JSCTrainer\`
  - **IIS Production URL**: `http://192.168.0.177:8017` (Port 8017, URL Rewrite enabled)

- **Running on Windows (Future)**:
  - **Local / Network Path**: `D:\WebApps\JSCTrainer\` or `\\192.168.0.177\WebApps\JSCTrainer\`
  - **Command**: `xcopy /s /e /y client\dist\* D:\WebApps\JSCTrainer\`

---

## 🔐 Authentication & Security

### Google OAuth 2.0 / Google Identity Services (GIS)
The app uses **real** Google Identity Services for authentication. There are **no mock or fake logins** of any kind.

- **SDK**: `https://accounts.google.com/gsi/client` is loaded dynamically at runtime.
- **Google OAuth Client ID**: `503799406164-qadm00fj25hsb4f6lci9hfm5v0dfoiap.apps.googleusercontent.com`
  - Hardcoded as default in `client/src/contexts/AuthContext.jsx`.
  - Can be overridden via `VITE_GOOGLE_CLIENT_ID` env variable or `rt_google_client_id` in `localStorage`.
- **Authorized JavaScript Origins** configured in Google Cloud Console:
  - `http://localhost:5173` (local dev)
  - `http://192.168.0.177:8017` (IIS production)

### Strict Application Guard
- If the user is **not** authenticated: The application renders **only** `<LoginPage />`. No navigation bar, no routes, no content is accessible.
- If the user **is** authenticated: Full app renders with the user's Google avatar, name, and a **Logout** button in the navbar.

### Session Persistence
- After signing in with Google, the user profile is saved to `localStorage` under the key `rt_auth_user`.
- The session **persists automatically** across page reloads and browser restarts.
- Session is only destroyed when the user explicitly clicks **Logout**, which calls `google.accounts.id.disableAutoSelect()` and clears `rt_auth_user`.

### Per-User Data Isolation & Sync
- Data is strictly isolated by the Google account ID (`sub`).
- **Server Sync**: Data is persisted to the server using the `/api/data` endpoint, separated by the user ID.
- **Local Cache**: LocalStorage keys are namespaced by the user ID (`rt_${googleSub}_routines`, etc.) as a fallback and cache.
- This guarantees 100% data separation and cross-device sync for the same user.

---

## 🟢 Current Progress (Feature Status)
All the following features have been implemented, built, and deployed to IIS:

1. **Config Page UX**: Standardized layout using `.page-container` and `.card` system.
2. **Custom Color Dropdown**: A premium, visual-only color picker that shows 16 curated colors in a 4x4 grid.
3. **Data Protection**: Technical IDs (internal values) for activities and interval types are auto-generated and hidden from the user UI.
4. **Default Initialization**: Logic in `Config.jsx` that detects empty configurations and populates 4 default types: **Work (Trabajo)**, **Rest (Descanso)**, **Warmup (Calentamiento)**, and **Cooldown (Enfriamiento)**.
5. **Internationalization**: Full translation coverage for all configuration labels and default values in `en.json` and `es.json`.
6. **Help Center Page**: Comprehensive, fully internationalized Help & User Guide page (`client/src/pages/Help.jsx`) with search, step-by-step guides, and tips.
7. **App-Wide Theme System**: 5 visual themes (**Obsidian Dark**, **Cyber Neon**, **Emerald Forest**, **Sunset Glow**, **Clean Light**) managed via `data-theme` CSS custom properties, with live preview and automatic persistence per user.
8. **Strict Real Google Auth Guard & Per-User Data Isolation**: Full-screen Google Sign-In portal (`LoginPage.jsx`) using real GIS SDK, JWT decoding, persistent sessions, per-user `localStorage` namespacing, and explicit Logout with `disableAutoSelect()`. All pages and resources are 100% blocked without authentication. See **Authentication & Security** section above for full details.
9. **Cross-Device Sync**: Added ASP.NET ASHX handler for saving and retrieving routines and templates per user, ensuring data updated on one device is reflected on another.
10. **Sticky Floating Headers/Bars**: Enhanced UX for routine and template editors by making save/action bars sticky.

---

## 🛠️ Key Files to Watch

| File | Purpose |
|---|---|
| `client/src/api.js` | Core business logic and data persistence layer. Handles dual-sync (Server `fetchServerData`/`saveServerData` + `localStorage` cache). |
| `client/src/contexts/AuthContext.jsx` | Google Identity Services auth state, JWT decoding, session persistence, logout. Contains the hardcoded Google Client ID. |
| `client/src/components/LoginPage.jsx` | Full-screen Google Sign-In Portal. Shows GCP setup instructions and Google button. |
| `client/src/App.jsx` | Root component. Contains the strict `if (!user) return <LoginPage />` auth guard. |
| `client/src/pages/Config.jsx` | Primary UI for theme, language, activities, and interval type configuration. |
| `client/src/pages/Help.jsx` | Help Center & User Guide page. Keep updated when features change. |
| `client/src/pages/Tracking.jsx` | Stats calculations, session grouping, and streaks. |
| `client/src/contexts/ConfigContext.jsx` | Global state: theme, language, activities, interval types. |
| `client/src/i18n/en.json` & `es.json` | Localization maps for English and Spanish. |
| `client/public/web.config` | IIS URL Rewrite rules for SPA routing and API endpoint mapping (`/api/data`). |
| `client/public/api/data.ashx` | ASP.NET Backend Handler for data synchronization and persistence. |

---

## 📋 Outstanding Tasks / Known Gaps
1. **Google OAuth Consent Screen**: The Google Cloud project may need the OAuth consent screen configured and published (external users approved) if other users besides the owner want to log in.
2. **HTTPS for IIS**: Google Identity Services works on HTTP for `localhost` but production deployments are recommended to use HTTPS. If moving to a public domain, add HTTPS and update Authorized Origins in GCP.
3. **Visual Polish**: Verify the "Remove" (X) icons match the specific shape and height of the color picker blocks in `Config.jsx`.
4. **Integration Audit**: Verify that the object-based `intervalTypes` are correctly rendered in the `Create/Edit Routine` and `Playback` pages.

---

## 🚀 How to Start a New Session
1. Run `npm install` and `npm run dev` in the `client/` directory.
2. Open `http://localhost:5173` — the Google Sign-In portal should appear immediately.
3. Sign in with your Google account.
4. To deploy after making changes: `npm run build` in `client/`, then copy `dist/*` to the SMB path (see Deployment section).

**Goal**: Maintain the hybrid-sync, Google-authenticated, multi-user isolated paradigm while continuing to build premium UI/UX features and ensuring robust cross-device data consistency.
