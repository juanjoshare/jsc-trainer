<%@ WebHandler Language="C#" Class="FriendsHandler" %>
using System;
using System.Collections.Generic;
using System.Web;
using JSCTrainer.Backend;

public class FriendsHandler : IHttpHandler
{
    public void ProcessRequest(HttpContext context)
    {
        if (!JscRequestPipeline.BeginApiRequest(context, "friends", 90))
        {
            return;
        }

        string appDataDir = JscConfig.ResolveAppDataPath(context);
        IDataStore dataStore = DataStoreFactory.Create(appDataDir);
        AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, dataStore, appDataDir);
        if (session == null) return;

        // Ensure current user always has a social profile
        JscSocialStore socialStore = new JscSocialStore(appDataDir);
        socialStore.GetOrCreateProfile(session.User);

        JscSocialFriendsStore friendsStore = new JscSocialFriendsStore(appDataDir);
        string method = context.Request.HttpMethod.ToUpperInvariant();
        string action = (context.Request.QueryString["action"] ?? "").Trim().ToLowerInvariant();

        try
        {
            if (method == "GET")
            {
                if (action == "overview")
                {
                    Dictionary<string, object> ov = friendsStore.GetOverviewCounts(session.User.Id);
                    ov["success"] = true;
                    context.Response.Write(JscJson.Serialize(ov));
                    return;
                }

                if (string.IsNullOrEmpty(action) || action == "list")
                {
                    Dictionary<string, object> list = friendsStore.ListFriendsAndRequests(session.User.Id);
                    list["success"] = true;
                    context.Response.Write(JscJson.Serialize(list));
                    return;
                }

                if (action == "search")
                {
                    string q = context.Request.QueryString["q"] ?? "";
                    List<Dictionary<string, object>> users = friendsStore.SearchUsers(session.User.Id, q);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["users"] = users;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "feed")
                {
                    List<Dictionary<string, object>> feed = friendsStore.BuildFriendsFeed(session.User.Id, dataStore);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["feed"] = feed;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "leaderboard")
                {
                    List<Dictionary<string, object>> rows = friendsStore.BuildWeeklyLeaderboard(session.User.Id, dataStore);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["rows"] = rows;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "inbox")
                {
                    List<Dictionary<string, object>> items = friendsStore.GetInbox(session.User.Id);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["items"] = items;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "direct_detail")
                {
                    string id = context.Request.QueryString["id"];
                    Dictionary<string, object> detail = friendsStore.GetDirectShareDetail(session.User.Id, id);
                    if (detail == null)
                    {
                        JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Shared routine not found.");
                        return;
                    }
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["share"] = detail;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                JscSecurity.WriteJsonError(context.Response, 400, "invalid_action", "Unsupported GET action.");
                return;
            }

            if (method == "POST")
            {
                string body = JscRequestPipeline.ReadBodyOrError(context);
                if (body == null) return;
                Dictionary<string, object> req = JscJson.DeserializeObject(body);
                if (string.IsNullOrEmpty(action))
                {
                    action = (JscJson.GetString(req, "action", "") ?? "").Trim().ToLowerInvariant();
                }

                if (action == "request")
                {
                    string handle = JscJson.GetString(req, "handle", "");
                    string email = JscJson.GetString(req, "email", "");
                    if (!string.IsNullOrWhiteSpace(email) && string.IsNullOrWhiteSpace(handle))
                    {
                        // Anti-enumeration rate limit: max 5 email lookups per 15 minutes per user
                        int emailRetry;
                        if (!SlidingWindowRateLimiter.IsAllowed("friends_email:" + session.User.Id, 5, 900, out emailRetry))
                        {
                            context.Response.Headers["Retry-After"] = emailRetry.ToString();
                            JscSecurity.WriteJsonError(context.Response, 429, "rate_limited", "Too many email invitations right now. Please try again in a few minutes or share your WhatsApp/profile link.");
                            return;
                        }
                    }
                    Dictionary<string, object> r = friendsStore.SendFriendRequest(session.User, handle, email);
                    r["success"] = true;
                    context.Response.Write(JscJson.Serialize(r));
                    return;
                }

                if (action == "respond")
                {
                    string friendshipId = JscJson.GetString(req, "friendshipId", "");
                    string decision = JscJson.GetString(req, "decision", "decline");
                    Dictionary<string, object> r = friendsStore.RespondFriendRequest(session.User.Id, friendshipId, decision);
                    if (r == null)
                    {
                        JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Friend request not found.");
                        return;
                    }
                    r["success"] = true;
                    context.Response.Write(JscJson.Serialize(r));
                    return;
                }

                if (action == "remove")
                {
                    string friendshipId = JscJson.GetString(req, "friendshipId", "");
                    bool removed = friendsStore.RemoveFriendship(session.User.Id, friendshipId);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["removed"] = removed;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "kudos")
                {
                    string ownerUserId = JscJson.GetString(req, "ownerUserId", "");
                    string sessionId = JscJson.GetString(req, "sessionId", "");
                    Dictionary<string, object> r = friendsStore.ToggleKudos(session.User.Id, ownerUserId, sessionId);
                    r["success"] = true;
                    context.Response.Write(JscJson.Serialize(r));
                    return;
                }

                if (action == "send_routine")
                {
                    Dictionary<string, object> r = friendsStore.SendRoutineToFriend(session.User, req);
                    r["success"] = true;
                    context.Response.Write(JscJson.Serialize(r));
                    return;
                }

                if (action == "inbox_status")
                {
                    string shareId = JscJson.GetString(req, "shareId", "");
                    string status = JscJson.GetString(req, "status", "imported");
                    bool ok = friendsStore.UpdateInboxStatus(session.User.Id, shareId, status);
                    if (!ok)
                    {
                        JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Inbox item not found.");
                        return;
                    }
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["updated"] = true;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                JscSecurity.WriteJsonError(context.Response, 400, "invalid_action", "Unsupported POST action.");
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
            JscSecurity.WriteJsonError(context.Response, 500, "server_error", "Friends request failed.");
        }
    }

    public bool IsReusable { get { return true; } }
}
