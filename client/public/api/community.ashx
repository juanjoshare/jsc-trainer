<%@ WebHandler Language="C#" Class="CommunityHandler" %>
using System;
using System.Collections.Generic;
using System.Web;
using JSCTrainer.Backend;

public class CommunityHandler : IHttpHandler
{
    public void ProcessRequest(HttpContext context)
    {
        if (!JscRequestPipeline.BeginApiRequest(context, "community", 90))
        {
            return;
        }

        string appDataDir = JscConfig.ResolveAppDataPath(context);
        IDataStore dataStore = DataStoreFactory.Create(appDataDir);
        AuthenticatedSession session = JscRequestPipeline.RequireAuth(context, dataStore, appDataDir);
        if (session == null) return;

        JscSocialStore socialStore = new JscSocialStore(appDataDir);
        string method = context.Request.HttpMethod.ToUpperInvariant();
        string action = (context.Request.QueryString["action"] ?? "").Trim().ToLowerInvariant();

        try
        {
            if (method == "GET")
            {
                if (string.IsNullOrEmpty(action) || action == "list")
                {
                    string discipline = context.Request.QueryString["discipline"] ?? "all";
                    string q = context.Request.QueryString["q"] ?? "";
                    string sort = context.Request.QueryString["sort"] ?? "popular";
                    int limit = 50;
                    int.TryParse(context.Request.QueryString["limit"], out limit);
                    if (limit <= 0) limit = 50;

                    Dictionary<string, object> listRes = socialStore.ListCommunityRoutines(session.User.Id, discipline, q, sort, limit);
                    listRes["success"] = true;
                    context.Response.Write(JscJson.Serialize(listRes));
                    return;
                }

                if (action == "detail")
                {
                    string id = context.Request.QueryString["id"];
                    Dictionary<string, object> item = socialStore.GetCommunityRoutineDetail(id, session.User.Id);
                    if (item == null)
                    {
                        JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Community routine not found.");
                        return;
                    }
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["routine"] = item;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "me")
                {
                    Dictionary<string, object> myProfile = socialStore.GetOrCreateProfile(session.User);
                    List<Dictionary<string, object>> published = socialStore.GetUserPublishedRoutines(session.User.Id);
                    List<string> publishedSourceIds = new List<string>();
                    for (int i = 0; i < published.Count; i++)
                    {
                        string srcId = JscJson.GetString(published[i], "sourceRoutineId", "");
                        if (!string.IsNullOrEmpty(srcId)) publishedSourceIds.Add(srcId);
                    }
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["profile"] = myProfile;
                    res["publishedRoutineIds"] = publishedSourceIds;
                    res["publishedRoutines"] = published;
                    res["stats"] = JscSocialFriendsStore.ComputeDetailedUserStats(dataStore, session.User.Id);
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "profile")
                {
                    string handle = context.Request.QueryString["handle"];
                    Dictionary<string, object> profRes = socialStore.GetProfileByHandle(handle, session.User.Id, dataStore);
                    if (profRes == null)
                    {
                        JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Creator profile not found.");
                        return;
                    }
                    profRes["success"] = true;
                    context.Response.Write(JscJson.Serialize(profRes));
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

                if (action == "profile")
                {
                    Dictionary<string, object> updated = socialStore.UpdateProfile(session.User, req);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["profile"] = updated;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "publish")
                {
                    Dictionary<string, object> published = socialStore.PublishRoutine(session.User, req);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["routine"] = published;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "unpublish")
                {
                    string id = JscJson.GetString(req, "id", "");
                    string sourceRoutineId = JscJson.GetString(req, "sourceRoutineId", "");
                    bool removed = socialStore.UnpublishRoutine(session.User.Id, id, sourceRoutineId);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["removed"] = removed;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "like")
                {
                    string id = JscJson.GetString(req, "id", "");
                    Dictionary<string, object> likeRes = socialStore.ToggleLike(session.User.Id, id);
                    if (likeRes == null)
                    {
                        JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Community routine not found.");
                        return;
                    }
                    likeRes["success"] = true;
                    context.Response.Write(JscJson.Serialize(likeRes));
                    return;
                }

                if (action == "clone")
                {
                    string id = JscJson.GetString(req, "id", "");
                    int count = socialStore.IncrementClone(id);
                    if (count < 0)
                    {
                        JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Community routine not found.");
                        return;
                    }
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["clonesCount"] = count;
                    context.Response.Write(JscJson.Serialize(res));
                    return;
                }

                if (action == "report")
                {
                    string id = JscJson.GetString(req, "id", "");
                    bool ok = socialStore.ReportRoutine(session.User.Id, id);
                    if (!ok)
                    {
                        JscSecurity.WriteJsonError(context.Response, 404, "not_found", "Community routine not found.");
                        return;
                    }
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["success"] = true;
                    res["reported"] = true;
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
            JscSecurity.WriteJsonError(context.Response, 500, "server_error", "Community request failed.");
        }
    }

    public bool IsReusable { get { return true; } }
}
