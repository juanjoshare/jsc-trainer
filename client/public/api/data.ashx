<%@ WebHandler Language="C#" Class="DataHandler" %>
using System;
using System.Collections.Generic;
using System.Web;
using JSCTrainer.Backend;

public class DataHandler : IHttpHandler
{
    public void ProcessRequest(HttpContext context)
    {
        if (!JscRequestPipeline.BeginApiRequest(context, "data", 120))
        {
            return;
        }

        string appDataDir = JscConfig.ResolveAppDataPath(context);
        IDataStore store = DataStoreFactory.Create(appDataDir);

        // Strict Server-Side Auth & Ownership Isolation:
        // Identity is ALWAYS derived from the verified Bearer token, never from ?user=.
        AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, store, appDataDir);
        if (session == null) return;

        try
        {
            string rawType = context.Request.QueryString["type"];
            string safeType = StructuredFileDataStore.ValidateCollectionType(rawType);
            string method = context.Request.HttpMethod.ToUpperInvariant();

            if (method == "POST")
            {
                string json = JscRequestPipeline.ReadBodyOrError(context);
                if (json == null) return;

                object parsed = JscJson.DeserializeAny(json);
                if (safeType == "config")
                {
                    if (!(parsed is Dictionary<string, object>))
                    {
                        JscSecurity.WriteJsonError(context.Response, 400, "invalid_schema", "Config payload must be a JSON object.");
                        return;
                    }
                }
                else
                {
                    if (!(parsed is object[]) && !(parsed is List<object>))
                    {
                        JscSecurity.WriteJsonError(context.Response, 400, "invalid_schema", "Collection payload must be a JSON array.");
                        return;
                    }
                }

                store.SaveCollection(session.User.Id, safeType, parsed);
                Dictionary<string, object> ok = new Dictionary<string, object>();
                ok["success"] = true;
                ok["saved"] = true;
                context.Response.Write(JscJson.Serialize(ok));
                return;
            }

            if (method == "GET")
            {
                object data = store.GetCollection(session.User.Id, safeType);
                if (data == null)
                {
                    context.Response.Write("null");
                }
                else
                {
                    context.Response.Write(JscJson.Serialize(data));
                }
                return;
            }

            JscSecurity.WriteJsonError(context.Response, 405, "method_not_allowed", "Method not allowed.");
        }
        catch (ArgumentException ex)
        {
            JscSecurity.WriteJsonError(context.Response, 400, "bad_request", ex.Message);
        }
        catch (Exception)
        {
            JscSecurity.WriteJsonError(context.Response, 500, "server_error", "Failed to process data request.");
        }
    }

    public bool IsReusable { get { return true; } }
}
