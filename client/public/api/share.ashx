<%@ WebHandler Language="C#" Class="ShareHandler" %>
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Web;
using JSCTrainer.Backend;

public class ShareHandler : IHttpHandler
{
    private static readonly Regex ShareCodeRegex = new Regex("^[a-zA-Z0-9_-]{8,24}$", RegexOptions.Compiled);

    public void ProcessRequest(HttpContext context)
    {
        if (!JscRequestPipeline.BeginApiRequest(context, "share", 60))
        {
            return;
        }

        string appDataDir = JscConfig.ResolveAppDataPath(context);
        IDataStore store = DataStoreFactory.Create(appDataDir);
        string method = context.Request.HttpMethod.ToUpperInvariant();
        string action = context.Request.QueryString["action"];
        string code = context.Request.QueryString["code"];
        if (string.IsNullOrWhiteSpace(code) && !string.IsNullOrEmpty(context.Request.PathInfo))
        {
            code = context.Request.PathInfo.Trim('/');
        }

        try
        {
            if (method == "GET" && string.Equals(action, "checkEmbed", StringComparison.OrdinalIgnoreCase))
            {
                // Require authenticated session + per-user rate limit to prevent unauthenticated SSRF probing
                AuthenticatedSession probeSession = JscRequestPipeline.RequireAuth(context, store, appDataDir);
                if (probeSession == null) return;

                int probeRetry;
                if (!SlidingWindowRateLimiter.IsAllowed("checkembed:" + probeSession.User.Id, 20, 60, out probeRetry))
                {
                    context.Response.Headers["Retry-After"] = probeRetry.ToString();
                    JscSecurity.WriteJsonError(context.Response, 429, "rate_limited", "Too many embed checks. Please wait briefly.");
                    return;
                }

                string targetUrl = context.Request.QueryString["url"];
                string host = context.Request.Url != null ? context.Request.Url.Host : null;
                try
                {
                    EmbedCheckResult check = JscEmbedInspector.ProbeUrl(targetUrl, host);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["embeddable"] = check.Embeddable;
                    res["reason"] = check.Reason;
                    res["statusCode"] = check.StatusCode;
                    res["suggestedOpenMode"] = check.Embeddable ? "embedded" : "popup";
                    context.Response.Write(JscJson.Serialize(res));
                }
                catch (ArgumentException ex)
                {
                    JscSecurity.WriteJsonError(context.Response, 400, "invalid_url", ex.Message);
                }
                catch (Exception)
                {
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["embeddable"] = true;
                    res["reason"] = "probe_unavailable";
                    res["suggestedOpenMode"] = "embedded";
                    context.Response.Write(JscJson.Serialize(res));
                }
                return;
            }

            if (method == "GET")
            {
                if (string.IsNullOrWhiteSpace(code))
                {
                    JscSecurity.WriteJsonError(context.Response, 400, "missing_code", "Share code is required.");
                    return;
                }
                Dictionary<string, object> shared = store.GetPublicSharedRoutine(code);
                if (shared == null)
                {
                    JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Shared routine not found.");
                    return;
                }
                // Strip internal ownerUserId from public response
                Dictionary<string, object> publicShare = new Dictionary<string, object>(shared);
                publicShare.Remove("ownerUserId");

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["success"] = true;
                res["share"] = publicShare;
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, store, appDataDir);
            if (session == null) return;

            if (method == "POST")
            {
                string body = JscRequestPipeline.ReadBodyOrError(context);
                if (body == null) return;
                Dictionary<string, object> req = JscJson.DeserializeObject(body);
                Dictionary<string, object> routine = JscJson.GetDict(req, "routine");
                if (routine == null)
                {
                    JscSecurity.WriteJsonError(context.Response, 400, "missing_routine", "Routine snapshot is required.");
                    return;
                }

                string rawShareCode = (JscJson.GetString(req, "shareCode") ?? "").Trim();
                string shareCode = (!string.IsNullOrEmpty(rawShareCode) && ShareCodeRegex.IsMatch(rawShareCode))
                    ? rawShareCode
                    : Guid.NewGuid().ToString("N").Substring(0, 12);

                // Sanitize shared routine snapshot server-side (strip heavy/unsafe attachments & unsafe link schemes)
                JscSocialStore.SanitizeRoutineSnapshot(routine);

                Dictionary<string, object> shareRecord = new Dictionary<string, object>();
                shareRecord["id"] = Guid.NewGuid().ToString();
                shareRecord["shareCode"] = shareCode;
                shareRecord["ownerUserId"] = session.User.Id;
                shareRecord["routineId"] = JscJson.GetString(routine, "id", "");
                shareRecord["snapshot"] = routine;
                shareRecord["isPublic"] = true;
                shareRecord["accessCount"] = 0;
                shareRecord["createdAt"] = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);

                store.SaveSharedRoutine(session.User.Id, shareRecord);

                Dictionary<string, object> publicShareOut = new Dictionary<string, object>(shareRecord);
                publicShareOut.Remove("ownerUserId");

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["success"] = true;
                res["shareCode"] = shareCode;
                res["share"] = publicShareOut;
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            if (method == "DELETE")
            {
                bool deleted = store.DeleteSharedRoutine(session.User.Id, code);
                if (!deleted)
                {
                    JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Shared routine not found.");
                    return;
                }
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["success"] = true;
                res["deleted"] = true;
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            JscSecurity.WriteJsonError(context.Response, 405, "method_not_allowed", "Method not allowed.");
        }
        catch (UnauthorizedAccessException ex)
        {
            JscSecurity.WriteJsonError(context.Response, 403, "forbidden", ex.Message);
        }
        catch (ArgumentException ex)
        {
            JscSecurity.WriteJsonError(context.Response, 400, "bad_request", ex.Message);
        }
        catch (Exception)
        {
            JscSecurity.WriteJsonError(context.Response, 500, "server_error", "Share operation failed.");
        }
    }

    public bool IsReusable { get { return true; } }
}

