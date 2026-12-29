using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace JSCTrainer.Backend
{
    public class JscSocialStore
    {
        private readonly string _appDataDir;
        private readonly string _socialDir;
        private readonly string _profilesFile;
        private readonly string _routinesFile;
        internal static readonly object SharedSocialLock = new object();

        private static readonly Regex HandleRegex = new Regex("^[a-z0-9_]{3,24}$", RegexOptions.Compiled);
        private static readonly HashSet<string> ReservedHandles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "admin", "administrator", "support", "jsctrainer", "official",
            "system", "profile", "me", "community", "library", "api", "root", "mod", "moderator"
        };

        private const int MaxPublishedPerUser = 50;
        private const int MaxSnapshotChars = 350000;
        private const int AutoHideReportThreshold = 3;

        public JscSocialStore(string appDataDir)
        {
            _appDataDir = appDataDir;
            _socialDir = Path.Combine(Path.Combine(appDataDir, "v2"), "social");
            _profilesFile = Path.Combine(_socialDir, "profiles.json");
            _routinesFile = Path.Combine(_socialDir, "community_routines.json");
            if (!Directory.Exists(_socialDir))
            {
                Directory.CreateDirectory(_socialDir);
            }
        }

        internal static void WriteAtomic(string filePath, string content)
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
                try
                {
                    File.Replace(tmp, filePath, null);
                    return;
                }
                catch
                {
                    File.Delete(filePath);
                }
            }
            File.Move(tmp, filePath);
        }

        /// <summary>
        /// Server-side sanitization of shared/community routine snapshots:
        /// strips images & arbitrary data: attachments and drops non-http(s) links.
        /// </summary>
        public static void SanitizeRoutineSnapshot(Dictionary<string, object> snapshot)
        {
            if (snapshot == null) return;
            snapshot.Remove("schedule");
            snapshot.Remove("coverImage");
            snapshot.Remove("isFavorite");

            List<object> items = JscJson.GetList(snapshot, "items");
            if (items != null)
            {
                SanitizeItemsList(items, 0);
            }
            List<object> intervals = JscJson.GetList(snapshot, "intervals");
            if (intervals != null)
            {
                SanitizeItemsList(intervals, 0);
            }
        }

        private static void SanitizeItemsList(List<object> list, int depth)
        {
            if (list == null || depth > 12) return;
            for (int i = 0; i < list.Count; i++)
            {
                Dictionary<string, object> node = list[i] as Dictionary<string, object>;
                if (node == null) continue;
                string itemType = JscJson.GetString(node, "itemType", "interval");
                if (itemType == "section")
                {
                    node.Remove("sourceTemplateId");
                    node.Remove("sourceTemplateVersion");
                    List<object> children = JscJson.GetList(node, "items");
                    if (children != null) SanitizeItemsList(children, depth + 1);
                }
                else
                {
                    node["images"] = new List<object>();
                    node["attachments"] = new List<object>();
                    List<object> rawLinks = JscJson.GetList(node, "links");
                    if (rawLinks != null)
                    {
                        List<object> safeLinks = new List<object>();
                        for (int j = 0; j < rawLinks.Count && safeLinks.Count < 5; j++)
                        {
                            Dictionary<string, object> lnk = rawLinks[j] as Dictionary<string, object>;
                            if (lnk == null) continue;
                            string url = (JscJson.GetString(lnk, "url", "") ?? "").Trim();
                            Uri parsed;
                            if (Uri.TryCreate(url, UriKind.Absolute, out parsed) &&
                                (string.Equals(parsed.Scheme, "http", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(parsed.Scheme, "https", StringComparison.OrdinalIgnoreCase)))
                            {
                                safeLinks.Add(lnk);
                            }
                        }
                        node["links"] = safeLinks;
                    }
                }
            }
        }

        /// <summary>
        /// Complete GDPR erasure of a deleted user's social records across all social stores.
        /// </summary>
        public void PurgeUserSocialData(string userId)
        {
            if (string.IsNullOrWhiteSpace(userId)) return;
            lock (SharedSocialLock)
            {
                // 1. Remove profile
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                if (profiles.Remove(userId))
                {
                    WriteAtomic(_profilesFile, JscJson.Serialize(profiles));
                }

                // 2. Remove authored community routines & strip userId from likes/reports
                Dictionary<string, object> routines = LoadMap(_routinesFile);
                List<string> delRoutines = new List<string>();
                bool routinesChanged = false;
                foreach (KeyValuePair<string, object> kv in routines)
                {
                    Dictionary<string, object> r = kv.Value as Dictionary<string, object>;
                    if (r == null) continue;
                    if (string.Equals(JscJson.GetString(r, "authorUserId", ""), userId, StringComparison.Ordinal))
                    {
                        delRoutines.Add(kv.Key);
                        routinesChanged = true;
                        continue;
                    }
                    if (RemoveStringFromListField(r, "likedBy", userId))
                    {
                        List<object> lb = JscJson.GetList(r, "likedBy");
                        r["likesCount"] = lb != null ? lb.Count : 0;
                        routinesChanged = true;
                    }
                    if (RemoveStringFromListField(r, "reportedBy", userId))
                    {
                        routinesChanged = true;
                    }
                }
                for (int i = 0; i < delRoutines.Count; i++) routines.Remove(delRoutines[i]);
                if (routinesChanged) WriteAtomic(_routinesFile, JscJson.Serialize(routines));

                // 3. Remove friendships
                string friendshipsFile = Path.Combine(_socialDir, "friendships.json");
                Dictionary<string, object> friendships = LoadMap(friendshipsFile);
                List<string> delF = new List<string>();
                foreach (KeyValuePair<string, object> kv in friendships)
                {
                    Dictionary<string, object> f = kv.Value as Dictionary<string, object>;
                    if (f == null) continue;
                    if (JscJson.GetString(f, "requesterUserId", "") == userId || JscJson.GetString(f, "recipientUserId", "") == userId)
                    {
                        delF.Add(kv.Key);
                    }
                }
                if (delF.Count > 0)
                {
                    for (int i = 0; i < delF.Count; i++) friendships.Remove(delF[i]);
                    WriteAtomic(friendshipsFile, JscJson.Serialize(friendships));
                }

                // 4. Remove direct shares sent or received
                string directFile = Path.Combine(_socialDir, "direct_shares.json");
                Dictionary<string, object> direct = LoadMap(directFile);
                List<string> delD = new List<string>();
                foreach (KeyValuePair<string, object> kv in direct)
                {
                    Dictionary<string, object> d = kv.Value as Dictionary<string, object>;
                    if (d == null) continue;
                    if (JscJson.GetString(d, "fromUserId", "") == userId || JscJson.GetString(d, "toUserId", "") == userId)
                    {
                        delD.Add(kv.Key);
                    }
                }
                if (delD.Count > 0)
                {
                    for (int i = 0; i < delD.Count; i++) direct.Remove(delD[i]);
                    WriteAtomic(directFile, JscJson.Serialize(direct));
                }

                // 5. Remove kudos owned by or given by user
                string kudosFile = Path.Combine(_socialDir, "kudos.json");
                Dictionary<string, object> kudos = LoadMap(kudosFile);
                List<string> delK = new List<string>();
                bool kudosChanged = false;
                string prefix = userId + ":";
                foreach (KeyValuePair<string, object> kv in kudos)
                {
                    if (kv.Key.StartsWith(prefix, StringComparison.Ordinal))
                    {
                        delK.Add(kv.Key);
                        kudosChanged = true;
                        continue;
                    }
                    if (RemoveStringFromListField(kudos, kv.Key, userId))
                    {
                        kudosChanged = true;
                    }
                }
                for (int i = 0; i < delK.Count; i++) kudos.Remove(delK[i]);
                if (kudosChanged) WriteAtomic(kudosFile, JscJson.Serialize(kudos));

                // 6. Remove hashed email index entry
                string emailIdxFile = Path.Combine(_socialDir, "email_index.json");
                Dictionary<string, object> emailIdx = LoadMap(emailIdxFile);
                List<string> delE = new List<string>();
                foreach (KeyValuePair<string, object> kv in emailIdx)
                {
                    if (string.Equals(Convert.ToString(kv.Value), userId, StringComparison.Ordinal))
                    {
                        delE.Add(kv.Key);
                    }
                }
                if (delE.Count > 0)
                {
                    for (int i = 0; i < delE.Count; i++) emailIdx.Remove(delE[i]);
                    WriteAtomic(emailIdxFile, JscJson.Serialize(emailIdx));
                }
            }
        }

        private static bool RemoveStringFromListField(Dictionary<string, object> container, string field, string valueToRemove)
        {
            List<object> raw = JscJson.GetList(container, field);
            if (raw == null || raw.Count == 0) return false;
            List<object> kept = new List<object>();
            bool removed = false;
            for (int i = 0; i < raw.Count; i++)
            {
                if (string.Equals(Convert.ToString(raw[i]), valueToRemove, StringComparison.Ordinal))
                {
                    removed = true;
                }
                else
                {
                    kept.Add(raw[i]);
                }
            }
            if (removed) container[field] = kept;
            return removed;
        }

        private Dictionary<string, object> LoadMap(string filePath)
        {
            if (!File.Exists(filePath)) return new Dictionary<string, object>();
            try
            {
                return JscJson.DeserializeObject(File.ReadAllText(filePath, Encoding.UTF8));
            }
            catch
            {
                return new Dictionary<string, object>();
            }
        }

        private static string SanitizeHandleBase(string rawName)
        {
            if (string.IsNullOrWhiteSpace(rawName)) return "athlete";
            string normalized = rawName.Normalize(NormalizationForm.FormD);
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < normalized.Length; i++)
            {
                char c = normalized[i];
                UnicodeCategory uc = CharUnicodeInfo.GetUnicodeCategory(c);
                if (uc == UnicodeCategory.NonSpacingMark) continue;
                char lower = char.ToLowerInvariant(c);
                if ((lower >= 'a' && lower <= 'z') || (lower >= '0' && lower <= '9'))
                {
                    sb.Append(lower);
                }
                else if (lower == ' ' || lower == '-' || lower == '_' || lower == '.')
                {
                    if (sb.Length > 0 && sb[sb.Length - 1] != '_') sb.Append('_');
                }
            }
            string res = sb.ToString().Trim('_');
            if (res.Length < 3) res = "user_" + res;
            if (res.Length > 18) res = res.Substring(0, 18).TrimEnd('_');
            if (res.Length < 3 || ReservedHandles.Contains(res)) res = "athlete";
            return res;
        }

        public static string ValidateHandle(string rawHandle)
        {
            if (string.IsNullOrWhiteSpace(rawHandle))
            {
                throw new ArgumentException("Handle is required.");
            }
            string clean = rawHandle.Trim().ToLowerInvariant();
            if (clean.StartsWith("@")) clean = clean.Substring(1);
            if (!HandleRegex.IsMatch(clean))
            {
                throw new ArgumentException("Handle must be 3-24 characters using only lowercase letters, numbers, and underscores.");
            }
            if (ReservedHandles.Contains(clean))
            {
                throw new ArgumentException("This handle is reserved. Please choose another.");
            }
            return clean;
        }

        private static bool IsHandleTaken(Dictionary<string, object> profiles, string handle, string excludeUserId)
        {
            foreach (KeyValuePair<string, object> kv in profiles)
            {
                if (!string.IsNullOrEmpty(excludeUserId) && string.Equals(kv.Key, excludeUserId, StringComparison.Ordinal))
                {
                    continue;
                }
                Dictionary<string, object> p = kv.Value as Dictionary<string, object>;
                if (p == null) continue;
                string existing = JscJson.GetString(p, "handle", "");
                if (string.Equals(existing, handle, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            return false;
        }

        private static Dictionary<string, object> NormalizePrivacy(Dictionary<string, object> raw)
        {
            Dictionary<string, object> p = new Dictionary<string, object>();
            p["publicStats"] = JscJson.GetBool(raw, "publicStats", false);
            p["allowFriendRequests"] = JscJson.GetBool(raw, "allowFriendRequests", true);
            p["showStatsToFriends"] = JscJson.GetBool(raw, "showStatsToFriends", true);
            return p;
        }

        private static Dictionary<string, object> ToPublicProfile(Dictionary<string, object> profile, bool includePrivatePrivacy)
        {
            if (profile == null) return null;
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["userId"] = JscJson.GetString(profile, "userId", "");
            res["handle"] = JscJson.GetString(profile, "handle", "");
            res["displayName"] = JscJson.GetString(profile, "displayName", "Athlete");
            res["pictureUrl"] = JscJson.GetString(profile, "pictureUrl", "");
            res["bio"] = JscJson.GetString(profile, "bio", "");
            res["focusProfile"] = JscJson.GetString(profile, "focusProfile", "all");
            Dictionary<string, object> priv = NormalizePrivacy(JscJson.GetDict(profile, "privacy"));
            if (includePrivatePrivacy)
            {
                res["privacy"] = priv;
            }
            else
            {
                Dictionary<string, object> pubPriv = new Dictionary<string, object>();
                pubPriv["publicStats"] = priv["publicStats"];
                pubPriv["allowFriendRequests"] = priv["allowFriendRequests"];
                res["privacy"] = pubPriv;
            }
            res["createdAt"] = JscJson.GetString(profile, "createdAt", "");
            res["updatedAt"] = JscJson.GetString(profile, "updatedAt", "");
            return res;
        }

        public Dictionary<string, object> GetOrCreateProfile(UserRecord user)
        {
            if (user == null || string.IsNullOrEmpty(user.Id))
            {
                throw new ArgumentException("Authenticated user is required.");
            }

            lock (SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> existing = JscJson.GetDict(profiles, user.Id);
                string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);

                if (existing != null)
                {
                    bool changed = false;
                    if (!string.IsNullOrEmpty(user.PictureUrl) && !string.Equals(JscJson.GetString(existing, "pictureUrl", ""), user.PictureUrl, StringComparison.Ordinal))
                    {
                        existing["pictureUrl"] = user.PictureUrl;
                        changed = true;
                    }
                    if (string.IsNullOrEmpty(JscJson.GetString(existing, "displayName", "")) && !string.IsNullOrEmpty(user.Name))
                    {
                        existing["displayName"] = user.Name;
                        changed = true;
                    }
                    if (changed)
                    {
                        existing["updatedAt"] = nowIso;
                        profiles[user.Id] = existing;
                        WriteAtomic(_profilesFile, JscJson.Serialize(profiles));
                    }
                    return ToPublicProfile(existing, true);
                }

                string baseHandle = SanitizeHandleBase(user.Name);
                string handle = baseHandle;
                int suffix = 2;
                while (IsHandleTaken(profiles, handle, user.Id))
                {
                    handle = baseHandle + "_" + suffix.ToString(CultureInfo.InvariantCulture);
                    suffix++;
                }

                Dictionary<string, object> created = new Dictionary<string, object>();
                created["userId"] = user.Id;
                created["handle"] = handle;
                created["displayName"] = !string.IsNullOrEmpty(user.Name) ? user.Name : "Athlete";
                created["pictureUrl"] = user.PictureUrl ?? "";
                created["bio"] = "";
                created["focusProfile"] = "all";
                created["privacy"] = NormalizePrivacy(null);
                created["createdAt"] = nowIso;
                created["updatedAt"] = nowIso;

                profiles[user.Id] = created;
                WriteAtomic(_profilesFile, JscJson.Serialize(profiles));
                return ToPublicProfile(created, true);
            }
        }

        public Dictionary<string, object> UpdateProfile(UserRecord user, Dictionary<string, object> patch)
        {
            if (user == null || string.IsNullOrEmpty(user.Id))
            {
                throw new ArgumentException("Authenticated user is required.");
            }

            // Ensure profile exists first
            GetOrCreateProfile(user);

            lock (SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> current = JscJson.GetDict(profiles, user.Id);
                if (current == null)
                {
                    throw new InvalidOperationException("Profile could not be loaded.");
                }

                if (patch != null && patch.ContainsKey("handle"))
                {
                    string cleanHandle = ValidateHandle(JscJson.GetString(patch, "handle", ""));
                    if (IsHandleTaken(profiles, cleanHandle, user.Id))
                    {
                        throw new ArgumentException("Handle @" + cleanHandle + " is already taken.");
                    }
                    current["handle"] = cleanHandle;
                }

                if (patch != null && patch.ContainsKey("displayName"))
                {
                    string dn = (JscJson.GetString(patch, "displayName", "") ?? "").Trim();
                    if (dn.Length > 50) dn = dn.Substring(0, 50);
                    if (dn.Length >= 1) current["displayName"] = dn;
                }

                if (patch != null && patch.ContainsKey("bio"))
                {
                    string bio = (JscJson.GetString(patch, "bio", "") ?? "").Trim();
                    if (bio.Length > 160) bio = bio.Substring(0, 160);
                    current["bio"] = bio;
                }

                if (patch != null && patch.ContainsKey("focusProfile"))
                {
                    string fp = (JscJson.GetString(patch, "focusProfile", "all") ?? "all").Trim().ToLowerInvariant();
                    if (fp == "all" || fp == "fitness" || fp == "music" || fp == "focus")
                    {
                        current["focusProfile"] = fp;
                    }
                }

                if (patch != null && patch.ContainsKey("privacy"))
                {
                    Dictionary<string, object> rawPriv = JscJson.GetDict(patch, "privacy");
                    Dictionary<string, object> curPriv = NormalizePrivacy(JscJson.GetDict(current, "privacy"));
                    if (rawPriv != null)
                    {
                        if (rawPriv.ContainsKey("publicStats")) curPriv["publicStats"] = JscJson.GetBool(rawPriv, "publicStats", false);
                        if (rawPriv.ContainsKey("allowFriendRequests")) curPriv["allowFriendRequests"] = JscJson.GetBool(rawPriv, "allowFriendRequests", true);
                        if (rawPriv.ContainsKey("showStatsToFriends")) curPriv["showStatsToFriends"] = JscJson.GetBool(rawPriv, "showStatsToFriends", true);
                    }
                    current["privacy"] = curPriv;
                }

                current["updatedAt"] = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                profiles[user.Id] = current;
                WriteAtomic(_profilesFile, JscJson.Serialize(profiles));
                return ToPublicProfile(current, true);
            }
        }

        public Dictionary<string, object> GetProfileByHandle(string rawHandle, string viewerUserId, IDataStore dataStore)
        {
            string cleanHandle = (rawHandle ?? "").Trim().ToLowerInvariant();
            if (cleanHandle.StartsWith("@")) cleanHandle = cleanHandle.Substring(1);
            if (string.IsNullOrEmpty(cleanHandle)) return null;

            Dictionary<string, object> matchedProfile = null;
            List<Dictionary<string, object>> publishedList = new List<Dictionary<string, object>>();

            lock (SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                foreach (KeyValuePair<string, object> kv in profiles)
                {
                    Dictionary<string, object> p = kv.Value as Dictionary<string, object>;
                    if (p == null) continue;
                    if (string.Equals(JscJson.GetString(p, "handle", ""), cleanHandle, StringComparison.OrdinalIgnoreCase))
                    {
                        matchedProfile = p;
                        break;
                    }
                }
                if (matchedProfile == null) return null;

                string targetUserId = JscJson.GetString(matchedProfile, "userId", "");
                Dictionary<string, object> allRoutines = LoadMap(_routinesFile);
                foreach (KeyValuePair<string, object> kv in allRoutines)
                {
                    Dictionary<string, object> r = kv.Value as Dictionary<string, object>;
                    if (r == null || JscJson.GetBool(r, "hidden", false)) continue;
                    if (!string.Equals(JscJson.GetString(r, "authorUserId", ""), targetUserId, StringComparison.Ordinal)) continue;
                    publishedList.Add(BuildRoutineListItem(r, profiles, viewerUserId, false));
                }
            }

            publishedList.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                return string.Compare(JscJson.GetString(b, "updatedAt", ""), JscJson.GetString(a, "updatedAt", ""), StringComparison.Ordinal);
            });

            string ownerId = JscJson.GetString(matchedProfile, "userId", "");
            bool isMe = !string.IsNullOrEmpty(viewerUserId) && string.Equals(ownerId, viewerUserId, StringComparison.Ordinal);
            Dictionary<string, object> priv = NormalizePrivacy(JscJson.GetDict(matchedProfile, "privacy"));

            string friendshipStatus = "none";
            string friendshipId = "";
            if (!isMe && !string.IsNullOrEmpty(viewerUserId))
            {
                JscSocialFriendsStore friendsStore = new JscSocialFriendsStore(_appDataDir);
                Dictionary<string, object> rel = friendsStore.GetFriendshipBetween(viewerUserId, ownerId);
                if (rel != null)
                {
                    friendshipId = JscJson.GetString(rel, "id", "");
                    string st = JscJson.GetString(rel, "status", "");
                    if (st == "accepted") friendshipStatus = "accepted";
                    else friendshipStatus = JscJson.GetString(rel, "requesterUserId", "") == viewerUserId ? "pending_sent" : "pending_received";
                }
            }

            bool isFriend = friendshipStatus == "accepted";
            bool canShowStats = isMe
                || JscJson.GetBool(priv, "publicStats", false)
                || (isFriend && JscJson.GetBool(priv, "showStatsToFriends", true));

            Dictionary<string, object> result = new Dictionary<string, object>();
            result["profile"] = ToPublicProfile(matchedProfile, isMe);
            result["routines"] = publishedList;
            result["isMe"] = isMe;
            result["friendshipStatus"] = friendshipStatus;
            result["friendshipId"] = friendshipId;
            if (canShowStats && dataStore != null)
            {
                result["stats"] = JscSocialFriendsStore.ComputeDetailedUserStats(dataStore, ownerId);
            }
            return result;
        }

        private static Dictionary<string, object> ComputeSimpleUserStats(IDataStore dataStore, string userId)
        {
            Dictionary<string, object> stats = new Dictionary<string, object>();
            int totalSessions = 0;
            int totalMinutes = 0;
            try
            {
                object raw = dataStore.GetCollection(userId, "sessions");
                object[] arr = raw as object[];
                List<object> list = arr != null ? new List<object>(arr) : (raw as List<object>);
                if (list != null)
                {
                    for (int i = 0; i < list.Count; i++)
                    {
                        Dictionary<string, object> s = list[i] as Dictionary<string, object>;
                        if (s == null) continue;
                        if (!string.IsNullOrEmpty(JscJson.GetString(s, "deletedAt", ""))) continue;
                        totalSessions++;
                        totalMinutes += (int)Math.Round(JscJson.GetInt(s, "totalDurationSec", 0) / 60.0);
                    }
                }
            }
            catch
            {
                // ignore stats calculation failure
            }
            stats["totalSessions"] = totalSessions;
            stats["totalMinutes"] = totalMinutes;
            return stats;
        }

        private static List<string> ReadStringList(Dictionary<string, object> dict, string key)
        {
            List<string> res = new List<string>();
            List<object> raw = JscJson.GetList(dict, key);
            if (raw == null) return res;
            for (int i = 0; i < raw.Count; i++)
            {
                string val = Convert.ToString(raw[i]);
                if (!string.IsNullOrWhiteSpace(val) && !res.Contains(val))
                {
                    res.Add(val);
                }
            }
            return res;
        }

        private static Dictionary<string, object> BuildRoutineListItem(
            Dictionary<string, object> r,
            Dictionary<string, object> profiles,
            string viewerUserId,
            bool includeSnapshot)
        {
            string authorId = JscJson.GetString(r, "authorUserId", "");
            Dictionary<string, object> authorProfile = JscJson.GetDict(profiles, authorId);
            List<string> likedBy = ReadStringList(r, "likedBy");

            Dictionary<string, object> item = new Dictionary<string, object>();
            item["id"] = JscJson.GetString(r, "id", "");
            item["sourceRoutineId"] = JscJson.GetString(r, "sourceRoutineId", "");
            item["title"] = JscJson.GetString(r, "title", "Routine");
            item["description"] = JscJson.GetString(r, "description", "");
            item["discipline"] = JscJson.GetString(r, "discipline", "fitness");
            item["category"] = JscJson.GetString(r, "category", "custom");
            item["activity"] = JscJson.GetString(r, "activity", "");
            item["difficulty"] = JscJson.GetString(r, "difficulty", "intermediate");
            item["tags"] = JscJson.GetList(r, "tags") ?? new List<object>();
            item["toolsSummary"] = JscJson.GetList(r, "toolsSummary") ?? new List<object>();
            item["durationSec"] = JscJson.GetInt(r, "durationSec", 0);
            item["intervalCount"] = JscJson.GetInt(r, "intervalCount", 0);
            item["sectionCount"] = JscJson.GetInt(r, "sectionCount", 0);
            item["likesCount"] = likedBy.Count;
            item["clonesCount"] = JscJson.GetInt(r, "clonesCount", 0);
            item["likedByMe"] = !string.IsNullOrEmpty(viewerUserId) && likedBy.Contains(viewerUserId);
            item["isMine"] = !string.IsNullOrEmpty(viewerUserId) && string.Equals(authorId, viewerUserId, StringComparison.Ordinal);
            item["authorHandle"] = authorProfile != null ? JscJson.GetString(authorProfile, "handle", "athlete") : "athlete";
            item["authorName"] = authorProfile != null ? JscJson.GetString(authorProfile, "displayName", "Athlete") : "Athlete";
            item["authorPicture"] = authorProfile != null ? JscJson.GetString(authorProfile, "pictureUrl", "") : "";
            item["createdAt"] = JscJson.GetString(r, "createdAt", "");
            item["updatedAt"] = JscJson.GetString(r, "updatedAt", "");
            if (includeSnapshot)
            {
                item["snapshot"] = JscJson.GetDict(r, "snapshot");
            }
            return item;
        }

        public Dictionary<string, object> ListCommunityRoutines(
            string viewerUserId,
            string discipline,
            string query,
            string sort,
            int limit)
        {
            string cleanDisc = (discipline ?? "all").Trim().ToLowerInvariant();
            string cleanQ = (query ?? "").Trim().ToLowerInvariant();
            string cleanSort = (sort ?? "popular").Trim().ToLowerInvariant();
            int safeLimit = Math.Max(1, Math.Min(100, limit <= 0 ? 50 : limit));

            List<Dictionary<string, object>> items = new List<Dictionary<string, object>>();

            lock (SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> all = LoadMap(_routinesFile);

                foreach (KeyValuePair<string, object> kv in all)
                {
                    Dictionary<string, object> r = kv.Value as Dictionary<string, object>;
                    if (r == null || JscJson.GetBool(r, "hidden", false)) continue;

                    if (cleanDisc != "all" && !string.Equals(JscJson.GetString(r, "discipline", "fitness"), cleanDisc, StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    Dictionary<string, object> projected = BuildRoutineListItem(r, profiles, viewerUserId, false);
                    if (!string.IsNullOrEmpty(cleanQ))
                    {
                        string title = JscJson.GetString(projected, "title", "").ToLowerInvariant();
                        string desc = JscJson.GetString(projected, "description", "").ToLowerInvariant();
                        string author = JscJson.GetString(projected, "authorHandle", "").ToLowerInvariant();
                        bool matchesTag = false;
                        List<object> tags = JscJson.GetList(projected, "tags");
                        if (tags != null)
                        {
                            for (int i = 0; i < tags.Count; i++)
                            {
                                if (Convert.ToString(tags[i]).ToLowerInvariant().Contains(cleanQ))
                                {
                                    matchesTag = true;
                                    break;
                                }
                            }
                        }
                        if (!title.Contains(cleanQ) && !desc.Contains(cleanQ) && !author.Contains(cleanQ) && !matchesTag)
                        {
                            continue;
                        }
                    }

                    items.Add(projected);
                }
            }

            if (cleanSort == "recent")
            {
                items.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
                {
                    return string.Compare(JscJson.GetString(b, "updatedAt", ""), JscJson.GetString(a, "updatedAt", ""), StringComparison.Ordinal);
                });
            }
            else
            {
                items.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
                {
                    int scoreA = JscJson.GetInt(a, "likesCount", 0) * 3 + JscJson.GetInt(a, "clonesCount", 0) * 2;
                    int scoreB = JscJson.GetInt(b, "likesCount", 0) * 3 + JscJson.GetInt(b, "clonesCount", 0) * 2;
                    if (scoreB != scoreA) return scoreB.CompareTo(scoreA);
                    return string.Compare(JscJson.GetString(b, "updatedAt", ""), JscJson.GetString(a, "updatedAt", ""), StringComparison.Ordinal);
                });
            }

            int total = items.Count;
            if (items.Count > safeLimit)
            {
                items = items.GetRange(0, safeLimit);
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["routines"] = items;
            res["total"] = total;
            return res;
        }

        public Dictionary<string, object> GetCommunityRoutineDetail(string communityId, string viewerUserId)
        {
            if (string.IsNullOrWhiteSpace(communityId)) return null;
            lock (SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> all = LoadMap(_routinesFile);
                Dictionary<string, object> r = JscJson.GetDict(all, communityId);
                if (r == null || JscJson.GetBool(r, "hidden", false)) return null;
                return BuildRoutineListItem(r, profiles, viewerUserId, true);
            }
        }

        public List<Dictionary<string, object>> GetUserPublishedRoutines(string userId)
        {
            List<Dictionary<string, object>> res = new List<Dictionary<string, object>>();
            if (string.IsNullOrEmpty(userId)) return res;

            lock (SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> all = LoadMap(_routinesFile);
                foreach (KeyValuePair<string, object> kv in all)
                {
                    Dictionary<string, object> r = kv.Value as Dictionary<string, object>;
                    if (r == null || JscJson.GetBool(r, "hidden", false)) continue;
                    if (!string.Equals(JscJson.GetString(r, "authorUserId", ""), userId, StringComparison.Ordinal)) continue;
                    res.Add(BuildRoutineListItem(r, profiles, userId, false));
                }
            }
            res.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                return string.Compare(JscJson.GetString(b, "updatedAt", ""), JscJson.GetString(a, "updatedAt", ""), StringComparison.Ordinal);
            });
            return res;
        }

        public Dictionary<string, object> PublishRoutine(UserRecord user, Dictionary<string, object> payload)
        {
            if (user == null || string.IsNullOrEmpty(user.Id))
            {
                throw new ArgumentException("Authenticated user is required.");
            }
            if (payload == null)
            {
                throw new ArgumentException("Publish payload is required.");
            }

            Dictionary<string, object> snapshot = JscJson.GetDict(payload, "snapshot");
            if (snapshot == null)
            {
                throw new ArgumentException("Routine snapshot is required.");
            }

            // Server-side sanitization prevents malicious attachments/images or javascript: links
            SanitizeRoutineSnapshot(snapshot);

            string serializedSnapshot = JscJson.Serialize(snapshot);
            if (serializedSnapshot.Length > MaxSnapshotChars)
            {
                throw new ArgumentException("Published routine exceeds maximum allowed size (350 KB). Remove heavy attachments before publishing.");
            }

            string title = (JscJson.GetString(payload, "title", "") ?? JscJson.GetString(snapshot, "name", "") ?? "").Trim();
            if (string.IsNullOrWhiteSpace(title))
            {
                throw new ArgumentException("Routine title is required.");
            }
            if (title.Length > 80) title = title.Substring(0, 80);

            string description = (JscJson.GetString(payload, "description", "") ?? JscJson.GetString(snapshot, "description", "") ?? "").Trim();
            if (description.Length > 400) description = description.Substring(0, 400);

            string discipline = (JscJson.GetString(payload, "discipline", "fitness") ?? "fitness").Trim().ToLowerInvariant();
            if (discipline != "fitness" && discipline != "music" && discipline != "focus")
            {
                discipline = "fitness";
            }

            string difficulty = (JscJson.GetString(payload, "difficulty", "intermediate") ?? "intermediate").Trim().ToLowerInvariant();
            if (difficulty != "beginner" && difficulty != "intermediate" && difficulty != "advanced")
            {
                difficulty = "intermediate";
            }

            string sourceRoutineId = (JscJson.GetString(payload, "sourceRoutineId", "") ?? JscJson.GetString(snapshot, "id", "") ?? "").Trim();

            // Ensure author profile exists
            GetOrCreateProfile(user);

            lock (SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> all = LoadMap(_routinesFile);

                string existingKey = null;
                int userPublishedCount = 0;
                foreach (KeyValuePair<string, object> kv in all)
                {
                    Dictionary<string, object> r = kv.Value as Dictionary<string, object>;
                    if (r == null) continue;
                    if (!string.Equals(JscJson.GetString(r, "authorUserId", ""), user.Id, StringComparison.Ordinal)) continue;
                    if (!JscJson.GetBool(r, "hidden", false)) userPublishedCount++;
                    if (!string.IsNullOrEmpty(sourceRoutineId) && string.Equals(JscJson.GetString(r, "sourceRoutineId", ""), sourceRoutineId, StringComparison.Ordinal))
                    {
                        existingKey = kv.Key;
                    }
                }

                if (existingKey == null && userPublishedCount >= MaxPublishedPerUser)
                {
                    throw new ArgumentException("Maximum of 50 published routines reached. Unpublish an older routine first.");
                }

                string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                Dictionary<string, object> record;
                string comId;
                if (existingKey != null)
                {
                    comId = existingKey;
                    record = JscJson.GetDict(all, existingKey) ?? new Dictionary<string, object>();
                }
                else
                {
                    comId = "com_" + Guid.NewGuid().ToString("N").Substring(0, 12);
                    record = new Dictionary<string, object>();
                    record["id"] = comId;
                    record["createdAt"] = nowIso;
                    record["clonesCount"] = 0;
                    record["likedBy"] = new List<object>();
                    record["reportedBy"] = new List<object>();
                }

                record["id"] = comId;
                record["sourceRoutineId"] = sourceRoutineId;
                record["authorUserId"] = user.Id;
                record["title"] = title;
                record["description"] = description;
                record["discipline"] = discipline;
                record["category"] = (JscJson.GetString(payload, "category", discipline) ?? discipline).Trim().ToLowerInvariant();
                record["activity"] = (JscJson.GetString(payload, "activity", "") ?? "").Trim();
                record["difficulty"] = difficulty;
                record["tags"] = JscJson.GetList(payload, "tags") ?? new List<object>();
                record["toolsSummary"] = JscJson.GetList(payload, "toolsSummary") ?? new List<object>();
                record["durationSec"] = Math.Max(1, JscJson.GetInt(payload, "durationSec", 60));
                record["intervalCount"] = Math.Max(1, JscJson.GetInt(payload, "intervalCount", 1));
                record["sectionCount"] = Math.Max(0, JscJson.GetInt(payload, "sectionCount", 0));
                record["snapshot"] = snapshot;
                record["hidden"] = false;
                record["updatedAt"] = nowIso;

                all[comId] = record;
                WriteAtomic(_routinesFile, JscJson.Serialize(all));

                return BuildRoutineListItem(record, profiles, user.Id, false);
            }
        }

        public bool UnpublishRoutine(string userId, string communityId, string sourceRoutineId)
        {
            if (string.IsNullOrEmpty(userId)) return false;

            lock (SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_routinesFile);
                string keyToRemove = null;

                if (!string.IsNullOrWhiteSpace(communityId) && all.ContainsKey(communityId))
                {
                    Dictionary<string, object> r = JscJson.GetDict(all, communityId);
                    if (r != null && string.Equals(JscJson.GetString(r, "authorUserId", ""), userId, StringComparison.Ordinal))
                    {
                        keyToRemove = communityId;
                    }
                    else if (r != null)
                    {
                        throw new UnauthorizedAccessException("Cannot unpublish another user's routine.");
                    }
                }
                else if (!string.IsNullOrWhiteSpace(sourceRoutineId))
                {
                    foreach (KeyValuePair<string, object> kv in all)
                    {
                        Dictionary<string, object> r = kv.Value as Dictionary<string, object>;
                        if (r == null) continue;
                        if (string.Equals(JscJson.GetString(r, "authorUserId", ""), userId, StringComparison.Ordinal) &&
                            string.Equals(JscJson.GetString(r, "sourceRoutineId", ""), sourceRoutineId, StringComparison.Ordinal))
                        {
                            keyToRemove = kv.Key;
                            break;
                        }
                    }
                }

                if (keyToRemove == null) return false;
                all.Remove(keyToRemove);
                WriteAtomic(_routinesFile, JscJson.Serialize(all));
                return true;
            }
        }

        public Dictionary<string, object> ToggleLike(string userId, string communityId)
        {
            if (string.IsNullOrEmpty(userId) || string.IsNullOrWhiteSpace(communityId))
            {
                throw new ArgumentException("Community routine ID is required.");
            }

            lock (SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_routinesFile);
                Dictionary<string, object> r = JscJson.GetDict(all, communityId);
                if (r == null || JscJson.GetBool(r, "hidden", false)) return null;

                List<string> likedBy = ReadStringList(r, "likedBy");
                bool liked;
                if (likedBy.Contains(userId))
                {
                    likedBy.Remove(userId);
                    liked = false;
                }
                else
                {
                    likedBy.Add(userId);
                    liked = true;
                }

                List<object> asObj = new List<object>();
                for (int i = 0; i < likedBy.Count; i++) asObj.Add(likedBy[i]);
                r["likedBy"] = asObj;
                r["likesCount"] = likedBy.Count;
                all[communityId] = r;
                WriteAtomic(_routinesFile, JscJson.Serialize(all));

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["liked"] = liked;
                res["likesCount"] = likedBy.Count;
                return res;
            }
        }

        public int IncrementClone(string communityId)
        {
            if (string.IsNullOrWhiteSpace(communityId)) return -1;
            lock (SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_routinesFile);
                Dictionary<string, object> r = JscJson.GetDict(all, communityId);
                if (r == null || JscJson.GetBool(r, "hidden", false)) return -1;

                int next = JscJson.GetInt(r, "clonesCount", 0) + 1;
                r["clonesCount"] = next;
                all[communityId] = r;
                WriteAtomic(_routinesFile, JscJson.Serialize(all));
                return next;
            }
        }

        public bool ReportRoutine(string userId, string communityId)
        {
            if (string.IsNullOrEmpty(userId) || string.IsNullOrWhiteSpace(communityId)) return false;
            lock (SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_routinesFile);
                Dictionary<string, object> r = JscJson.GetDict(all, communityId);
                if (r == null) return false;

                List<string> reportedBy = ReadStringList(r, "reportedBy");
                if (!reportedBy.Contains(userId))
                {
                    reportedBy.Add(userId);
                }

                List<object> asObj = new List<object>();
                for (int i = 0; i < reportedBy.Count; i++) asObj.Add(reportedBy[i]);
                r["reportedBy"] = asObj;
                if (reportedBy.Count >= AutoHideReportThreshold)
                {
                    r["hidden"] = true;
                }
                all[communityId] = r;
                WriteAtomic(_routinesFile, JscJson.Serialize(all));
                return true;
            }
        }
    }
}
