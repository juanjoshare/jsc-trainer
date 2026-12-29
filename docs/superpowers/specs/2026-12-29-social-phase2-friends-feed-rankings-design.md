# Design Spec: Social Phase 2 — Friends, Activity Feed + Kudos, Weekly Rankings, Direct Routine Sharing & Invitations

**Date:** 2026-12-29  
**Status:** Approved & Implementing  
**Builds on:** Social Phase 1 (`profiles.json`, `@handle`, `privacy` opt-in settings)

## 1. Architecture Overview
- **Storage (`App_Data/v2/social/`):**
  - `friendships.json` — friend requests & accepted relationships (`pending | accepted`, max 200 friends/user).
  - `direct_shares.json` — direct routine inbox between accepted friends (`unread | imported | dismissed`, sanitized snapshot ≤350 KB).
  - `kudos.json` — idempotent `🔥` kudos reactions keyed by `<ownerUserId>:<sessionId>`.
- **Backend Endpoint (`client/public/api/friends.ashx` + `App_Code/JscSocialFriendsStore.cs`):**
  - Authenticated via `JscRequestPipeline.RequireAuth`.
  - Computes Activity Feed (last 14 days, up to 40 items), Weekly Leaderboards (Monday–today: minutes, sessions, streak), and Friend Profile Stats/Achievements dynamically from each user's synced `sessions` collection, strictly honoring `privacy.showStatsToFriends`.
  - Supports invitations via `@handle` search, personal invite URL (`/profile/<handle>?invite=1`), WhatsApp share link, and Email invite (auto-matches existing JSCTrainer accounts by email to send an instant friend request, or opens a pre-filled `mailto:` invitation for new users).
- **Frontend Hub (`/social` — `Social.jsx`):**
  - 4 tabs (`?tab=feed|rankings|friends|inbox`) keeping top/bottom nav clean at 5 items, surfaced via Home CTA + Account Menu with live unread/pending badge.
  - Direct playback of received routines via `/playback/dm:<shareId>` and 1-click import to *My Routines*.
  - Enriched `Profile.jsx` showing contextual friendship button, unlocked achievement badges, stats, and recent sessions for accepted friends (when opted in).
  - Safe `AdBanner` on `/social` (strict zero-ads preserved on active Playback, Stopwatch, and Editors).
