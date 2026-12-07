using System;
using System.Collections.Generic;

namespace JSCTrainer.Backend
{
    public class UserRecord
    {
        public string Id { get; set; }
        public string GoogleSub { get; set; }
        public string Email { get; set; }
        public string Name { get; set; }
        public string PictureUrl { get; set; }
        public string LegacyUserKey { get; set; }
        public int TokenVersion { get; set; }
        public bool MigratedLegacy { get; set; }
        public string CreatedAt { get; set; }
        public string UpdatedAt { get; set; }
        public string LastLoginAt { get; set; }

        public Dictionary<string, object> ToPublicDict()
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["id"] = Id;
            d["sub"] = GoogleSub;
            d["email"] = Email;
            d["name"] = Name;
            d["picture"] = PictureUrl;
            d["migratedLegacy"] = MigratedLegacy;
            d["createdAt"] = CreatedAt;
            d["lastLoginAt"] = LastLoginAt;
            return d;
        }
    }

    public class VerifiedGoogleUser
    {
        public string Sub { get; set; }
        public string Email { get; set; }
        public bool EmailVerified { get; set; }
        public string Name { get; set; }
        public string Picture { get; set; }
    }

    public class AuthenticatedSession
    {
        public UserRecord User { get; set; }
        public string Jti { get; set; }
        public long ExpiresAtUnix { get; set; }
    }

    public class SyncConflict
    {
        public string EntityType { get; set; }
        public string Id { get; set; }
        public string Resolution { get; set; }
        public int ServerVersion { get; set; }
        public string ServerUpdatedAt { get; set; }

        public Dictionary<string, object> ToDict()
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["entityType"] = EntityType;
            d["id"] = Id;
            d["resolution"] = Resolution;
            d["serverVersion"] = ServerVersion;
            d["serverUpdatedAt"] = ServerUpdatedAt;
            return d;
        }
    }

    public class SyncPayload
    {
        public List<Dictionary<string, object>> Routines { get; set; }
        public List<Dictionary<string, object>> SectionTemplates { get; set; }
        public List<Dictionary<string, object>> Sessions { get; set; }
        public Dictionary<string, object> Config { get; set; }
        public List<SyncConflict> Conflicts { get; set; }
        public string ServerTime { get; set; }
        public int MigratedCount { get; set; }

        public SyncPayload()
        {
            Routines = new List<Dictionary<string, object>>();
            SectionTemplates = new List<Dictionary<string, object>>();
            Sessions = new List<Dictionary<string, object>>();
            Config = new Dictionary<string, object>();
            Conflicts = new List<SyncConflict>();
        }

        public Dictionary<string, object> ToDict()
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["serverTime"] = ServerTime;
            d["routines"] = Routines;
            d["sectionTemplates"] = SectionTemplates;
            d["sessions"] = Sessions;
            d["config"] = Config;
            List<Dictionary<string, object>> conflictList = new List<Dictionary<string, object>>();
            for (int i = 0; i < Conflicts.Count; i++)
            {
                conflictList.Add(Conflicts[i].ToDict());
            }
            d["conflicts"] = conflictList;
            d["migratedCount"] = MigratedCount;
            return d;
        }
    }
}

