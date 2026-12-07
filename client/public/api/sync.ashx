<%@ WebHandler Language="C#" Class="SyncHandler" %>
using System;
using System.Collections.Generic;
using System.Web;
using JSCTrainer.Backend;

public class SyncHandler : IHttpHandler
{
    public void ProcessRequest(HttpContext context)
    {
        if (!JscRequestPipeline.BeginApiRequest(context, "sync", 120))
        {
            return;
        }

        string appDataDir = JscConfig.ResolveAppDataPath(context);
        IDataStore store = DataStoreFactory.Create(appDataDir);
        AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, store, appDataDir);
        if (session == null) return;

        string method = context.Request.HttpMethod.ToUpperInvariant();

        try
        {
            if (method == "GET")
            {
                SyncPayload payload = JscSyncEngine.ExecuteSync(store, session.User.Id, null);
                Dictionary<string, object> res = payload.ToDict();
                res["success"] = true;
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            if (method == "POST")
            {
                string body = JscRequestPipeline.ReadBodyOrError(context);
                if (body == null) return;

                Dictionary<string, object> reqDict = JscJson.DeserializeObject(body);
                string bodyUserId = JscJson.GetString(reqDict, "userId");
                if (!string.IsNullOrEmpty(bodyUserId) && JscSecurity.IsCrossUserAttempt(session.User, bodyUserId))
                {
                    JscSecurity.WriteJsonError(context.Response, 403, "forbidden", "Cannot sync data for another user.");
                    return;
                }

                SyncPayload payload = JscSyncEngine.ExecuteSync(store, session.User.Id, reqDict);
                Dictionary<string, object> res = payload.ToDict();
                res["success"] = true;
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            JscSecurity.WriteJsonError(context.Response, 405, "method_not_allowed", "Method not allowed.");
        }
        catch (ArgumentException ex)
        {
            JscSecurity.WriteJsonError(context.Response, 400, "invalid_json", ex.Message);
        }
        catch (Exception)
        {
            JscSecurity.WriteJsonError(context.Response, 500, "server_error", "Sync operation failed.");
        }
    }

    public bool IsReusable { get { return true; } }
}

