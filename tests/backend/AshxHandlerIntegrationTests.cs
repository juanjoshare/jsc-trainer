using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.IO;
using System.Reflection;
using System.Text;
using System.Web;
using System.Web.Hosting;
using JSCTrainer.Backend;

public class InMemoryWorkerRequest : SimpleWorkerRequest
{
    private readonly string _method;
    private readonly byte[] _bodyBytes;
    private readonly Dictionary<string, string> _headers;
    public int StatusCode = 200;
    public readonly Dictionary<string, string> ResponseHeaders = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

    public InMemoryWorkerRequest(
        string page,
        string query,
        string method,
        string body,
        Dictionary<string, string> headers,
        TextWriter output)
        : base(page, query, output)
    {
        _method = method;
        _bodyBytes = string.IsNullOrEmpty(body) ? new byte[0] : Encoding.UTF8.GetBytes(body);
        _headers = headers ?? new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    }

    public override string GetHttpVerbName()
    {
        return _method;
    }

    public override string GetRemoteAddress()
    {
        return "127.0.0.1";
    }

    public override byte[] GetPreloadedEntityBody()
    {
        return _bodyBytes;
    }

    public override int GetPreloadedEntityBodyLength()
    {
        return _bodyBytes.Length;
    }

    public override int GetTotalEntityBodyLength()
    {
        return _bodyBytes.Length;
    }

    public override bool IsEntireEntityBodyIsPreloaded()
    {
        return true;
    }

    public override string GetKnownRequestHeader(int index)
    {
        string name = GetKnownRequestHeaderName(index);
        if (string.Equals(name, "Content-Length", StringComparison.OrdinalIgnoreCase))
        {
            return _bodyBytes.Length.ToString();
        }
        string val;
        if (_headers.TryGetValue(name, out val)) return val;
        return base.GetKnownRequestHeader(index);
    }

    public override string GetUnknownRequestHeader(string name)
    {
        string val;
        if (_headers.TryGetValue(name, out val)) return val;
        return null;
    }

    public override string[][] GetUnknownRequestHeaders()
    {
        List<string[]> list = new List<string[]>();
        foreach (KeyValuePair<string, string> kv in _headers)
        {
            if (GetKnownRequestHeaderIndex(kv.Key) < 0)
            {
                list.Add(new[] { kv.Key, kv.Value });
            }
        }
        return list.ToArray();
    }

    public override void SendStatus(int statusCode, string statusDescription)
    {
        StatusCode = statusCode;
        base.SendStatus(statusCode, statusDescription);
    }

    public override void SendKnownResponseHeader(int index, string value)
    {
        ResponseHeaders[GetKnownResponseHeaderName(index)] = value;
        base.SendKnownResponseHeader(index, value);
    }

    public override void SendUnknownResponseHeader(string name, string value)
    {
        ResponseHeaders[name] = value;
        base.SendUnknownResponseHeader(name, value);
    }
}

public static class AshxHandlerIntegrationTests
{
    private static int _passed = 0;
    private static int _failed = 0;

    private static void Assert(bool cond, string msg)
    {
        if (cond)
        {
            _passed++;
            Console.WriteLine("  [PASS] " + msg);
        }
        else
        {
            _failed++;
            Console.Error.WriteLine("  [FAIL] " + msg);
        }
    }

    private static void Invoke(IHttpHandler handler, string page, string query, string method, string body, Dictionary<string, string> headers, out int statusCode, out string responseBody)
    {
        StringWriter sw = new StringWriter();
        InMemoryWorkerRequest wr = new InMemoryWorkerRequest(page, query, method, body, headers, sw);
        HttpContext ctx = new HttpContext(wr);
        handler.ProcessRequest(ctx);
        ctx.Response.Flush();
        statusCode = ctx.Response.StatusCode;
        responseBody = sw.ToString();
    }

    public static int Main()
    {
        string tmpAppData = Path.Combine(Path.GetTempPath(), "jsc_ashx_http_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tmpAppData);
        Environment.SetEnvironmentVariable("JSCTRAINER_APPDATA_DIR", tmpAppData);
        Environment.SetEnvironmentVariable("JSCTRAINER_AUTH_SECRET", "ashx-integration-secret-0123456789abcdef0123456789");

        try
        {
            SlidingWindowRateLimiter.Reset();
            IDataStore store = DataStoreFactory.Create(tmpAppData);
            UserRecord alice = store.UpsertGoogleUser(new VerifiedGoogleUser
            {
                Sub = "sub-ashx-alice",
                Email = "alice.ashx@example.com",
                EmailVerified = true,
                Name = "Alice"
            });
            UserRecord bob = store.UpsertGoogleUser(new VerifiedGoogleUser
            {
                Sub = "sub-ashx-bob",
                Email = "bob.ashx@example.com",
                EmailVerified = true,
                Name = "Bob"
            });

            string secret = JscConfig.GetAuthSecret(tmpAppData);
            string aliceToken = JscSecurity.IssueSessionToken(alice, secret, 3600, null);
            string bobToken = JscSecurity.IssueSessionToken(bob, secret, 3600, null);

            AuthHandler authHandler = new AuthHandler();
            SyncHandler syncHandler = new SyncHandler();
            DataHandler dataHandler = new DataHandler();
            ShareHandler shareHandler = new ShareHandler();

            int status;
            string body;

            // 1. Unauthenticated access blocked
            Invoke(dataHandler, "api/data.ashx", "user=" + alice.Id + "&type=routines", "GET", null, null, out status, out body);
            Assert(status == 401, "Unauthenticated GET data.ashx returns 401");

            Invoke(syncHandler, "api/sync.ashx", "", "GET", null, null, out status, out body);
            Assert(status == 401, "Unauthenticated GET sync.ashx returns 401");

            // 2. Tampered Bearer token -> 401
            Invoke(authHandler, "api/auth.ashx", "action=me", "GET", null, new Dictionary<string, string> { { "Authorization", "Bearer bad.jwt.sig" } }, out status, out body);
            Assert(status == 401, "Tampered Bearer token returns 401");

            // 3. Malformed JSON on auth -> 400
            Invoke(authHandler, "api/auth.ashx", "action=google", "POST", "{bad-json", null, out status, out body);
            Assert(status == 400, "Malformed JSON on auth.ashx returns 400");

            // 4. Cross-user access -> 403
            Invoke(dataHandler, "api/data.ashx", "user=" + bob.Id + "&type=routines", "GET", null, new Dictionary<string, string> { { "Authorization", "Bearer " + aliceToken } }, out status, out body);
            Assert(status == 403, "Alice passing ?user=bob returns 403 Forbidden");

            // 5. Authenticated sync write by Alice + isolation from Bob
            string syncBody = "{\"routines\":[{\"id\":\"r-100\",\"name\":\"Alice Private\",\"version\":1,\"updatedAt\":\"2026-12-01T10:00:00Z\"}]}";
            Invoke(syncHandler, "api/sync.ashx", "", "POST", syncBody, new Dictionary<string, string> { { "Authorization", "Bearer " + aliceToken } }, out status, out body);
            Assert(status == 200 && body.Contains("Alice Private"), "Authenticated Alice POST sync.ashx succeeds");

            Invoke(syncHandler, "api/sync.ashx", "", "GET", null, new Dictionary<string, string> { { "Authorization", "Bearer " + bobToken } }, out status, out body);
            Assert(status == 200 && !body.Contains("Alice Private"), "Bob GET sync.ashx cannot see Alice routine");

            // 6. Logout revokes token
            Invoke(authHandler, "api/auth.ashx", "action=logout", "POST", null, new Dictionary<string, string> { { "Authorization", "Bearer " + aliceToken } }, out status, out body);
            Assert(status == 200, "Logout returns 200");

            Invoke(authHandler, "api/auth.ashx", "action=me", "GET", null, new Dictionary<string, string> { { "Authorization", "Bearer " + aliceToken } }, out status, out body);
            Assert(status == 401, "Revoked token returns 401 on subsequent /api/auth?action=me");

            // 7. Account deletion removes user and data
            Invoke(authHandler, "api/auth.ashx", "action=account", "DELETE", "{\"confirm\":\"DELETE\"}", new Dictionary<string, string> { { "Authorization", "Bearer " + bobToken } }, out status, out body);
            Assert(status == 200 && store.GetUserById(bob.Id) == null, "DELETE account removes user data");

            Invoke(syncHandler, "api/sync.ashx", "", "GET", null, new Dictionary<string, string> { { "Authorization", "Bearer " + bobToken } }, out status, out body);
            Assert(status == 401, "Deleted account token returns 401");
            // 8. ShareHandler checkEmbed blocks SSRF/invalid URLs with 400
            Invoke(shareHandler, "api/share.ashx", "action=checkEmbed&url=http%3A%2F%2F127.0.0.1%2Fadmin", "GET", null, null, out status, out body);
            Assert(status == 400 && body.Contains("invalid_url"), "ShareHandler checkEmbed blocks loopback SSRF with 400");

            Invoke(shareHandler, "api/share.ashx", "action=checkEmbed&url=javascript%3Aalert(1)", "GET", null, null, out status, out body);
            Assert(status == 400 && body.Contains("invalid_url"), "ShareHandler checkEmbed blocks unsafe scheme with 400");
        }
        finally
        {
            try { Directory.Delete(tmpAppData, true); } catch { }
        }

        Console.WriteLine("\nASHX Integration Summary: " + _passed + " passed, " + _failed + " failed.");
        return _failed == 0 ? 0 : 1;
    }
}

