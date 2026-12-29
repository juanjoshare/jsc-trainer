using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace JSCTrainer.Backend
{
    public class JscSocialFriendsStore
    {
        private readonly string _appDataDir;
        private readonly string _socialDir;
        private readonly string _profilesFile;
        private readonly string _friendshipsFile;
        private readonly string _directSharesFile;
        private readonly string _kudosFile;
        private readonly string _emailIndexFile;

        private const int MaxFriendsPerUser = 200;
        private const int MaxInboxItemsPerUser = 100;
        private const int MaxDirectSnapshotChars = 350000;

        public JscSocialFriendsStore(string appDataDir)
        {
            _appDataDir = appDataDir;
            _socialDir = Path.Combine(Path.Combine(appDataDir, "v2"), "social");
            _profilesFile = Path.Combine(_socialDir, "profiles.json");
            _friendshipsFile = Path.Combine(_socialDir, "friendships.json");
            _directSharesFile = Path.Combine(_socialDir, "direct_shares.json");
            _kudosFile = Path.Combine(_socialDir, "kudos.json");
            _emailIndexFile = Path.Combine(_socialDir, "email_index.json");
            if (!Directory.Exists(_socialDir))
            {
                Directory.CreateDirectory(_socialDir);
            }
        }

        private static void WriteAtomic(string filePath, string content)
        {
            JscSocialStore.WriteAtomic(filePath, content);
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

        private static Dictionary<string, object> MiniProfile(Dictionary<string, object> p, string fallbackUserId)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            if (p == null)
            {
                d["userId"] = fallbackUserId ?? "";
                d["handle"] = "athlete";
                d["displayName"] = "Athlete";
                d["pictureUrl"] = "";
                d["focusProfile"] = "all";
                d["showStatsToFriends"] = true;
                d["allowFriendRequests"] = true;
                return d;
            }
            Dictionary<string, object> priv = JscJson.GetDict(p, "privacy");
            d["userId"] = JscJson.GetString(p, "userId", fallbackUserId ?? "");
            d["handle"] = JscJson.GetString(p, "handle", "athlete");
            d["displayName"] = JscJson.GetString(p, "displayName", "Athlete");
            d["pictureUrl"] = JscJson.GetString(p, "pictureUrl", "");
            d["focusProfile"] = JscJson.GetString(p, "focusProfile", "all");
            d["showStatsToFriends"] = JscJson.GetBool(priv, "showStatsToFriends", true);
            d["allowFriendRequests"] = JscJson.GetBool(priv, "allowFriendRequests", true);
            return d;
        }

        private static List<Dictionary<string, object>> LoadUserSessions(IDataStore dataStore, string userId)
        {
            List<Dictionary<string, object>> res = new List<Dictionary<string, object>>();
            if (dataStore == null || string.IsNullOrEmpty(userId)) return res;
            try
            {
                object raw = dataStore.GetCollection(userId, "sessions");
                object[] arr = raw as object[];
                List<object> list = arr != null ? new List<object>(arr) : (raw as List<object>);
                if (list == null) return res;
                for (int i = 0; i < list.Count; i++)
                {
                    Dictionary<string, object> s = list[i] as Dictionary<string, object>;
                    if (s == null) continue;
                    if (!string.IsNullOrEmpty(JscJson.GetString(s, "deletedAt", ""))) continue;
                    res.Add(s);
                }
            }
            catch
            {
                // ignore read errors
            }
            return res;
        }

        private static DateTime? TryParseUtcDate(string iso)
        {
            if (string.IsNullOrWhiteSpace(iso)) return null;
            DateTime dt;
            if (DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out dt))
            {
                return dt;
            }
            return null;
        }

        private static DateTime GetStartOfWeekUtc(DateTime utcNow)
        {
            DateTime d = new DateTime(utcNow.Year, utcNow.Month, utcNow.Day, 0, 0, 0, DateTimeKind.Utc);
            int dow = (int)d.DayOfWeek;
            int daysFromMon = dow == 0 ? 6 : (dow - 1);
            return d.AddDays(-daysFromMon);
        }

        public static Dictionary<string, object> ComputeDetailedUserStats(IDataStore dataStore, string userId)
        {
            List<Dictionary<string, object>> sessions = LoadUserSessions(dataStore, userId);
            DateTime utcNow = DateTime.UtcNow;
            DateTime weekStart = GetStartOfWeekUtc(utcNow);

            int totalSessions = sessions.Count;
            int totalDurationSec = 0;
            int weekSessions = 0;
            int weekDurationSec = 0;
            int bestBpm = 0;
            int stopwatchSessions = 0;
            HashSet<string> uniqueDayKeys = new HashSet<string>();

            for (int i = 0; i < sessions.Count; i++)
            {
                Dictionary<string, object> s = sessions[i];
                int dur = Math.Max(0, JscJson.GetInt(s, "totalDurationSec", 0));
                totalDurationSec += dur;

                if (string.Equals(JscJson.GetString(s, "sessionType", ""), "stopwatch", StringComparison.OrdinalIgnoreCase))
                {
                    stopwatchSessions++;
                }

                Dictionary<string, object> perf = JscJson.GetDict(s, "performance");
                Dictionary<string, object> bpmSum = JscJson.GetDict(perf, "bpmSummary");
                int maxBpm = JscJson.GetInt(bpmSum, "maxBpm", 0);
                if (maxBpm > bestBpm) bestBpm = maxBpm;

                DateTime? completed = TryParseUtcDate(JscJson.GetString(s, "completedAt", ""));
                if (completed.HasValue)
                {
                    DateTime c = completed.Value;
                    uniqueDayKeys.Add(c.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
                    if (c >= weekStart)
                    {
                        weekSessions++;
                        weekDurationSec += dur;
                    }
                }
            }

            List<string> sortedDays = new List<string>(uniqueDayKeys);
            sortedDays.Sort(StringComparer.Ordinal);

            int bestStreak = 0;
            int running = 0;
            DateTime? prevDate = null;
            for (int i = 0; i < sortedDays.Count; i++)
            {
                DateTime cur = DateTime.ParseExact(sortedDays[i], "yyyy-MM-dd", CultureInfo.InvariantCulture);
                if (prevDate.HasValue && (cur - prevDate.Value).Days == 1)
                {
                    running++;
                }
                else
                {
                    running = 1;
                }
                if (running > bestStreak) bestStreak = running;
                prevDate = cur;
            }

            int currentStreak = 0;
            if (sortedDays.Count > 0)
            {
                string todayKey = utcNow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                string yestKey = utcNow.AddDays(-1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                string lastKey = sortedDays[sortedDays.Count - 1];
                if (lastKey == todayKey || lastKey == yestKey)
                {
                    currentStreak = 1;
                    for (int i = sortedDays.Count - 2; i >= 0; i--)
                    {
                        DateTime dNext = DateTime.ParseExact(sortedDays[i + 1], "yyyy-MM-dd", CultureInfo.InvariantCulture);
                        DateTime dPrev = DateTime.ParseExact(sortedDays[i], "yyyy-MM-dd", CultureInfo.InvariantCulture);
                        if ((dNext - dPrev).Days == 1) currentStreak++;
                        else break;
                    }
                }
            }

            // Recent 5 sessions (sanitized for friends)
            sessions.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                return string.Compare(JscJson.GetString(b, "completedAt", ""), JscJson.GetString(a, "completedAt", ""), StringComparison.Ordinal);
            });
            List<Dictionary<string, object>> recent = new List<Dictionary<string, object>>();
            for (int i = 0; i < Math.Min(5, sessions.Count); i++)
            {
                Dictionary<string, object> s = sessions[i];
                Dictionary<string, object> perf = JscJson.GetDict(s, "performance");
                Dictionary<string, object> bpmSum = JscJson.GetDict(perf, "bpmSummary");
                Dictionary<string, object> repSum = JscJson.GetDict(perf, "repSummary");
                Dictionary<string, object> rItem = new Dictionary<string, object>();
                rItem["id"] = JscJson.GetString(s, "id", "");
                rItem["routineName"] = JscJson.GetString(s, "routineName", "Session");
                rItem["activity"] = JscJson.GetString(s, "activity", "");
                rItem["sessionType"] = JscJson.GetString(s, "sessionType", "routine");
                rItem["totalDurationSec"] = JscJson.GetInt(s, "totalDurationSec", 0);
                rItem["overtimeTotalSec"] = JscJson.GetInt(s, "overtimeTotalSec", 0);
                rItem["maxBpm"] = JscJson.GetInt(bpmSum, "maxBpm", 0);
                rItem["totalReps"] = JscJson.GetInt(repSum, "totalReps", 0);
                rItem["completedAt"] = JscJson.GetString(s, "completedAt", "");
                recent.Add(rItem);
            }

            Dictionary<string, object> stats = new Dictionary<string, object>();
            stats["totalSessions"] = totalSessions;
            stats["totalMinutes"] = (int)Math.Round(totalDurationSec / 60.0);
            stats["weekSessions"] = weekSessions;
            stats["weekMinutes"] = (int)Math.Round(weekDurationSec / 60.0);
            stats["currentStreak"] = currentStreak;
            stats["bestStreak"] = bestStreak;
            stats["bestBpm"] = bestBpm;
            stats["stopwatchSessions"] = stopwatchSessions;
            stats["recentSessions"] = recent;
            return stats;
        }

        public Dictionary<string, object> GetFriendshipBetween(string userA, string userB)
        {
            if (string.IsNullOrEmpty(userA) || string.IsNullOrEmpty(userB) || userA == userB) return null;
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_friendshipsFile);
                foreach (KeyValuePair<string, object> kv in all)
                {
                    Dictionary<string, object> f = kv.Value as Dictionary<string, object>;
                    if (f == null) continue;
                    string req = JscJson.GetString(f, "requesterUserId", "");
                    string rec = JscJson.GetString(f, "recipientUserId", "");
                    if ((req == userA && rec == userB) || (req == userB && rec == userA))
                    {
                        return f;
                    }
                }
            }
            return null;
        }

        public HashSet<string> GetAcceptedFriendIds(string userId)
        {
            HashSet<string> ids = new HashSet<string>(StringComparer.Ordinal);
            if (string.IsNullOrEmpty(userId)) return ids;
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_friendshipsFile);
                foreach (KeyValuePair<string, object> kv in all)
                {
                    Dictionary<string, object> f = kv.Value as Dictionary<string, object>;
                    if (f == null) continue;
                    if (!string.Equals(JscJson.GetString(f, "status", ""), "accepted", StringComparison.OrdinalIgnoreCase)) continue;
                    string req = JscJson.GetString(f, "requesterUserId", "");
                    string rec = JscJson.GetString(f, "recipientUserId", "");
                    if (req == userId && !string.IsNullOrEmpty(rec)) ids.Add(rec);
                    else if (rec == userId && !string.IsNullOrEmpty(req)) ids.Add(req);
                }
            }
            return ids;
        }

        public Dictionary<string, object> GetOverviewCounts(string userId)
        {
            int pendingRequests = 0;
            int unreadInbox = 0;
            int friendsCount = 0;

            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> allF = LoadMap(_friendshipsFile);
                foreach (KeyValuePair<string, object> kv in allF)
                {
                    Dictionary<string, object> f = kv.Value as Dictionary<string, object>;
                    if (f == null) continue;
                    string status = JscJson.GetString(f, "status", "");
                    string req = JscJson.GetString(f, "requesterUserId", "");
                    string rec = JscJson.GetString(f, "recipientUserId", "");
                    if (status == "accepted" && (req == userId || rec == userId)) friendsCount++;
                    else if (status == "pending" && rec == userId) pendingRequests++;
                }

                Dictionary<string, object> allShares = LoadMap(_directSharesFile);
                foreach (KeyValuePair<string, object> kv in allShares)
                {
                    Dictionary<string, object> s = kv.Value as Dictionary<string, object>;
                    if (s == null) continue;
                    if (JscJson.GetString(s, "toUserId", "") == userId && JscJson.GetString(s, "status", "") == "unread")
                    {
                        unreadInbox++;
                    }
                }
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["friendsCount"] = friendsCount;
            res["pendingRequests"] = pendingRequests;
            res["unreadInbox"] = unreadInbox;
            res["totalAlerts"] = pendingRequests + unreadInbox;
            return res;
        }

        public Dictionary<string, object> ListFriendsAndRequests(string userId)
        {
            List<Dictionary<string, object>> accepted = new List<Dictionary<string, object>>();
            List<Dictionary<string, object>> incoming = new List<Dictionary<string, object>>();
            List<Dictionary<string, object>> outgoing = new List<Dictionary<string, object>>();

            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> allF = LoadMap(_friendshipsFile);

                foreach (KeyValuePair<string, object> kv in allF)
                {
                    Dictionary<string, object> f = kv.Value as Dictionary<string, object>;
                    if (f == null) continue;
                    string id = JscJson.GetString(f, "id", kv.Key);
                    string status = JscJson.GetString(f, "status", "");
                    string req = JscJson.GetString(f, "requesterUserId", "");
                    string rec = JscJson.GetString(f, "recipientUserId", "");

                    if (req != userId && rec != userId) continue;
                    string otherId = req == userId ? rec : req;
                    Dictionary<string, object> entry = MiniProfile(JscJson.GetDict(profiles, otherId), otherId);
                    entry["friendshipId"] = id;
                    entry["status"] = status;
                    entry["createdAt"] = JscJson.GetString(f, "createdAt", "");

                    if (status == "accepted") accepted.Add(entry);
                    else if (status == "pending" && rec == userId) incoming.Add(entry);
                    else if (status == "pending" && req == userId) outgoing.Add(entry);
                }
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["friends"] = accepted;
            res["incoming"] = incoming;
            res["outgoing"] = outgoing;
            return res;
        }

        public List<Dictionary<string, object>> SearchUsers(string viewerUserId, string query)
        {
            string cleanQ = (query ?? "").Trim().ToLowerInvariant();
            if (cleanQ.StartsWith("@")) cleanQ = cleanQ.Substring(1);
            List<Dictionary<string, object>> results = new List<Dictionary<string, object>>();
            if (cleanQ.Length < 2) return results;

            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> allF = LoadMap(_friendshipsFile);

                foreach (KeyValuePair<string, object> kv in profiles)
                {
                    if (kv.Key == viewerUserId) continue;
                    Dictionary<string, object> p = kv.Value as Dictionary<string, object>;
                    if (p == null) continue;

                    string handle = JscJson.GetString(p, "handle", "").ToLowerInvariant();
                    string name = JscJson.GetString(p, "displayName", "").ToLowerInvariant();
                    if (!handle.Contains(cleanQ) && !name.Contains(cleanQ)) continue;

                    Dictionary<string, object> item = MiniProfile(p, kv.Key);
                    string rel = "none";
                    string fId = "";
                    foreach (KeyValuePair<string, object> fk in allF)
                    {
                        Dictionary<string, object> f = fk.Value as Dictionary<string, object>;
                        if (f == null) continue;
                        string req = JscJson.GetString(f, "requesterUserId", "");
                        string rec = JscJson.GetString(f, "recipientUserId", "");
                        if ((req == viewerUserId && rec == kv.Key) || (req == kv.Key && rec == viewerUserId))
                        {
                            fId = JscJson.GetString(f, "id", fk.Key);
                            string st = JscJson.GetString(f, "status", "");
                            if (st == "accepted") rel = "accepted";
                            else rel = req == viewerUserId ? "pending_sent" : "pending_received";
                            break;
                        }
                    }
                    item["friendshipStatus"] = rel;
                    item["friendshipId"] = fId;
                    results.Add(item);
                    if (results.Count >= 15) break;
                }
            }
            return results;
        }

        private string ComputeEmailHash(string rawEmail)
        {
            string cleanEmail = (rawEmail ?? "").Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(cleanEmail)) return "";
            string secret = JscConfig.GetAuthSecret(_appDataDir);
            using (HMACSHA256 hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret)))
            {
                byte[] hash = hmac.ComputeHash(Encoding.UTF8.GetBytes("email:" + cleanEmail));
                StringBuilder sb = new StringBuilder(hash.Length * 2);
                for (int i = 0; i < hash.Length; i++) sb.Append(hash[i].ToString("x2", CultureInfo.InvariantCulture));
                return sb.ToString();
            }
        }

        public void IndexUserEmail(string userId, string email)
        {
            if (string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(email)) return;
            string hash = ComputeEmailHash(email);
            if (string.IsNullOrEmpty(hash)) return;
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> idx = LoadMap(_emailIndexFile);
                idx[hash] = userId;
                WriteAtomic(_emailIndexFile, JscJson.Serialize(idx));
            }
        }

        private string FindUserIdByEmail(string email)
        {
            string hash = ComputeEmailHash(email);
            if (string.IsNullOrEmpty(hash)) return null;

            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> idx;
                if (!File.Exists(_emailIndexFile))
                {
                    // One-time lazy backfill from existing user records -> O(1) lookups thereafter
                    idx = new Dictionary<string, object>();
                    string usersDir = Path.Combine(Path.Combine(_appDataDir, "v2"), "users");
                    if (Directory.Exists(usersDir))
                    {
                        string[] dirs = Directory.GetDirectories(usersDir);
                        for (int i = 0; i < dirs.Length; i++)
                        {
                            string uf = Path.Combine(dirs[i], "user.json");
                            if (!File.Exists(uf)) continue;
                            try
                            {
                                Dictionary<string, object> raw = JscJson.DeserializeObject(File.ReadAllText(uf, Encoding.UTF8));
                                string uEmail = JscJson.GetString(raw, "email", "");
                                string uid = JscJson.GetString(raw, "id", "");
                                if (!string.IsNullOrWhiteSpace(uEmail) && !string.IsNullOrWhiteSpace(uid))
                                {
                                    idx[ComputeEmailHash(uEmail)] = uid;
                                }
                            }
                            catch { }
                        }
                    }
                    WriteAtomic(_emailIndexFile, JscJson.Serialize(idx));
                }
                else
                {
                    idx = LoadMap(_emailIndexFile);
                }

                string found = JscJson.GetString(idx, hash, "");
                return string.IsNullOrEmpty(found) ? null : found;
            }
        }

        public Dictionary<string, object> SendFriendRequest(UserRecord sender, string rawHandle, string rawEmail)
        {
            if (sender == null || string.IsNullOrEmpty(sender.Id))
            {
                throw new ArgumentException("Authenticated user is required.");
            }

            JscSocialStore profileStore = new JscSocialStore(_appDataDir);
            profileStore.GetOrCreateProfile(sender);

            string targetUserId = null;
            string cleanHandle = (rawHandle ?? "").Trim().ToLowerInvariant();
            if (cleanHandle.StartsWith("@")) cleanHandle = cleanHandle.Substring(1);
            bool byEmail = string.IsNullOrEmpty(cleanHandle) && !string.IsNullOrWhiteSpace(rawEmail);

            if (byEmail)
            {
                targetUserId = FindUserIdByEmail(rawEmail);
                if (string.IsNullOrEmpty(targetUserId))
                {
                    Dictionary<string, object> notRegistered = new Dictionary<string, object>();
                    notRegistered["matchedAccount"] = false;
                    notRegistered["status"] = "external_invite_needed";
                    return notRegistered;
                }
            }

            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> targetProfile = null;

                if (!string.IsNullOrEmpty(targetUserId))
                {
                    targetProfile = JscJson.GetDict(profiles, targetUserId);
                }
                else if (!string.IsNullOrEmpty(cleanHandle))
                {
                    foreach (KeyValuePair<string, object> kv in profiles)
                    {
                        Dictionary<string, object> p = kv.Value as Dictionary<string, object>;
                        if (p == null) continue;
                        if (string.Equals(JscJson.GetString(p, "handle", ""), cleanHandle, StringComparison.OrdinalIgnoreCase))
                        {
                            targetUserId = kv.Key;
                            targetProfile = p;
                            break;
                        }
                    }
                }

                if (string.IsNullOrEmpty(targetUserId))
                {
                    throw new ArgumentException("User not found.");
                }
                if (targetUserId == sender.Id)
                {
                    throw new ArgumentException("You cannot add yourself as a friend.");
                }

                Dictionary<string, object> priv = targetProfile != null ? JscJson.GetDict(targetProfile, "privacy") : null;
                if (priv != null && !JscJson.GetBool(priv, "allowFriendRequests", true))
                {
                    if (byEmail)
                    {
                        // Do not reveal account existence when user opted out of friend requests
                        Dictionary<string, object> hidden = new Dictionary<string, object>();
                        hidden["matchedAccount"] = false;
                        hidden["status"] = "external_invite_needed";
                        return hidden;
                    }
                    throw new ArgumentException("This user is not accepting friend requests right now.");
                }

                Dictionary<string, object> allF = LoadMap(_friendshipsFile);
                int senderCount = 0;
                foreach (KeyValuePair<string, object> kv in allF)
                {
                    Dictionary<string, object> f = kv.Value as Dictionary<string, object>;
                    if (f == null) continue;
                    string req = JscJson.GetString(f, "requesterUserId", "");
                    string rec = JscJson.GetString(f, "recipientUserId", "");
                    string st = JscJson.GetString(f, "status", "");

                    if (st == "accepted" && (req == sender.Id || rec == sender.Id)) senderCount++;

                    if ((req == sender.Id && rec == targetUserId) || (req == targetUserId && rec == sender.Id))
                    {
                        if (st == "accepted")
                        {
                            Dictionary<string, object> already = new Dictionary<string, object>();
                            already["matchedAccount"] = true;
                            already["status"] = "accepted";
                            already["friendshipId"] = JscJson.GetString(f, "id", kv.Key);
                            return already;
                        }
                        if (req == targetUserId && rec == sender.Id)
                        {
                            // Mutual request -> auto-accept!
                            f["status"] = "accepted";
                            f["updatedAt"] = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                            allF[kv.Key] = f;
                            WriteAtomic(_friendshipsFile, JscJson.Serialize(allF));
                            Dictionary<string, object> autoAccepted = new Dictionary<string, object>();
                            autoAccepted["matchedAccount"] = true;
                            autoAccepted["status"] = "accepted";
                            autoAccepted["friendshipId"] = JscJson.GetString(f, "id", kv.Key);
                            return autoAccepted;
                        }
                        Dictionary<string, object> alreadySent = new Dictionary<string, object>();
                        alreadySent["matchedAccount"] = true;
                        alreadySent["status"] = "pending_sent";
                        alreadySent["friendshipId"] = JscJson.GetString(f, "id", kv.Key);
                        return alreadySent;
                    }
                }

                if (senderCount >= MaxFriendsPerUser)
                {
                    throw new ArgumentException("Maximum friend limit reached.");
                }

                string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                string fid = "fr_" + Guid.NewGuid().ToString("N").Substring(0, 12);
                Dictionary<string, object> recObj = new Dictionary<string, object>();
                recObj["id"] = fid;
                recObj["requesterUserId"] = sender.Id;
                recObj["recipientUserId"] = targetUserId;
                recObj["status"] = "pending";
                recObj["createdAt"] = nowIso;
                recObj["updatedAt"] = nowIso;
                allF[fid] = recObj;
                WriteAtomic(_friendshipsFile, JscJson.Serialize(allF));

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["matchedAccount"] = true;
                res["status"] = "pending_sent";
                res["friendshipId"] = fid;
                // Do not leak targetHandle when matched by email (anti-enumeration)
                if (!byEmail)
                {
                    res["targetHandle"] = targetProfile != null ? JscJson.GetString(targetProfile, "handle", "") : "";
                }
                return res;
            }
        }

        public Dictionary<string, object> RespondFriendRequest(string userId, string friendshipId, string decision)
        {
            if (string.IsNullOrEmpty(userId) || string.IsNullOrWhiteSpace(friendshipId))
            {
                throw new ArgumentException("Friendship ID is required.");
            }
            string dec = (decision ?? "").Trim().ToLowerInvariant();
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> allF = LoadMap(_friendshipsFile);
                Dictionary<string, object> f = JscJson.GetDict(allF, friendshipId);
                if (f == null) return null;

                string rec = JscJson.GetString(f, "recipientUserId", "");
                if (rec != userId)
                {
                    throw new UnauthorizedAccessException("Only the recipient can respond to this request.");
                }

                if (dec == "accept")
                {
                    f["status"] = "accepted";
                    f["updatedAt"] = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                    allF[friendshipId] = f;
                    WriteAtomic(_friendshipsFile, JscJson.Serialize(allF));
                    Dictionary<string, object> ok = new Dictionary<string, object>();
                    ok["status"] = "accepted";
                    ok["friendshipId"] = friendshipId;
                    return ok;
                }
                else
                {
                    allF.Remove(friendshipId);
                    WriteAtomic(_friendshipsFile, JscJson.Serialize(allF));
                    Dictionary<string, object> declined = new Dictionary<string, object>();
                    declined["status"] = "declined";
                    declined["friendshipId"] = friendshipId;
                    return declined;
                }
            }
        }

        public bool RemoveFriendship(string userId, string friendshipId)
        {
            if (string.IsNullOrEmpty(userId) || string.IsNullOrWhiteSpace(friendshipId)) return false;
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> allF = LoadMap(_friendshipsFile);
                Dictionary<string, object> f = JscJson.GetDict(allF, friendshipId);
                if (f == null) return false;
                string req = JscJson.GetString(f, "requesterUserId", "");
                string rec = JscJson.GetString(f, "recipientUserId", "");
                if (req != userId && rec != userId)
                {
                    throw new UnauthorizedAccessException("Cannot remove another user's friendship.");
                }
                allF.Remove(friendshipId);
                WriteAtomic(_friendshipsFile, JscJson.Serialize(allF));
                return true;
            }
        }

        public List<Dictionary<string, object>> BuildFriendsFeed(string viewerUserId, IDataStore dataStore)
        {
            HashSet<string> friendIds = GetAcceptedFriendIds(viewerUserId);
            List<string> participantIds = new List<string>(friendIds);
            participantIds.Add(viewerUserId);

            Dictionary<string, object> profiles;
            Dictionary<string, object> kudosMap;
            lock (JscSocialStore.SharedSocialLock)
            {
                profiles = LoadMap(_profilesFile);
                kudosMap = LoadMap(_kudosFile);
            }

            DateTime cutoffUtc = DateTime.UtcNow.AddDays(-14);
            List<Dictionary<string, object>> feed = new List<Dictionary<string, object>>();

            for (int u = 0; u < participantIds.Count; u++)
            {
                string uid = participantIds[u];
                bool isMe = uid == viewerUserId;
                Dictionary<string, object> p = JscJson.GetDict(profiles, uid);
                Dictionary<string, object> priv = p != null ? JscJson.GetDict(p, "privacy") : null;
                // Fail-closed: if a friend's profile cannot be verified, do not leak their sessions
                if (!isMe && (p == null || (priv != null && !JscJson.GetBool(priv, "showStatsToFriends", true))))
                {
                    continue;
                }

                Dictionary<string, object> author = MiniProfile(p, uid);
                List<Dictionary<string, object>> sessions = LoadUserSessions(dataStore, uid);

                for (int i = 0; i < sessions.Count; i++)
                {
                    Dictionary<string, object> s = sessions[i];
                    DateTime? completed = TryParseUtcDate(JscJson.GetString(s, "completedAt", ""));
                    if (!completed.HasValue || completed.Value < cutoffUtc) continue;

                    string sid = JscJson.GetString(s, "id", "");
                    if (string.IsNullOrEmpty(sid)) continue;
                    string kudosKey = uid + ":" + sid;
                    List<string> kudosUsers = ReadStringList(kudosMap, kudosKey);

                    Dictionary<string, object> perf = JscJson.GetDict(s, "performance");
                    Dictionary<string, object> bpmSum = JscJson.GetDict(perf, "bpmSummary");
                    Dictionary<string, object> repSum = JscJson.GetDict(perf, "repSummary");

                    Dictionary<string, object> item = new Dictionary<string, object>();
                    item["key"] = kudosKey;
                    item["ownerUserId"] = uid;
                    item["sessionId"] = sid;
                    item["isMe"] = isMe;
                    item["authorHandle"] = author["handle"];
                    item["authorName"] = author["displayName"];
                    item["authorPicture"] = author["pictureUrl"];
                    item["routineName"] = JscJson.GetString(s, "routineName", "Session");
                    item["activity"] = JscJson.GetString(s, "activity", "");
                    item["sessionType"] = JscJson.GetString(s, "sessionType", "routine");
                    item["totalDurationSec"] = JscJson.GetInt(s, "totalDurationSec", 0);
                    item["overtimeTotalSec"] = JscJson.GetInt(s, "overtimeTotalSec", 0);
                    item["maxBpm"] = JscJson.GetInt(bpmSum, "maxBpm", 0);
                    item["totalReps"] = JscJson.GetInt(repSum, "totalReps", 0);
                    item["completedAt"] = JscJson.GetString(s, "completedAt", "");
                    item["kudosCount"] = kudosUsers.Count;
                    item["kudosByMe"] = kudosUsers.Contains(viewerUserId);
                    feed.Add(item);
                }
            }

            feed.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                return string.Compare(JscJson.GetString(b, "completedAt", ""), JscJson.GetString(a, "completedAt", ""), StringComparison.Ordinal);
            });

            if (feed.Count > 40) feed = feed.GetRange(0, 40);
            return feed;
        }

        public Dictionary<string, object> ToggleKudos(string viewerUserId, string ownerUserId, string sessionId)
        {
            if (string.IsNullOrEmpty(viewerUserId) || string.IsNullOrEmpty(ownerUserId) || string.IsNullOrEmpty(sessionId))
            {
                throw new ArgumentException("Session owner and session ID are required.");
            }
            if (ownerUserId != viewerUserId)
            {
                HashSet<string> friends = GetAcceptedFriendIds(viewerUserId);
                if (!friends.Contains(ownerUserId))
                {
                    throw new UnauthorizedAccessException("Kudos are only available between accepted friends.");
                }
            }

            string kudosKey = ownerUserId + ":" + sessionId;
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> map = LoadMap(_kudosFile);
                List<string> list = ReadStringList(map, kudosKey);
                bool given;
                if (list.Contains(viewerUserId))
                {
                    list.Remove(viewerUserId);
                    given = false;
                }
                else
                {
                    list.Add(viewerUserId);
                    given = true;
                }

                List<object> asObj = new List<object>();
                for (int i = 0; i < list.Count; i++) asObj.Add(list[i]);
                map[kudosKey] = asObj;
                WriteAtomic(_kudosFile, JscJson.Serialize(map));

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["kudosByMe"] = given;
                res["kudosCount"] = list.Count;
                return res;
            }
        }

        public List<Dictionary<string, object>> BuildWeeklyLeaderboard(string viewerUserId, IDataStore dataStore)
        {
            HashSet<string> friendIds = GetAcceptedFriendIds(viewerUserId);
            List<string> participantIds = new List<string>(friendIds);
            participantIds.Add(viewerUserId);

            Dictionary<string, object> profiles;
            lock (JscSocialStore.SharedSocialLock)
            {
                profiles = LoadMap(_profilesFile);
            }

            List<Dictionary<string, object>> rows = new List<Dictionary<string, object>>();
            for (int i = 0; i < participantIds.Count; i++)
            {
                string uid = participantIds[i];
                bool isMe = uid == viewerUserId;
                Dictionary<string, object> p = JscJson.GetDict(profiles, uid);
                Dictionary<string, object> priv = p != null ? JscJson.GetDict(p, "privacy") : null;
                // Fail-closed: if a friend's profile cannot be verified, do not leak their sessions
                if (!isMe && (p == null || (priv != null && !JscJson.GetBool(priv, "showStatsToFriends", true))))
                {
                    continue;
                }

                Dictionary<string, object> author = MiniProfile(p, uid);
                Dictionary<string, object> stats = ComputeDetailedUserStats(dataStore, uid);

                Dictionary<string, object> row = new Dictionary<string, object>();
                row["userId"] = uid;
                row["isMe"] = isMe;
                row["handle"] = author["handle"];
                row["displayName"] = author["displayName"];
                row["pictureUrl"] = author["pictureUrl"];
                row["weekMinutes"] = stats["weekMinutes"];
                row["weekSessions"] = stats["weekSessions"];
                row["currentStreak"] = stats["currentStreak"];
                row["totalSessions"] = stats["totalSessions"];
                rows.Add(row);
            }

            rows.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                int cmp = JscJson.GetInt(b, "weekMinutes", 0).CompareTo(JscJson.GetInt(a, "weekMinutes", 0));
                if (cmp != 0) return cmp;
                return JscJson.GetInt(b, "weekSessions", 0).CompareTo(JscJson.GetInt(a, "weekSessions", 0));
            });

            return rows;
        }

        public Dictionary<string, object> SendRoutineToFriend(UserRecord sender, Dictionary<string, object> req)
        {
            if (sender == null || string.IsNullOrEmpty(sender.Id))
            {
                throw new ArgumentException("Authenticated user is required.");
            }
            string toUserId = JscJson.GetString(req, "toUserId", "");
            if (string.IsNullOrWhiteSpace(toUserId))
            {
                throw new ArgumentException("Recipient friend is required.");
            }
            HashSet<string> friends = GetAcceptedFriendIds(sender.Id);
            if (!friends.Contains(toUserId))
            {
                throw new UnauthorizedAccessException("You can only send routines directly to accepted friends.");
            }

            Dictionary<string, object> snapshot = JscJson.GetDict(req, "snapshot");
            if (snapshot == null)
            {
                throw new ArgumentException("Routine snapshot is required.");
            }
            // Server-side sanitization strips images/attachments and unsafe link schemes
            JscSocialStore.SanitizeRoutineSnapshot(snapshot);

            string serialized = JscJson.Serialize(snapshot);
            if (serialized.Length > MaxDirectSnapshotChars)
            {
                throw new ArgumentException("Routine exceeds maximum share size (350 KB).");
            }

            string title = (JscJson.GetString(req, "title", "") ?? JscJson.GetString(snapshot, "name", "Routine") ?? "Routine").Trim();
            if (title.Length > 80) title = title.Substring(0, 80);
            string message = (JscJson.GetString(req, "message", "") ?? "").Trim();
            if (message.Length > 200) message = message.Substring(0, 200);

            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_directSharesFile);
                string shareId = "dm_" + Guid.NewGuid().ToString("N").Substring(0, 12);
                string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);

                Dictionary<string, object> record = new Dictionary<string, object>();
                record["id"] = shareId;
                record["fromUserId"] = sender.Id;
                record["toUserId"] = toUserId;
                record["title"] = title;
                record["message"] = message;
                record["discipline"] = JscJson.GetString(req, "discipline", "fitness");
                record["durationSec"] = Math.Max(1, JscJson.GetInt(req, "durationSec", 60));
                record["intervalCount"] = Math.Max(1, JscJson.GetInt(req, "intervalCount", 1));
                record["toolsSummary"] = JscJson.GetList(req, "toolsSummary") ?? new List<object>();
                record["snapshot"] = snapshot;
                record["status"] = "unread";
                record["createdAt"] = nowIso;

                all[shareId] = record;
                // Trim oldest dismissed items for recipient if needed
                int recipientCount = 0;
                foreach (KeyValuePair<string, object> kv in all)
                {
                    Dictionary<string, object> d = kv.Value as Dictionary<string, object>;
                    if (d != null && JscJson.GetString(d, "toUserId", "") == toUserId) recipientCount++;
                }
                if (recipientCount > MaxInboxItemsPerUser)
                {
                    // Remove oldest dismissed for recipient
                    string oldestKey = null;
                    string oldestAt = "9999";
                    foreach (KeyValuePair<string, object> kv in all)
                    {
                        Dictionary<string, object> d = kv.Value as Dictionary<string, object>;
                        if (d != null && JscJson.GetString(d, "toUserId", "") == toUserId && JscJson.GetString(d, "status", "") == "dismissed")
                        {
                            string at = JscJson.GetString(d, "createdAt", "");
                            if (string.Compare(at, oldestAt, StringComparison.Ordinal) < 0)
                            {
                                oldestAt = at;
                                oldestKey = kv.Key;
                            }
                        }
                    }
                    if (oldestKey != null) all.Remove(oldestKey);
                }

                WriteAtomic(_directSharesFile, JscJson.Serialize(all));

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["id"] = shareId;
                res["title"] = title;
                res["createdAt"] = nowIso;
                return res;
            }
        }

        public List<Dictionary<string, object>> GetInbox(string userId)
        {
            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> profiles = LoadMap(_profilesFile);
                Dictionary<string, object> all = LoadMap(_directSharesFile);
                foreach (KeyValuePair<string, object> kv in all)
                {
                    Dictionary<string, object> d = kv.Value as Dictionary<string, object>;
                    if (d == null) continue;
                    if (JscJson.GetString(d, "toUserId", "") != userId) continue;
                    if (JscJson.GetString(d, "status", "") == "dismissed") continue;

                    string fromId = JscJson.GetString(d, "fromUserId", "");
                    Dictionary<string, object> fromP = MiniProfile(JscJson.GetDict(profiles, fromId), fromId);

                    Dictionary<string, object> item = new Dictionary<string, object>();
                    item["id"] = JscJson.GetString(d, "id", kv.Key);
                    item["fromUserId"] = fromId;
                    item["fromHandle"] = fromP["handle"];
                    item["fromName"] = fromP["displayName"];
                    item["fromPicture"] = fromP["pictureUrl"];
                    item["title"] = JscJson.GetString(d, "title", "Routine");
                    item["message"] = JscJson.GetString(d, "message", "");
                    item["discipline"] = JscJson.GetString(d, "discipline", "fitness");
                    item["durationSec"] = JscJson.GetInt(d, "durationSec", 0);
                    item["intervalCount"] = JscJson.GetInt(d, "intervalCount", 0);
                    item["toolsSummary"] = JscJson.GetList(d, "toolsSummary") ?? new List<object>();
                    item["status"] = JscJson.GetString(d, "status", "unread");
                    item["createdAt"] = JscJson.GetString(d, "createdAt", "");
                    item["snapshot"] = JscJson.GetDict(d, "snapshot");
                    list.Add(item);
                }
            }
            list.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                return string.Compare(JscJson.GetString(b, "createdAt", ""), JscJson.GetString(a, "createdAt", ""), StringComparison.Ordinal);
            });
            return list;
        }

        public Dictionary<string, object> GetDirectShareDetail(string userId, string shareId)
        {
            if (string.IsNullOrEmpty(userId) || string.IsNullOrWhiteSpace(shareId)) return null;
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_directSharesFile);
                Dictionary<string, object> d = JscJson.GetDict(all, shareId);
                if (d == null) return null;
                if (JscJson.GetString(d, "toUserId", "") != userId && JscJson.GetString(d, "fromUserId", "") != userId)
                {
                    throw new UnauthorizedAccessException("Access denied to this direct routine.");
                }
                return d;
            }
        }

        public bool UpdateInboxStatus(string userId, string shareId, string status)
        {
            if (string.IsNullOrEmpty(userId) || string.IsNullOrWhiteSpace(shareId)) return false;
            string cleanStatus = (status ?? "").Trim().ToLowerInvariant();
            if (cleanStatus != "imported" && cleanStatus != "dismissed" && cleanStatus != "read")
            {
                throw new ArgumentException("Invalid inbox status.");
            }
            lock (JscSocialStore.SharedSocialLock)
            {
                Dictionary<string, object> all = LoadMap(_directSharesFile);
                Dictionary<string, object> d = JscJson.GetDict(all, shareId);
                if (d == null) return false;
                if (JscJson.GetString(d, "toUserId", "") != userId)
                {
                    throw new UnauthorizedAccessException("Cannot update another user's inbox item.");
                }
                d["status"] = cleanStatus;
                all[shareId] = d;
                WriteAtomic(_directSharesFile, JscJson.Serialize(all));
                return true;
            }
        }
    }
}
