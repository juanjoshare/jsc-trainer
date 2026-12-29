<%@ WebHandler Language="C#" Class="AuthHandler" %>
using System;
using System.Collections.Generic;
using System.Web;
using JSCTrainer.Backend;

public class AuthHandler : IHttpHandler
{
    public void ProcessRequest(HttpContext context)
    {
        if (!JscRequestPipeline.BeginApiRequest(context, "auth", 30))
        {
            return;
        }

        string appDataDir = JscConfig.ResolveAppDataPath(context);
        IDataStore store = DataStoreFactory.Create(appDataDir);
        string action = (context.Request.QueryString["action"] ?? "").Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(action) && !string.IsNullOrEmpty(context.Request.PathInfo))
        {
            action = context.Request.PathInfo.Trim('/').ToLowerInvariant();
        }

        string method = context.Request.HttpMethod.ToUpperInvariant();

        try
        {
            if (method == "POST" && action == "google")
            {
                HandleGoogleLogin(context, store, appDataDir);
                return;
            }

            if (method == "GET" && action == "me")
            {
                AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, store, appDataDir);
                if (session == null) return;
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["success"] = true;
                res["user"] = session.User.ToPublicDict();
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            if (method == "POST" && action == "refresh")
            {
                AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, store, appDataDir);
                if (session == null) return;
                string secret = JscConfig.GetAuthSecret(appDataDir);
                int ttl = JscConfig.GetSessionTtlSeconds();
                string newToken = JscSecurity.IssueSessionToken(session.User, secret, ttl, null);
                long exp = JscSecurity.GetUnixTimeSeconds() + ttl;
                store.RevokeToken(session.Jti, session.User.Id, session.ExpiresAtUnix);

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["success"] = true;
                res["token"] = newToken;
                res["expiresAt"] = exp;
                res["user"] = session.User.ToPublicDict();
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            if (method == "POST" && action == "logout")
            {
                AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, store, appDataDir);
                if (session == null) return;
                store.RevokeToken(session.Jti, session.User.Id, session.ExpiresAtUnix);
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["success"] = true;
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            if (method == "DELETE" && action == "account")
            {
                AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, store, appDataDir);
                if (session == null) return;
                string body = JscRequestPipeline.ReadBodyOrError(context);
                if (body == null) return;
                Dictionary<string, object> payload = JscJson.DeserializeObject(body);
                if (!string.Equals(JscJson.GetString(payload, "confirm"), "DELETE", StringComparison.Ordinal))
                {
                    JscSecurity.WriteJsonError(context.Response, 400, "confirmation_required", "Confirmation string DELETE is required.");
                    return;
                }
                store.RevokeToken(session.Jti, session.User.Id, session.ExpiresAtUnix);
                store.DeleteUserAccount(session.User.Id);
                // GDPR complete erasure: purge social profile, published routines, friendships, direct shares, kudos & email index
                new JscSocialStore(appDataDir).PurgeUserSocialData(session.User.Id);
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["success"] = true;
                res["deleted"] = true;
                context.Response.Write(JscJson.Serialize(res));
                return;
            }

            JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Unknown auth endpoint.");
        }
        catch (UnauthorizedAccessException ex)
        {
            JscSecurity.WriteJsonError(context.Response, 401, "unauthorized", ex.Message);
        }
        catch (ArgumentException ex)
        {
            JscSecurity.WriteJsonError(context.Response, 400, "bad_request", ex.Message);
        }
        catch (Exception)
        {
            JscSecurity.WriteJsonError(context.Response, 500, "server_error", "Authentication request failed.");
        }
    }

    private static void HandleGoogleLogin(HttpContext context, IDataStore store, string appDataDir)
    {
        string body = JscRequestPipeline.ReadBodyOrError(context);
        if (body == null) return;

        Dictionary<string, object> payload = JscJson.DeserializeObject(body);
        string credential = JscJson.GetString(payload, "credential");
        if (string.IsNullOrWhiteSpace(credential))
        {
            JscSecurity.WriteJsonError(context.Response, 400, "missing_credential", "Google credential is required.");
            return;
        }

        VerifiedGoogleUser gUser = JscSecurity.VerifyGoogleIdToken(
            credential,
            JscConfig.GetAllowedGoogleClientIds(),
            JscSecurity.DefaultJwksProvider,
            null
        );

        UserRecord user = store.UpsertGoogleUser(gUser);
        int migratedCollections = store.MigrateLegacyFilesForUser(user);
        try { new JscSocialFriendsStore(appDataDir).IndexUserEmail(user.Id, user.Email); } catch { }

        string secret = JscConfig.GetAuthSecret(appDataDir);
        int ttl = JscConfig.GetSessionTtlSeconds();
        string token = JscSecurity.IssueSessionToken(user, secret, ttl, null);
        long expiresAt = JscSecurity.GetUnixTimeSeconds() + ttl;

        Dictionary<string, object> res = new Dictionary<string, object>();
        res["success"] = true;
        res["token"] = token;
        res["expiresAt"] = expiresAt;
        res["user"] = user.ToPublicDict();
        res["migratedLegacyCollections"] = migratedCollections;
        context.Response.Write(JscJson.Serialize(res));
    }

    public bool IsReusable { get { return true; } }
}

