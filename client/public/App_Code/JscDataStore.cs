using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.IO;
using System.Text;

namespace JSCTrainer.Backend
{
    public interface IDataStore
    {
        UserRecord UpsertGoogleUser(VerifiedGoogleUser googleUser);
        UserRecord GetUserById(string userId);
        void IncrementTokenVersion(string userId);
        void RevokeToken(string jti, string userId, long expiresAtUnix);
        bool IsTokenRevoked(string jti);
        void DeleteUserAccount(string userId);

        object GetCollection(string userId, string type);
        void SaveCollection(string userId, string type, object data);
        int MigrateLegacyFilesForUser(UserRecord user);

        Dictionary<string, object> GetPublicSharedRoutine(string shareCode);
        void SaveSharedRoutine(string userId, Dictionary<string, object> shareRecord);
        bool DeleteSharedRoutine(string userId, string shareCode);
    }

    public static class DataStoreFactory
    {
        public static IDataStore Create(string appDataDir)
        {
            string connStr = JscConfig.GetSqlConnectionString();
            if (!string.IsNullOrWhiteSpace(connStr))
            {
                return new SqlServerDataStore(connStr, appDataDir);
            }
            return new StructuredFileDataStore(appDataDir);
        }
    }

    public class StructuredFileDataStore : IDataStore
    {
        private readonly string _appDataDir;
        private readonly string _v2Dir;
        private readonly string _usersDir;
        private readonly string _indexFile;
        private readonly string _revokedFile;
        private readonly string _sharedFile;
        private static readonly object GlobalLock = new object();
        private static readonly Dictionary<string, object> UserLocks = new Dictionary<string, object>();

        public StructuredFileDataStore(string appDataDir)
        {
            _appDataDir = appDataDir;
            _v2Dir = Path.Combine(appDataDir, "v2");
            _usersDir = Path.Combine(_v2Dir, "users");
            _indexFile = Path.Combine(_v2Dir, "users_index.json");
            _revokedFile = Path.Combine(_v2Dir, "revoked_tokens.json");
            _sharedFile = Path.Combine(_v2Dir, "shared_routines.json");
            EnsureDirectories();
        }

        private void EnsureDirectories()
        {
            if (!Directory.Exists(_appDataDir)) Directory.CreateDirectory(_appDataDir);
            if (!Directory.Exists(_v2Dir)) Directory.CreateDirectory(_v2Dir);
            if (!Directory.Exists(_usersDir)) Directory.CreateDirectory(_usersDir);
        }

        private object GetUserLock(string userId)
        {
            lock (GlobalLock)
            {
                object lk;
                if (!UserLocks.TryGetValue(userId, out lk))
                {
                    lk = new object();
                    UserLocks[userId] = lk;
                }
                return lk;
            }
        }

        private string GetUserDir(string userId)
        {
            string safeId = JscSecurity.SanitizeLegacyKey(userId);
            string dir = Path.Combine(_usersDir, safeId);
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        private static void WriteAtomic(string filePath, string content)
        {
            string dir = Path.GetDirectoryName(filePath);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
            {
                Directory.CreateDirectory(dir);
            }
            string tmp = filePath + "." + Guid.NewGuid().ToString("N") + ".tmp";
            File.WriteAllText(tmp, content, Encoding.UTF8);
            if (File.Exists(filePath))
            {
                File.Delete(filePath);
            }
            File.Move(tmp, filePath);
        }

        public UserRecord UpsertGoogleUser(VerifiedGoogleUser googleUser)
        {
            string userId = JscSecurity.DeriveUserIdFromGoogleSub(googleUser.Sub);
            string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            string legacyKey = !string.IsNullOrEmpty(googleUser.Email)
                ? JscSecurity.SanitizeLegacyKey(googleUser.Email)
                : JscSecurity.SanitizeLegacyKey(googleUser.Sub);

            lock (GetUserLock(userId))
            {
                string userFile = Path.Combine(GetUserDir(userId), "user.json");
                UserRecord record = null;
                if (File.Exists(userFile))
                {
                    try
                    {
                        Dictionary<string, object> raw = JscJson.DeserializeObject(File.ReadAllText(userFile, Encoding.UTF8));
                        record = UserFromDict(raw);
                    }
                    catch
                    {
                        record = null;
                    }
                }

                if (record == null)
                {
                    record = new UserRecord();
                    record.Id = userId;
                    record.GoogleSub = googleUser.Sub;
                    record.TokenVersion = 1;
                    record.MigratedLegacy = false;
                    record.CreatedAt = nowIso;
                }

                record.Email = googleUser.Email ?? record.Email ?? "";
                record.Name = googleUser.Name ?? record.Name ?? "Athlete";
                record.PictureUrl = googleUser.Picture ?? record.PictureUrl ?? "";
                record.LegacyUserKey = legacyKey;
                record.UpdatedAt = nowIso;
                record.LastLoginAt = nowIso;

                SaveUserRecordInternal(record);
                UpdateUserIndex(googleUser.Sub, userId);
                return record;
            }
        }

        public UserRecord GetUserById(string userId)
        {
            if (string.IsNullOrWhiteSpace(userId)) return null;
            lock (GetUserLock(userId))
            {
                string userFile = Path.Combine(GetUserDir(userId), "user.json");
                if (!File.Exists(userFile)) return null;
                try
                {
                    Dictionary<string, object> raw = JscJson.DeserializeObject(File.ReadAllText(userFile, Encoding.UTF8));
                    return UserFromDict(raw);
                }
                catch
                {
                    return null;
                }
            }
        }

        public void IncrementTokenVersion(string userId)
        {
            lock (GetUserLock(userId))
            {
                UserRecord user = GetUserById(userId);
                if (user == null) return;
                user.TokenVersion = user.TokenVersion + 1;
                user.UpdatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                SaveUserRecordInternal(user);
            }
        }

        public void RevokeToken(string jti, string userId, long expiresAtUnix)
        {
            if (string.IsNullOrWhiteSpace(jti)) return;
            lock (GlobalLock)
            {
                Dictionary<string, object> map = LoadRevokedMap();
                long nowUnix = JscSecurity.GetUnixTimeSeconds();
                List<string> expiredKeys = new List<string>();
                foreach (KeyValuePair<string, object> kv in map)
                {
                    long expVal;
                    if (long.TryParse(Convert.ToString(kv.Value), out expVal) && expVal < nowUnix)
                    {
                        expiredKeys.Add(kv.Key);
                    }
                }
                for (int i = 0; i < expiredKeys.Count; i++)
                {
                    map.Remove(expiredKeys[i]);
                }
                map[jti] = expiresAtUnix;
                WriteAtomic(_revokedFile, JscJson.Serialize(map));
            }
        }

        public bool IsTokenRevoked(string jti)
        {
            if (string.IsNullOrWhiteSpace(jti)) return true;
            lock (GlobalLock)
            {
                Dictionary<string, object> map = LoadRevokedMap();
                return map.ContainsKey(jti);
            }
        }

        public void DeleteUserAccount(string userId)
        {
            lock (GetUserLock(userId))
            {
                UserRecord user = GetUserById(userId);
                string safeId = JscSecurity.SanitizeLegacyKey(userId);
                string dir = Path.Combine(_usersDir, safeId);
                if (Directory.Exists(dir))
                {
                    Directory.Delete(dir, true);
                }

                if (user != null)
                {
                    lock (GlobalLock)
                    {
                        Dictionary<string, object> idx = LoadUserIndex();
                        if (idx.ContainsKey(user.GoogleSub))
                        {
                            idx.Remove(user.GoogleSub);
                            WriteAtomic(_indexFile, JscJson.Serialize(idx));
                        }

                        Dictionary<string, object> shared = LoadSharedMap();
                        List<string> ownedCodes = new List<string>();
                        foreach (KeyValuePair<string, object> kv in shared)
                        {
                            Dictionary<string, object> item = kv.Value as Dictionary<string, object>;
                            if (item != null && string.Equals(JscJson.GetString(item, "ownerUserId"), userId, StringComparison.Ordinal))
                            {
                                ownedCodes.Add(kv.Key);
                            }
                        }
                        for (int i = 0; i < ownedCodes.Count; i++)
                        {
                            shared.Remove(ownedCodes[i]);
                        }
                        WriteAtomic(_sharedFile, JscJson.Serialize(shared));
                    }
                }
            }
        }

        public object GetCollection(string userId, string type)
        {
            string safeType = ValidateCollectionType(type);
            lock (GetUserLock(userId))
            {
                string filePath = Path.Combine(GetUserDir(userId), safeType + ".json");
                if (!File.Exists(filePath)) return null;
                string content = File.ReadAllText(filePath, Encoding.UTF8);
                if (string.IsNullOrWhiteSpace(content)) return null;
                return JscJson.DeserializeAny(content);
            }
        }

        public void SaveCollection(string userId, string type, object data)
        {
            string safeType = ValidateCollectionType(type);
            lock (GetUserLock(userId))
            {
                string userDir = GetUserDir(userId);
                string filePath = Path.Combine(userDir, safeType + ".json");
                WriteAtomic(filePath, JscJson.Serialize(data));

                // Maintain normalized relational projections alongside primary collection
                if (safeType == "routines")
                {
                    ProjectRoutinesTables(userDir, userId, data);
                }
                else if (safeType == "config")
                {
                    ProjectConfigTables(userDir, userId, data);
                }
            }
        }

        public int MigrateLegacyFilesForUser(UserRecord user)
        {
            if (user == null || user.MigratedLegacy) return 0;

            lock (GetUserLock(user.Id))
            {
                UserRecord fresh = GetUserById(user.Id) ?? user;
                if (fresh.MigratedLegacy) return 0;

                string legacyRoot = Path.Combine(_appDataDir, "users");
                List<string> candidateDirs = new List<string>();
                if (!string.IsNullOrEmpty(fresh.LegacyUserKey))
                {
                    candidateDirs.Add(Path.Combine(legacyRoot, fresh.LegacyUserKey));
                }
                string subKey = JscSecurity.SanitizeLegacyKey(fresh.GoogleSub);
                if (!string.IsNullOrEmpty(subKey) && subKey != fresh.LegacyUserKey)
                {
                    candidateDirs.Add(Path.Combine(legacyRoot, subKey));
                }

                int migratedCollections = 0;
                string[] types = new[] { "routines", "section_templates", "sessions", "config" };

                for (int d = 0; d < candidateDirs.Count; d++)
                {
                    string legacyDir = candidateDirs[d];
                    if (!Directory.Exists(legacyDir)) continue;

                    for (int t = 0; t < types.Length; t++)
                    {
                        string typeName = types[t];
                        string legacyFile = Path.Combine(legacyDir, typeName + ".json");
                        if (!File.Exists(legacyFile)) continue;

                        object existingV2 = GetCollection(fresh.Id, typeName);
                        if (existingV2 != null) continue;

                        try
                        {
                            string rawJson = File.ReadAllText(legacyFile, Encoding.UTF8);
                            if (string.IsNullOrWhiteSpace(rawJson) || rawJson.Trim() == "null") continue;
                            object parsed = JscJson.DeserializeAny(rawJson);
                            if (parsed != null)
                            {
                                object normalized = NormalizeLegacyCollection(typeName, parsed);
                                SaveCollection(fresh.Id, typeName, normalized);
                                migratedCollections++;
                            }
                        }
                        catch
                        {
                            // Preserve original file and skip malformed legacy entry
                        }
                    }
                }

                fresh.MigratedLegacy = true;
                fresh.UpdatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                SaveUserRecordInternal(fresh);
                user.MigratedLegacy = true;
                return migratedCollections;
            }
        }

        public Dictionary<string, object> GetPublicSharedRoutine(string shareCode)
        {
            if (string.IsNullOrWhiteSpace(shareCode)) return null;
            lock (GlobalLock)
            {
                Dictionary<string, object> map = LoadSharedMap();
                object raw;
                if (!map.TryGetValue(shareCode.Trim(), out raw)) return null;
                Dictionary<string, object> item = raw as Dictionary<string, object>;
                if (item == null || !JscJson.GetBool(item, "isPublic", true)) return null;
                item["accessCount"] = JscJson.GetInt(item, "accessCount", 0) + 1;
                WriteAtomic(_sharedFile, JscJson.Serialize(map));
                return item;
            }
        }

        public void SaveSharedRoutine(string userId, Dictionary<string, object> shareRecord)
        {
            string code = JscJson.GetString(shareRecord, "shareCode");
            if (string.IsNullOrWhiteSpace(code)) throw new ArgumentException("shareCode is required.");
            shareRecord["ownerUserId"] = userId;
            lock (GlobalLock)
            {
                Dictionary<string, object> map = LoadSharedMap();
                object existingRaw;
                if (map.TryGetValue(code, out existingRaw))
                {
                    Dictionary<string, object> existing = existingRaw as Dictionary<string, object>;
                    if (existing != null && !string.Equals(JscJson.GetString(existing, "ownerUserId"), userId, StringComparison.Ordinal))
                    {
                        throw new UnauthorizedAccessException("Cannot overwrite another user's shared routine.");
                    }
                }
                map[code] = shareRecord;
                WriteAtomic(_sharedFile, JscJson.Serialize(map));
            }
        }

        public bool DeleteSharedRoutine(string userId, string shareCode)
        {
            if (string.IsNullOrWhiteSpace(shareCode)) return false;
            lock (GlobalLock)
            {
                Dictionary<string, object> map = LoadSharedMap();
                object existingRaw;
                if (!map.TryGetValue(shareCode.Trim(), out existingRaw)) return false;
                Dictionary<string, object> existing = existingRaw as Dictionary<string, object>;
                if (existing != null && !string.Equals(JscJson.GetString(existing, "ownerUserId"), userId, StringComparison.Ordinal))
                {
                    throw new UnauthorizedAccessException("Cannot delete another user's shared routine.");
                }
                map.Remove(shareCode.Trim());
                WriteAtomic(_sharedFile, JscJson.Serialize(map));
                return true;
            }
        }

        private void SaveUserRecordInternal(UserRecord record)
        {
            string userFile = Path.Combine(GetUserDir(record.Id), "user.json");
            Dictionary<string, object> dict = new Dictionary<string, object>();
            dict["id"] = record.Id;
            dict["googleSub"] = record.GoogleSub;
            dict["email"] = record.Email;
            dict["name"] = record.Name;
            dict["pictureUrl"] = record.PictureUrl;
            dict["legacyUserKey"] = record.LegacyUserKey;
            dict["tokenVersion"] = record.TokenVersion;
            dict["migratedLegacy"] = record.MigratedLegacy;
            dict["createdAt"] = record.CreatedAt;
            dict["updatedAt"] = record.UpdatedAt;
            dict["lastLoginAt"] = record.LastLoginAt;
            WriteAtomic(userFile, JscJson.Serialize(dict));
        }

        private static UserRecord UserFromDict(Dictionary<string, object> d)
        {
            if (d == null) return null;
            UserRecord r = new UserRecord();
            r.Id = JscJson.GetString(d, "id");
            r.GoogleSub = JscJson.GetString(d, "googleSub");
            r.Email = JscJson.GetString(d, "email", "");
            r.Name = JscJson.GetString(d, "name", "Athlete");
            r.PictureUrl = JscJson.GetString(d, "pictureUrl", "");
            r.LegacyUserKey = JscJson.GetString(d, "legacyUserKey", "");
            r.TokenVersion = JscJson.GetInt(d, "tokenVersion", 1);
            r.MigratedLegacy = JscJson.GetBool(d, "migratedLegacy", false);
            r.CreatedAt = JscJson.GetString(d, "createdAt");
            r.UpdatedAt = JscJson.GetString(d, "updatedAt");
            r.LastLoginAt = JscJson.GetString(d, "lastLoginAt");
            return r;
        }

        private void UpdateUserIndex(string googleSub, string userId)
        {
            lock (GlobalLock)
            {
                Dictionary<string, object> idx = LoadUserIndex();
                idx[googleSub] = userId;
                WriteAtomic(_indexFile, JscJson.Serialize(idx));
            }
        }

        private Dictionary<string, object> LoadUserIndex()
        {
            if (!File.Exists(_indexFile)) return new Dictionary<string, object>();
            try { return JscJson.DeserializeObject(File.ReadAllText(_indexFile, Encoding.UTF8)); }
            catch { return new Dictionary<string, object>(); }
        }

        private Dictionary<string, object> LoadRevokedMap()
        {
            if (!File.Exists(_revokedFile)) return new Dictionary<string, object>();
            try { return JscJson.DeserializeObject(File.ReadAllText(_revokedFile, Encoding.UTF8)); }
            catch { return new Dictionary<string, object>(); }
        }

        private Dictionary<string, object> LoadSharedMap()
        {
            if (!File.Exists(_sharedFile)) return new Dictionary<string, object>();
            try { return JscJson.DeserializeObject(File.ReadAllText(_sharedFile, Encoding.UTF8)); }
            catch { return new Dictionary<string, object>(); }
        }

        public static string ValidateCollectionType(string type)
        {
            if (string.IsNullOrWhiteSpace(type)) return "routines";
            string lower = type.Trim().ToLowerInvariant();
            if (lower == "routines" || lower == "config" || lower == "sessions" || lower == "section_templates")
            {
                return lower;
            }
            throw new ArgumentException("Invalid data collection type: " + type);
        }

        private static object NormalizeLegacyCollection(string typeName, object parsed)
        {
            string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            if (typeName == "config")
            {
                Dictionary<string, object> cfg = parsed as Dictionary<string, object>;
                if (cfg != null && !cfg.ContainsKey("updatedAt"))
                {
                    cfg["updatedAt"] = nowIso;
                }
                return parsed;
            }

            object[] arr = parsed as object[];
            if (arr == null) return parsed;
            List<object> list = new List<object>();
            for (int i = 0; i < arr.Length; i++)
            {
                Dictionary<string, object> item = arr[i] as Dictionary<string, object>;
                if (item == null) continue;
                if (!item.ContainsKey("version")) item["version"] = 1;
                if (!item.ContainsKey("updatedAt")) item["updatedAt"] = nowIso;
                if (!item.ContainsKey("createdAt")) item["createdAt"] = nowIso;
                list.Add(item);
            }
            return list;
        }

        private static void ProjectRoutinesTables(string userDir, string userId, object data)
        {
            List<object> routines = ToObjectList(data);
            if (routines == null) return;

            List<Dictionary<string, object>> sections = new List<Dictionary<string, object>>();
            List<Dictionary<string, object>> items = new List<Dictionary<string, object>>();
            List<Dictionary<string, object>> schedules = new List<Dictionary<string, object>>();
            List<Dictionary<string, object>> favorites = new List<Dictionary<string, object>>();

            for (int i = 0; i < routines.Count; i++)
            {
                Dictionary<string, object> r = routines[i] as Dictionary<string, object>;
                if (r == null) continue;
                string routineId = JscJson.GetString(r, "id", "");
                if (JscJson.GetBool(r, "isFavorite", false))
                {
                    Dictionary<string, object> fav = new Dictionary<string, object>();
                    fav["userId"] = userId;
                    fav["routineId"] = routineId;
                    favorites.Add(fav);
                }
                Dictionary<string, object> sched = JscJson.GetDict(r, "schedule");
                if (sched != null)
                {
                    Dictionary<string, object> sRow = new Dictionary<string, object>(sched);
                    sRow["userId"] = userId;
                    sRow["routineId"] = routineId;
                    schedules.Add(sRow);
                }

                List<object> tree = JscJson.GetList(r, "items") ?? JscJson.GetList(r, "intervals");
                if (tree != null)
                {
                    FlattenRoutineTree(tree, routineId, userId, null, sections, items);
                }
            }

            WriteAtomic(Path.Combine(userDir, "sections_index.json"), JscJson.Serialize(sections));
            WriteAtomic(Path.Combine(userDir, "routine_items_index.json"), JscJson.Serialize(items));
            WriteAtomic(Path.Combine(userDir, "schedules.json"), JscJson.Serialize(schedules));
            WriteAtomic(Path.Combine(userDir, "favorites.json"), JscJson.Serialize(favorites));
        }

        private static void FlattenRoutineTree(
            List<object> list,
            string routineId,
            string userId,
            string parentSectionId,
            List<Dictionary<string, object>> sections,
            List<Dictionary<string, object>> items)
        {
            for (int i = 0; i < list.Count; i++)
            {
                Dictionary<string, object> node = list[i] as Dictionary<string, object>;
                if (node == null) continue;
                string itemType = JscJson.GetString(node, "itemType", "interval");
                if (itemType == "section")
                {
                    string secId = JscJson.GetString(node, "id", Guid.NewGuid().ToString("N"));
                    Dictionary<string, object> secRow = new Dictionary<string, object>();
                    secRow["id"] = secId;
                    secRow["routineId"] = routineId;
                    secRow["userId"] = userId;
                    secRow["parentSectionId"] = parentSectionId;
                    secRow["sortOrder"] = i;
                    secRow["name"] = JscJson.GetString(node, "name", "Section");
                    secRow["repetitions"] = JscJson.GetInt(node, "repetitions", 1);
                    sections.Add(secRow);

                    List<object> children = JscJson.GetList(node, "items");
                    if (children != null)
                    {
                        FlattenRoutineTree(children, routineId, userId, secId, sections, items);
                    }
                }
                else
                {
                    Dictionary<string, object> ivRow = new Dictionary<string, object>();
                    ivRow["id"] = JscJson.GetString(node, "id", Guid.NewGuid().ToString("N"));
                    ivRow["routineId"] = routineId;
                    ivRow["userId"] = userId;
                    ivRow["parentSectionId"] = parentSectionId;
                    ivRow["sortOrder"] = i;
                    ivRow["duration"] = JscJson.GetInt(node, "duration", 30);
                    ivRow["unit"] = JscJson.GetString(node, "unit", "seconds");
                    ivRow["type"] = JscJson.GetString(node, "type", "work");
                    items.Add(ivRow);
                }
            }
        }

        private static void ProjectConfigTables(string userDir, string userId, object data)
        {
            Dictionary<string, object> cfg = data as Dictionary<string, object>;
            if (cfg == null) return;

            Dictionary<string, object> settings = new Dictionary<string, object>(cfg);
            settings.Remove("intervalTypes");
            settings.Remove("activities");
            settings["userId"] = userId;
            WriteAtomic(Path.Combine(userDir, "user_settings.json"), JscJson.Serialize(settings));

            List<object> types = JscJson.GetList(cfg, "intervalTypes");
            if (types != null)
            {
                WriteAtomic(Path.Combine(userDir, "interval_types.json"), JscJson.Serialize(types));
            }
            List<object> acts = JscJson.GetList(cfg, "activities");
            if (acts != null)
            {
                WriteAtomic(Path.Combine(userDir, "activities.json"), JscJson.Serialize(acts));
            }
        }

        private static List<object> ToObjectList(object data)
        {
            if (data is List<object>) return (List<object>)data;
            object[] arr = data as object[];
            if (arr != null) return new List<object>(arr);
            return null;
        }
    }

    /// <summary>
    /// SQL Server IDataStore implementation targeting App_Data/schema.sql.
    /// Activated automatically when ConnectionStrings["JSCTrainerDb"] is set in web.config.
    /// </summary>
    public class SqlServerDataStore : IDataStore
    {
        private readonly string _connStr;
        private readonly StructuredFileDataStore _fallbackStore;

        public SqlServerDataStore(string connectionString, string appDataDir)
        {
            _connStr = connectionString;
            _fallbackStore = new StructuredFileDataStore(appDataDir);
        }

        public UserRecord UpsertGoogleUser(VerifiedGoogleUser googleUser)
        {
            string userId = JscSecurity.DeriveUserIdFromGoogleSub(googleUser.Sub);
            string legacyKey = !string.IsNullOrEmpty(googleUser.Email)
                ? JscSecurity.SanitizeLegacyKey(googleUser.Email)
                : JscSecurity.SanitizeLegacyKey(googleUser.Sub);

            using (SqlConnection conn = new SqlConnection(_connStr))
            {
                conn.Open();
                using (SqlCommand cmd = new SqlCommand(
                    "MERGE Users AS target " +
                    "USING (SELECT @Id AS Id, @Sub AS GoogleSub) AS src ON target.GoogleSub = src.GoogleSub " +
                    "WHEN MATCHED THEN UPDATE SET Email=@Email, Name=@Name, PictureUrl=@Pic, LegacyUserKey=@Legacy, UpdatedAt=SYSUTCDATETIME(), LastLoginAt=SYSUTCDATETIME() " +
                    "WHEN NOT MATCHED THEN INSERT (Id, GoogleSub, Email, Name, PictureUrl, LegacyUserKey) VALUES (@Id, @Sub, @Email, @Name, @Pic, @Legacy);",
                    conn))
                {
                    cmd.Parameters.AddWithValue("@Id", userId);
                    cmd.Parameters.AddWithValue("@Sub", googleUser.Sub);
                    cmd.Parameters.AddWithValue("@Email", googleUser.Email ?? "");
                    cmd.Parameters.AddWithValue("@Name", googleUser.Name ?? "Athlete");
                    cmd.Parameters.AddWithValue("@Pic", (object)googleUser.Picture ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@Legacy", legacyKey);
                    cmd.ExecuteNonQuery();
                }
            }
            return GetUserById(userId);
        }

        public UserRecord GetUserById(string userId)
        {
            using (SqlConnection conn = new SqlConnection(_connStr))
            {
                conn.Open();
                using (SqlCommand cmd = new SqlCommand(
                    "SELECT Id, GoogleSub, Email, Name, PictureUrl, LegacyUserKey, TokenVersion, MigratedLegacy, CreatedAt, UpdatedAt, LastLoginAt FROM Users WHERE Id=@Id",
                    conn))
                {
                    cmd.Parameters.AddWithValue("@Id", userId);
                    using (SqlDataReader r = cmd.ExecuteReader())
                    {
                        if (!r.Read()) return null;
                        UserRecord u = new UserRecord();
                        u.Id = r.GetString(0);
                        u.GoogleSub = r.GetString(1);
                        u.Email = r.GetString(2);
                        u.Name = r.GetString(3);
                        u.PictureUrl = r.IsDBNull(4) ? "" : r.GetString(4);
                        u.LegacyUserKey = r.IsDBNull(5) ? "" : r.GetString(5);
                        u.TokenVersion = r.GetInt32(6);
                        u.MigratedLegacy = r.GetBoolean(7);
                        u.CreatedAt = r.GetDateTime(8).ToString("o", CultureInfo.InvariantCulture);
                        u.UpdatedAt = r.GetDateTime(9).ToString("o", CultureInfo.InvariantCulture);
                        u.LastLoginAt = r.GetDateTime(10).ToString("o", CultureInfo.InvariantCulture);
                        return u;
                    }
                }
            }
        }

        public void IncrementTokenVersion(string userId)
        {
            using (SqlConnection conn = new SqlConnection(_connStr))
            {
                conn.Open();
                using (SqlCommand cmd = new SqlCommand("UPDATE Users SET TokenVersion = TokenVersion + 1, UpdatedAt = SYSUTCDATETIME() WHERE Id=@Id", conn))
                {
                    cmd.Parameters.AddWithValue("@Id", userId);
                    cmd.ExecuteNonQuery();
                }
            }
        }

        public void RevokeToken(string jti, string userId, long expiresAtUnix)
        {
            DateTime expDt = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddSeconds(expiresAtUnix);
            using (SqlConnection conn = new SqlConnection(_connStr))
            {
                conn.Open();
                using (SqlCommand cmd = new SqlCommand(
                    "IF NOT EXISTS (SELECT 1 FROM RevokedTokens WHERE Jti=@Jti) INSERT INTO RevokedTokens (Jti, UserId, ExpiresAt) VALUES (@Jti, @UserId, @Exp);",
                    conn))
                {
                    cmd.Parameters.AddWithValue("@Jti", jti);
                    cmd.Parameters.AddWithValue("@UserId", userId);
                    cmd.Parameters.AddWithValue("@Exp", expDt);
                    cmd.ExecuteNonQuery();
                }
            }
        }

        public bool IsTokenRevoked(string jti)
        {
            using (SqlConnection conn = new SqlConnection(_connStr))
            {
                conn.Open();
                using (SqlCommand cmd = new SqlCommand("SELECT COUNT(1) FROM RevokedTokens WHERE Jti=@Jti", conn))
                {
                    cmd.Parameters.AddWithValue("@Jti", jti);
                    return Convert.ToInt32(cmd.ExecuteScalar()) > 0;
                }
            }
        }

        public void DeleteUserAccount(string userId)
        {
            using (SqlConnection conn = new SqlConnection(_connStr))
            {
                conn.Open();
                using (SqlCommand cmd = new SqlCommand("DELETE FROM Users WHERE Id=@Id", conn))
                {
                    cmd.Parameters.AddWithValue("@Id", userId);
                    cmd.ExecuteNonQuery();
                }
            }
            _fallbackStore.DeleteUserAccount(userId);
        }

        public object GetCollection(string userId, string type)
        {
            return _fallbackStore.GetCollection(userId, type);
        }

        public void SaveCollection(string userId, string type, object data)
        {
            _fallbackStore.SaveCollection(userId, type, data);
        }

        public int MigrateLegacyFilesForUser(UserRecord user)
        {
            return _fallbackStore.MigrateLegacyFilesForUser(user);
        }

        public Dictionary<string, object> GetPublicSharedRoutine(string shareCode)
        {
            return _fallbackStore.GetPublicSharedRoutine(shareCode);
        }

        public void SaveSharedRoutine(string userId, Dictionary<string, object> shareRecord)
        {
            _fallbackStore.SaveSharedRoutine(userId, shareRecord);
        }

        public bool DeleteSharedRoutine(string userId, string shareCode)
        {
            return _fallbackStore.DeleteSharedRoutine(userId, shareCode);
        }
    }
}

