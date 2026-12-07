# Privacy & Data Handling — JSCTrainer 2.0

## Data Collected

1. **Account Identity (Google Sign-In)**: Google subject ID (`sub`), email address, display name, and profile picture URL. Used strictly to authenticate and isolate user accounts.
2. **User-Generated Training Data**: Routines, intervals, sections, templates, schedules, interval images (compressed locally), workout session logs, and application preferences.
3. **Consent & Privacy-Safe Product Analytics**: Aggregated event counts (e.g., workouts started/completed, completion rate, library usage) stored without routine names, private descriptions, or personal identifiers.

## Storage & Synchronization

- **Local**: Stored in browser/WebView `localStorage` namespaced by verified user ID (`rt_<userId>_*`) to support offline execution.
- **Server**: Synchronized over authenticated Bearer sessions to the ASP.NET backend (`App_Data/v2/users/<userId>/` or SQL Server `JSCTrainerDb`).

## Third-Party Services

- **Google Identity Services**: User authentication.
- **Google AdSense (Web) & Google AdMob + UMP (Android)**: Advertising and EEA consent management.

## User Rights & Controls

- **Export / Portability**: Users can export individual routines (JSON/CSV), all routines, section templates, session history (JSON/CSV), or a complete backup bundle at any time.
- **Consent Management**: Users can review or update their ad personalization consent from Settings or the `/privacy` page.
- **Account Deletion**: Users can permanently delete their account and all associated server and local data from **Settings → Account, Privacy & Insights → Delete Account** (requires explicit `DELETE` confirmation; invokes `DELETE /api/auth/account`).

