-- ============================================================================
-- JSCTrainer 2.0 - Relational Data Model Schema (SQL Server / T-SQL)
-- Covers all core entities, keys, relationships, indexes, and constraints.
-- ============================================================================

CREATE TABLE Users (
    Id              NVARCHAR(64)  NOT NULL PRIMARY KEY,
    GoogleSub       NVARCHAR(128) NOT NULL UNIQUE,
    Email           NVARCHAR(256) NOT NULL,
    Name            NVARCHAR(150) NOT NULL,
    PictureUrl      NVARCHAR(512) NULL,
    LegacyUserKey   NVARCHAR(256) NULL,
    TokenVersion    INT           NOT NULL DEFAULT 1,
    MigratedLegacy  BIT           NOT NULL DEFAULT 0,
    CreatedAt       DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt       DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    LastLoginAt     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_Users_Email ON Users(Email);

CREATE TABLE Activities (
    Id          NVARCHAR(64)  NOT NULL PRIMARY KEY,
    UserId      NVARCHAR(64)  NOT NULL REFERENCES Users(Id) ON DELETE CASCADE,
    Slug        NVARCHAR(100) NOT NULL,
    Name        NVARCHAR(100) NOT NULL,
    Icon        NVARCHAR(32)  NULL,
    SortOrder   INT           NOT NULL DEFAULT 0,
    UpdatedAt   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_Activities_User_Slug UNIQUE (UserId, Slug)
);
CREATE INDEX IX_Activities_User ON Activities(UserId);

CREATE TABLE IntervalTypes (
    Id              NVARCHAR(64)  NOT NULL PRIMARY KEY,
    UserId          NVARCHAR(64)  NOT NULL REFERENCES Users(Id) ON DELETE CASCADE,
    ValueKey        NVARCHAR(64)  NOT NULL,
    Label           NVARCHAR(80)  NOT NULL,
    Color           NVARCHAR(16)  NOT NULL,
    Icon            NVARCHAR(32)  NULL,
    Description     NVARCHAR(250) NULL,
    SoundKey        NVARCHAR(64)  NULL,
    VisualBehavior  NVARCHAR(32)  NOT NULL DEFAULT 'standard',
    IsDefault       BIT           NOT NULL DEFAULT 0,
    SortOrder       INT           NOT NULL DEFAULT 0,
    UpdatedAt       DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_IntervalTypes_User_Value UNIQUE (UserId, ValueKey)
);
CREATE INDEX IX_IntervalTypes_User ON IntervalTypes(UserId);

CREATE TABLE Routines (
    Id                   NVARCHAR(64)  NOT NULL PRIMARY KEY,
    UserId               NVARCHAR(64)  NOT NULL REFERENCES Users(Id) ON DELETE CASCADE,
    Name                 NVARCHAR(120) NOT NULL,
    Description          NVARCHAR(500) NULL,
    ActivityId           NVARCHAR(100) NULL,
    Difficulty           NVARCHAR(32)  NOT NULL DEFAULT 'intermediate',
    TagsJson             NVARCHAR(MAX) NULL,
    CoverImage           NVARCHAR(MAX) NULL,
    IsFavorite           BIT           NOT NULL DEFAULT 0,
    Visibility           NVARCHAR(24)  NOT NULL DEFAULT 'private',
    EstimatedDurationSec INT           NOT NULL DEFAULT 0,
    IntervalCount        INT           NOT NULL DEFAULT 0,
    SectionCount         INT           NOT NULL DEFAULT 0,
    Version              INT           NOT NULL DEFAULT 1,
    CreatedAt            DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt            DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    DeletedAt            DATETIME2     NULL,
    CONSTRAINT CK_Routines_Visibility CHECK (Visibility IN ('private', 'shared')),
    CONSTRAINT CK_Routines_Difficulty CHECK (Difficulty IN ('beginner', 'intermediate', 'advanced'))
);
CREATE INDEX IX_Routines_User_Updated ON Routines(UserId, UpdatedAt DESC);

CREATE TABLE Sections (
    Id                  NVARCHAR(64)  NOT NULL PRIMARY KEY,
    RoutineId           NVARCHAR(64)  NOT NULL REFERENCES Routines(Id) ON DELETE CASCADE,
    UserId              NVARCHAR(64)  NOT NULL REFERENCES Users(Id),
    ParentSectionId     NVARCHAR(64)  NULL REFERENCES Sections(Id),
    SortOrder           INT           NOT NULL DEFAULT 0,
    Name                NVARCHAR(120) NOT NULL,
    Description         NVARCHAR(500) NULL,
    Repetitions         INT           NOT NULL DEFAULT 1,
    RestBetweenRepsSec  INT           NOT NULL DEFAULT 0,
    RestAfterSectionSec INT           NOT NULL DEFAULT 0,
    UpdatedAt           DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_Sections_Reps CHECK (Repetitions >= 1),
    CONSTRAINT CK_Sections_Rests CHECK (RestBetweenRepsSec >= 0 AND RestAfterSectionSec >= 0)
);
CREATE INDEX IX_Sections_Routine ON Sections(RoutineId, SortOrder);

CREATE TABLE RoutineItems (
    Id              NVARCHAR(64)  NOT NULL PRIMARY KEY,
    RoutineId       NVARCHAR(64)  NOT NULL REFERENCES Routines(Id) ON DELETE CASCADE,
    UserId          NVARCHAR(64)  NOT NULL REFERENCES Users(Id),
    ParentSectionId NVARCHAR(64)  NULL REFERENCES Sections(Id),
    SortOrder       INT           NOT NULL DEFAULT 0,
    ItemType        NVARCHAR(24)  NOT NULL DEFAULT 'interval',
    Duration        INT           NOT NULL DEFAULT 30,
    Unit            NVARCHAR(16)  NOT NULL DEFAULT 'seconds',
    IntervalType    NVARCHAR(64)  NOT NULL DEFAULT 'work',
    CustomColor     NVARCHAR(16)  NULL,
    Description     NVARCHAR(500) NULL,
    Notes           NVARCHAR(500) NULL,
    SoundKey        NVARCHAR(64)  NULL,
    CountdownSec    INT           NOT NULL DEFAULT 0,
    RepeatTarget    INT           NULL,
    ImagesJson      NVARCHAR(MAX) NULL,
    UpdatedAt       DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_RoutineItems_Duration CHECK (Duration >= 1),
    CONSTRAINT CK_RoutineItems_Unit CHECK (Unit IN ('seconds', 'minutes'))
);
CREATE INDEX IX_RoutineItems_Routine ON RoutineItems(RoutineId, SortOrder);

CREATE TABLE SectionTemplates (
    Id          NVARCHAR(64)  NOT NULL PRIMARY KEY,
    UserId      NVARCHAR(64)  NOT NULL REFERENCES Users(Id) ON DELETE CASCADE,
    Name        NVARCHAR(120) NOT NULL,
    Description NVARCHAR(500) NULL,
    Category    NVARCHAR(64)  NOT NULL DEFAULT 'general',
    ItemsJson   NVARCHAR(MAX) NOT NULL,
    Version     INT           NOT NULL DEFAULT 1,
    CreatedAt   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    DeletedAt   DATETIME2     NULL
);
CREATE INDEX IX_SectionTemplates_User ON SectionTemplates(UserId, UpdatedAt DESC);

CREATE TABLE Schedules (
    Id                    NVARCHAR(64)  NOT NULL PRIMARY KEY,
    UserId                NVARCHAR(64)  NOT NULL REFERENCES Users(Id) ON DELETE CASCADE,
    RoutineId             NVARCHAR(64)  NOT NULL REFERENCES Routines(Id) ON DELETE CASCADE,
    DaysOfWeekJson        NVARCHAR(128) NOT NULL,
    TimeOfDay             NVARCHAR(8)   NULL,
    StartDate             NVARCHAR(16)  NULL,
    EndDate               NVARCHAR(16)  NULL,
    Timezone              NVARCHAR(64)  NULL,
    ReminderEnabled       BIT           NOT NULL DEFAULT 0,
    ReminderMinutesBefore INT           NOT NULL DEFAULT 15,
    IsActive              BIT           NOT NULL DEFAULT 1,
    UpdatedAt             DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_Schedules_User ON Schedules(UserId, RoutineId);

CREATE TABLE Favorites (
    Id        NVARCHAR(64) NOT NULL PRIMARY KEY,
    UserId    NVARCHAR(64) NOT NULL REFERENCES Users(Id) ON DELETE CASCADE,
    RoutineId NVARCHAR(64) NOT NULL REFERENCES Routines(Id) ON DELETE CASCADE,
    CreatedAt DATETIME2    NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_Favorites_User_Routine UNIQUE (UserId, RoutineId)
);

CREATE TABLE SharedRoutines (
    Id           NVARCHAR(64)  NOT NULL PRIMARY KEY,
    ShareCode    NVARCHAR(32)  NOT NULL UNIQUE,
    OwnerUserId  NVARCHAR(64)  NOT NULL REFERENCES Users(Id) ON DELETE CASCADE,
    RoutineId    NVARCHAR(64)  NOT NULL,
    SnapshotJson NVARCHAR(MAX) NOT NULL,
    IsPublic     BIT           NOT NULL DEFAULT 1,
    AccessCount  INT           NOT NULL DEFAULT 0,
    CreatedAt    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    ExpiresAt    DATETIME2     NULL
);
CREATE INDEX IX_SharedRoutines_Owner ON SharedRoutines(OwnerUserId);

CREATE TABLE Sessions (
    Id                 NVARCHAR(64)  NOT NULL PRIMARY KEY,
    UserId             NVARCHAR(64)  NOT NULL REFERENCES Users(Id) ON DELETE CASCADE,
    RoutineId          NVARCHAR(64)  NULL,
    RoutineName        NVARCHAR(120) NOT NULL,
    Activity           NVARCHAR(100) NULL,
    StartedAt          DATETIME2     NULL,
    CompletedAt        DATETIME2     NOT NULL,
    ActualDurationSec  INT           NOT NULL DEFAULT 0,
    PlannedDurationSec INT           NOT NULL DEFAULT 0,
    CompletedIntervals INT           NOT NULL DEFAULT 0,
    SkippedIntervals   INT           NOT NULL DEFAULT 0,
    CompletedBlocks    INT           NOT NULL DEFAULT 0,
    Status             NVARCHAR(24)  NOT NULL DEFAULT 'completed',
    Notes              NVARCHAR(1000) NULL,
    Version            INT           NOT NULL DEFAULT 1,
    UpdatedAt          DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    DeletedAt          DATETIME2     NULL,
    CONSTRAINT CK_Sessions_Status CHECK (Status IN ('completed', 'partial'))
);
CREATE INDEX IX_Sessions_User_Completed ON Sessions(UserId, CompletedAt DESC);

CREATE TABLE UserSettings (
    UserId               NVARCHAR(64)  NOT NULL PRIMARY KEY REFERENCES Users(Id) ON DELETE CASCADE,
    Language             NVARCHAR(8)   NOT NULL DEFAULT 'en',
    Theme                NVARCHAR(32)  NOT NULL DEFAULT 'obsidian',
    TimerSize            NVARCHAR(16)  NOT NULL DEFAULT 'large',
    CountdownSec         INT           NOT NULL DEFAULT 3,
    SoundEnabled         BIT           NOT NULL DEFAULT 1,
    VoiceEnabled         BIT           NOT NULL DEFAULT 0,
    SoundVolume          FLOAT         NOT NULL DEFAULT 0.8,
    VoiceVolume          FLOAT         NOT NULL DEFAULT 0.9,
    VibrationEnabled     BIT           NOT NULL DEFAULT 1,
    PreChangeWarningSec  INT           NOT NULL DEFAULT 3,
    PrepTimeSec          INT           NOT NULL DEFAULT 5,
    KeepAwake            BIT           NOT NULL DEFAULT 1,
    ConfirmOnFinish      BIT           NOT NULL DEFAULT 1,
    WeeklySessionGoal    INT           NOT NULL DEFAULT 3,
    WeeklyMinutesGoal    INT           NOT NULL DEFAULT 90,
    TrainingDaysGoalJson NVARCHAR(128) NULL,
    AdConsentStatus      NVARCHAR(32)  NOT NULL DEFAULT 'unknown',
    UpdatedAt            DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE RevokedTokens (
    Jti       NVARCHAR(64) NOT NULL PRIMARY KEY,
    UserId    NVARCHAR(64) NOT NULL,
    ExpiresAt DATETIME2    NOT NULL,
    RevokedAt DATETIME2    NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_RevokedTokens_Exp ON RevokedTokens(ExpiresAt);

