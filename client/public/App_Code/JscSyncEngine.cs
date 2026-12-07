using System;
using System.Collections.Generic;
using System.Globalization;

namespace JSCTrainer.Backend
{
    public static class JscSyncEngine
    {
        public static SyncPayload ExecuteSync(IDataStore store, string userId, Dictionary<string, object> requestBody)
        {
            string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            List<SyncConflict> conflicts = new List<SyncConflict>();

            List<Dictionary<string, object>> serverRoutines = ToDictList(store.GetCollection(userId, "routines"));
            List<Dictionary<string, object>> serverTemplates = ToDictList(store.GetCollection(userId, "section_templates"));
            List<Dictionary<string, object>> serverSessions = ToDictList(store.GetCollection(userId, "sessions"));
            Dictionary<string, object> serverConfig = store.GetCollection(userId, "config") as Dictionary<string, object>;
            if (serverConfig == null) serverConfig = new Dictionary<string, object>();

            if (requestBody != null)
            {
                if (requestBody.ContainsKey("routines"))
                {
                    List<Dictionary<string, object>> clientRoutines = ToDictList(requestBody["routines"]);
                    serverRoutines = MergeEntityList(serverRoutines, clientRoutines, "routine", conflicts, nowIso);
                    store.SaveCollection(userId, "routines", serverRoutines);
                }

                if (requestBody.ContainsKey("sectionTemplates"))
                {
                    List<Dictionary<string, object>> clientTemplates = ToDictList(requestBody["sectionTemplates"]);
                    serverTemplates = MergeEntityList(serverTemplates, clientTemplates, "section_template", conflicts, nowIso);
                    store.SaveCollection(userId, "section_templates", serverTemplates);
                }

                if (requestBody.ContainsKey("sessions"))
                {
                    List<Dictionary<string, object>> clientSessions = ToDictList(requestBody["sessions"]);
                    serverSessions = MergeEntityList(serverSessions, clientSessions, "session", conflicts, nowIso);
                    store.SaveCollection(userId, "sessions", serverSessions);
                }

                Dictionary<string, object> clientConfig = JscJson.GetDict(requestBody, "config");
                if (clientConfig != null)
                {
                    serverConfig = MergeConfigDict(serverConfig, clientConfig, conflicts, nowIso);
                    store.SaveCollection(userId, "config", serverConfig);
                }
            }

            SyncPayload payload = new SyncPayload();
            payload.ServerTime = nowIso;
            payload.Routines = serverRoutines;
            payload.SectionTemplates = serverTemplates;
            payload.Sessions = serverSessions;
            payload.Config = serverConfig;
            payload.Conflicts = conflicts;
            return payload;
        }

        public static List<Dictionary<string, object>> MergeEntityList(
            List<Dictionary<string, object>> serverList,
            List<Dictionary<string, object>> clientList,
            string entityType,
            List<SyncConflict> conflicts,
            string nowIso)
        {
            Dictionary<string, Dictionary<string, object>> mergedMap = new Dictionary<string, Dictionary<string, object>>();
            List<string> order = new List<string>();

            for (int i = 0; i < serverList.Count; i++)
            {
                Dictionary<string, object> sItem = EnsureEntityMetadata(serverList[i], nowIso);
                string id = JscJson.GetString(sItem, "id");
                if (string.IsNullOrEmpty(id)) continue;
                if (!mergedMap.ContainsKey(id)) order.Add(id);
                mergedMap[id] = sItem;
            }

            for (int i = 0; i < clientList.Count; i++)
            {
                Dictionary<string, object> cItem = EnsureEntityMetadata(clientList[i], nowIso);
                string id = JscJson.GetString(cItem, "id");
                if (string.IsNullOrEmpty(id)) continue;

                Dictionary<string, object> existing;
                if (!mergedMap.TryGetValue(id, out existing))
                {
                    cItem["version"] = Math.Max(1, JscJson.GetInt(cItem, "version", 1));
                    mergedMap[id] = cItem;
                    order.Add(id);
                    continue;
                }

                int sVer = JscJson.GetInt(existing, "version", 1);
                int cVer = JscJson.GetInt(cItem, "version", 1);
                DateTime sTime = ParseIsoUtc(JscJson.GetString(existing, "updatedAt"));
                DateTime cTime = ParseIsoUtc(JscJson.GetString(cItem, "updatedAt"));

                if (cVer > sVer || (cVer == sVer && cTime >= sTime))
                {
                    bool changed = !string.Equals(JscJson.Serialize(existing), JscJson.Serialize(cItem), StringComparison.Ordinal);
                    cItem["version"] = changed ? Math.Max(sVer + 1, cVer) : sVer;
                    if (changed && string.IsNullOrEmpty(JscJson.GetString(cItem, "updatedAt")))
                    {
                        cItem["updatedAt"] = nowIso;
                    }
                    mergedMap[id] = cItem;
                }
                else
                {
                    SyncConflict conflict = new SyncConflict();
                    conflict.EntityType = entityType;
                    conflict.Id = id;
                    conflict.Resolution = "server_kept";
                    conflict.ServerVersion = sVer;
                    conflict.ServerUpdatedAt = JscJson.GetString(existing, "updatedAt", nowIso);
                    conflicts.Add(conflict);
                }
            }

            List<Dictionary<string, object>> result = new List<Dictionary<string, object>>();
            for (int i = 0; i < order.Count; i++)
            {
                result.Add(mergedMap[order[i]]);
            }
            return result;
        }

        private static Dictionary<string, object> MergeConfigDict(
            Dictionary<string, object> serverConfig,
            Dictionary<string, object> clientConfig,
            List<SyncConflict> conflicts,
            string nowIso)
        {
            if (serverConfig == null || serverConfig.Count == 0)
            {
                Dictionary<string, object> copy = new Dictionary<string, object>(clientConfig);
                copy["version"] = Math.Max(1, JscJson.GetInt(copy, "version", 1));
                copy["updatedAt"] = JscJson.GetString(copy, "updatedAt", nowIso);
                return copy;
            }

            int sVer = JscJson.GetInt(serverConfig, "version", 1);
            int cVer = JscJson.GetInt(clientConfig, "version", 1);
            DateTime sTime = ParseIsoUtc(JscJson.GetString(serverConfig, "updatedAt"));
            DateTime cTime = ParseIsoUtc(JscJson.GetString(clientConfig, "updatedAt"));

            if (cVer > sVer || (cVer == sVer && cTime >= sTime))
            {
                Dictionary<string, object> next = new Dictionary<string, object>(clientConfig);
                bool changed = !string.Equals(JscJson.Serialize(serverConfig), JscJson.Serialize(clientConfig), StringComparison.Ordinal);
                next["version"] = changed ? Math.Max(sVer + 1, cVer) : sVer;
                next["updatedAt"] = JscJson.GetString(next, "updatedAt", nowIso);
                return next;
            }

            SyncConflict conflict = new SyncConflict();
            conflict.EntityType = "config";
            conflict.Id = "config";
            conflict.Resolution = "server_kept";
            conflict.ServerVersion = sVer;
            conflict.ServerUpdatedAt = JscJson.GetString(serverConfig, "updatedAt", nowIso);
            conflicts.Add(conflict);
            return serverConfig;
        }

        private static Dictionary<string, object> EnsureEntityMetadata(Dictionary<string, object> item, string nowIso)
        {
            Dictionary<string, object> copy = new Dictionary<string, object>(item);
            if (string.IsNullOrEmpty(JscJson.GetString(copy, "id")))
            {
                copy["id"] = Guid.NewGuid().ToString();
            }
            if (!copy.ContainsKey("version"))
            {
                copy["version"] = 1;
            }
            if (string.IsNullOrEmpty(JscJson.GetString(copy, "updatedAt")))
            {
                copy["updatedAt"] = nowIso;
            }
            return copy;
        }

        private static DateTime ParseIsoUtc(string iso)
        {
            if (string.IsNullOrWhiteSpace(iso)) return DateTime.MinValue;
            DateTime dt;
            if (DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out dt))
            {
                return dt;
            }
            return DateTime.MinValue;
        }

        private static List<Dictionary<string, object>> ToDictList(object raw)
        {
            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
            if (raw == null) return list;

            if (raw is List<Dictionary<string, object>>)
            {
                return (List<Dictionary<string, object>>)raw;
            }

            IEnumerable<object> enumerable = raw as IEnumerable<object>;
            if (enumerable != null)
            {
                foreach (object o in enumerable)
                {
                    Dictionary<string, object> d = o as Dictionary<string, object>;
                    if (d != null) list.Add(d);
                }
            }
            return list;
        }
    }
}

