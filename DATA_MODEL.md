# Data Model — JSCTrainer 2.0

The relational schema is defined in [client/public/App_Data/schema.sql](client/public/App_Data/schema.sql) and mirrored in `StructuredFileDataStore` (`client/public/App_Code/JscDataStore.cs`).

## Core Entities

1. **Users**: `Id` (derived SHA-256 of Google `sub`), `GoogleSub` (unique), `Email`, `Name`, `PictureUrl`, `LegacyUserKey`, `TokenVersion`, `MigratedLegacy`, `CreatedAt`, `UpdatedAt`, `LastLoginAt`.
2. **Routines**: `Id`, `UserId` (FK → Users), `Name`, `Description`, `ActivityId`, `Difficulty` (`beginner` | `intermediate` | `advanced`), `TagsJson`, `CoverImage`, `IsFavorite`, `Visibility` (`private` | `shared`), `EstimatedDurationSec`, `IntervalCount`, `SectionCount`, `Version`, `CreatedAt`, `UpdatedAt`, `DeletedAt`.
3. **Sections**: `Id`, `RoutineId` (FK → Routines), `UserId`, `ParentSectionId` (self-FK for up to 3 levels), `SortOrder`, `Name`, `Description`, `Repetitions` (`>= 1`), `RestBetweenRepsSec` (`>= 0`), `RestAfterSectionSec` (`>= 0`), `UpdatedAt`.
4. **RoutineItems**: `Id`, `RoutineId` (FK → Routines), `UserId`, `ParentSectionId` (FK → Sections), `SortOrder`, `ItemType`, `Duration` (`>= 1`), `Unit` (`seconds` | `minutes`), `IntervalType`, `CustomColor`, `Description`, `Notes`, `SoundKey`, `CountdownSec`, `RepeatTarget`, `ImagesJson`, `UpdatedAt`.
5. **SectionTemplates**: `Id`, `UserId`, `Name`, `Description`, `Category`, `ItemsJson`, `Version`, `CreatedAt`, `UpdatedAt`, `DeletedAt`.
6. **IntervalTypes**: `Id`, `UserId`, `ValueKey`, `Label`, `Color`, `Icon`, `Description`, `SoundKey`, `VisualBehavior`, `IsDefault`, `SortOrder`, `UpdatedAt`.
7. **Activities**: `Id`, `UserId`, `Slug`, `Name`, `Icon`, `SortOrder`, `UpdatedAt`.
8. **Sessions**: `Id`, `UserId`, `RoutineId`, `RoutineName`, `Activity`, `StartedAt`, `CompletedAt`, `ActualDurationSec`, `PlannedDurationSec`, `CompletedIntervals`, `SkippedIntervals`, `CompletedBlocks`, `Status` (`completed` | `partial`), `Notes`, `Version`, `UpdatedAt`, `DeletedAt`.
9. **Schedules**: `Id`, `UserId`, `RoutineId`, `DaysOfWeekJson`, `TimeOfDay`, `StartDate`, `EndDate`, `Timezone`, `ReminderEnabled`, `ReminderMinutesBefore`, `IsActive`, `UpdatedAt`.
10. **Favorites**: `Id`, `UserId`, `RoutineId`, `CreatedAt` (unique `(UserId, RoutineId)`).
11. **SharedRoutines**: `Id`, `ShareCode` (unique), `OwnerUserId`, `RoutineId`, `SnapshotJson`, `IsPublic`, `AccessCount`, `CreatedAt`, `ExpiresAt`.
12. **UserSettings**: `UserId` (PK/FK), `Language`, `Theme`, `TimerSize`, `CountdownSec`, `SoundEnabled`, `VoiceEnabled`, `SoundVolume`, `VoiceVolume`, `VibrationEnabled`, `PreChangeWarningSec`, `PrepTimeSec`, `KeepAwake`, `ConfirmOnFinish`, `WeeklySessionGoal`, `WeeklyMinutesGoal`, `TrainingDaysGoalJson`, `AdConsentStatus`, `UpdatedAt`.
13. **RevokedTokens**: `Jti` (PK), `UserId`, `ExpiresAt`, `RevokedAt`.

## Sync & Versioning

- Every mutable entity carries `id`, `version`, `updatedAt` (ISO-8601 UTC), and optional `deletedAt` tombstone.
- `JscSyncEngine` merges client and server records by `id`: higher `version` (or newer `updatedAt` at equal version) wins; stale client writes do not overwrite newer server state and return `conflicts[]`.
- Legacy `v1` files in `App_Data/users/<legacyKey>/*.json` and `localStorage` keys `rt_<legacyKey>_*` are migrated non-destructively on first `v2` sign-in.

