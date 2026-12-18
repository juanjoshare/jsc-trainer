using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using JSCTrainer.Backend;

public class MockJwksProvider : IJwksProvider
{
    private readonly Dictionary<string, RSAParameters> _keys = new Dictionary<string, RSAParameters>();

    public void AddKey(string kid, RSAParameters publicParams)
    {
        _keys[kid] = publicParams;
    }

    public Dictionary<string, RSAParameters> GetKeys()
    {
        return _keys;
    }
}

public static class SecurityAndPersistenceTests
{
    private static int _passed = 0;
    private static int _failed = 0;

    private static void Assert(bool condition, string message)
    {
        if (condition)
        {
            _passed++;
            Console.WriteLine("  [PASS] " + message);
        }
        else
        {
            _failed++;
            Console.Error.WriteLine("  [FAIL] " + message);
        }
    }

    private static void AssertThrows<TEx>(Action action, string message) where TEx : Exception
    {
        try
        {
            action();
            _failed++;
            Console.Error.WriteLine("  [FAIL] " + message + " (expected " + typeof(TEx).Name + ", nothing thrown)");
        }
        catch (TEx)
        {
            _passed++;
            Console.WriteLine("  [PASS] " + message);
        }
        catch (Exception ex)
        {
            _failed++;
            Console.Error.WriteLine("  [FAIL] " + message + " (unexpected " + ex.GetType().Name + ": " + ex.Message + ")");
        }
    }

    private static string CreateSignedRs256Jwt(RSACryptoServiceProvider rsa, string kid, Dictionary<string, object> payloadObj)
    {
        Dictionary<string, object> header = new Dictionary<string, object>();
        header["alg"] = "RS256";
        header["typ"] = "JWT";
        header["kid"] = kid;

        string hB64 = JscSecurity.Base64UrlEncode(Encoding.UTF8.GetBytes(JscJson.Serialize(header)));
        string pB64 = JscSecurity.Base64UrlEncode(Encoding.UTF8.GetBytes(JscJson.Serialize(payloadObj)));
        string input = hB64 + "." + pB64;
        byte[] sig = rsa.SignData(Encoding.ASCII.GetBytes(input), CryptoConfig.MapNameToOID("SHA256"));
        return input + "." + JscSecurity.Base64UrlEncode(sig);
    }

    public static int Main()
    {
        string tempRoot = Path.Combine(Path.GetTempPath(), "jsc_backend_tests_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempRoot);

        try
        {
            RunGoogleTokenTests();
            RunSessionAndIsolationTests(tempRoot);
            RunLegacyMigrationTests(tempRoot);
            RunSyncAndConflictTests(tempRoot);
            RunRateLimitAndJsonTests();
            RunEmbedInspectorTests();
        }
        finally
        {
            try { Directory.Delete(tempRoot, true); } catch { }
        }

        Console.WriteLine("\nSummary: " + _passed + " passed, " + _failed + " failed.");
        return _failed == 0 ? 0 : 1;
    }

    private static void RunGoogleTokenTests()
    {
        Console.WriteLine("1. Google ID Token Cryptographic Verification Tests");
        using (RSACryptoServiceProvider rsa = new RSACryptoServiceProvider(2048))
        {
            MockJwksProvider jwks = new MockJwksProvider();
            jwks.AddKey("test-kid-1", rsa.ExportParameters(false));
            string[] auds = new[] { "client-web-123.apps.googleusercontent.com" };
            long now = 1700000000;

            Dictionary<string, object> validPayload = new Dictionary<string, object>();
            validPayload["iss"] = "https://accounts.google.com";
            validPayload["aud"] = auds[0];
            validPayload["sub"] = "google-sub-1001";
            validPayload["email"] = "alice@example.com";
            validPayload["email_verified"] = true;
            validPayload["name"] = "Alice";
            validPayload["exp"] = now + 3600;
            validPayload["nbf"] = now - 60;

            string validJwt = CreateSignedRs256Jwt(rsa, "test-kid-1", validPayload);
            VerifiedGoogleUser verified = JscSecurity.VerifyGoogleIdToken(validJwt, auds, jwks, now);
            Assert(verified.Sub == "google-sub-1001" && verified.Email == "alice@example.com", "Valid RS256 Google ID token verifies cleanly");

            // Tampered signature
            string[] parts = validJwt.Split('.');
            string tampered = parts[0] + "." + parts[1] + ".AAAA" + parts[2].Substring(4);
            AssertThrows<UnauthorizedAccessException>(
                () => JscSecurity.VerifyGoogleIdToken(tampered, auds, jwks, now),
                "Tampered Google token signature is rejected"
            );

            // Wrong audience
            Dictionary<string, object> wrongAud = new Dictionary<string, object>(validPayload);
            wrongAud["aud"] = "evil-app.apps.googleusercontent.com";
            string wrongAudJwt = CreateSignedRs256Jwt(rsa, "test-kid-1", wrongAud);
            AssertThrows<UnauthorizedAccessException>(
                () => JscSecurity.VerifyGoogleIdToken(wrongAudJwt, auds, jwks, now),
                "Wrong Google audience is rejected"
            );

            // Wrong issuer
            Dictionary<string, object> wrongIss = new Dictionary<string, object>(validPayload);
            wrongIss["iss"] = "https://evil.example.com";
            string wrongIssJwt = CreateSignedRs256Jwt(rsa, "test-kid-1", wrongIss);
            AssertThrows<UnauthorizedAccessException>(
                () => JscSecurity.VerifyGoogleIdToken(wrongIssJwt, auds, jwks, now),
                "Wrong Google issuer is rejected"
            );

            // Expired token
            Dictionary<string, object> expiredPayload = new Dictionary<string, object>(validPayload);
            expiredPayload["exp"] = now - 120;
            string expiredJwt = CreateSignedRs256Jwt(rsa, "test-kid-1", expiredPayload);
            AssertThrows<UnauthorizedAccessException>(
                () => JscSecurity.VerifyGoogleIdToken(expiredJwt, auds, jwks, now),
                "Expired Google token is rejected"
            );
        }
    }

    private static void RunSessionAndIsolationTests(string tempRoot)
    {
        Console.WriteLine("2. Session Token & Multi-User Isolation Tests");
        string appData = Path.Combine(tempRoot, "app_data_iso");
        StructuredFileDataStore store = new StructuredFileDataStore(appData);
        string secret = "super-secure-test-secret-with-at-least-32-chars!";

        VerifiedGoogleUser gAlice = new VerifiedGoogleUser { Sub = "sub-alice", Email = "alice@test.com", EmailVerified = true, Name = "Alice" };
        VerifiedGoogleUser gBob = new VerifiedGoogleUser { Sub = "sub-bob", Email = "bob@test.com", EmailVerified = true, Name = "Bob" };

        UserRecord alice = store.UpsertGoogleUser(gAlice);
        UserRecord bob = store.UpsertGoogleUser(gBob);
        Assert(alice.Id != bob.Id, "Distinct Google subs produce distinct isolated user IDs");

        long now = JscSecurity.GetUnixTimeSeconds();
        string aliceToken = JscSecurity.IssueSessionToken(alice, secret, 3600, now);
        AuthenticatedSession aliceSession = JscSecurity.VerifySessionToken(aliceToken, secret, store, now + 10);
        Assert(aliceSession.User.Id == alice.Id, "Valid session token authenticates Alice");

        // Expired session token
        string expiredToken = JscSecurity.IssueSessionToken(alice, secret, 10, now - 100);
        AssertThrows<UnauthorizedAccessException>(
            () => JscSecurity.VerifySessionToken(expiredToken, secret, store, now),
            "Expired session token is rejected"
        );

        // Wrong secret / invalid signature
        AssertThrows<UnauthorizedAccessException>(
            () => JscSecurity.VerifySessionToken(aliceToken, "wrong-secret-01234567890123456789012345", store, now),
            "Session token with invalid signature is rejected"
        );

        // Cross-user ?user= tampering check
        Assert(JscSecurity.IsCrossUserAttempt(alice, bob.Id) == true, "Alice requesting Bob's ID is flagged as cross-user attempt");
        Assert(JscSecurity.IsCrossUserAttempt(alice, "bob_test_com") == true, "Alice requesting Bob's legacy email key is flagged as cross-user attempt");
        Assert(JscSecurity.IsCrossUserAttempt(alice, alice.Id) == false, "Alice requesting her own ID is allowed");
        Assert(JscSecurity.IsCrossUserAttempt(alice, alice.LegacyUserKey) == false, "Alice requesting her own legacy key is allowed");

        // Per-user data isolation in store
        List<object> aliceRoutines = new List<object>();
        Dictionary<string, object> ar = new Dictionary<string, object>();
        ar["id"] = "r-alice-1";
        ar["name"] = "Alice Private HIIT";
        aliceRoutines.Add(ar);
        store.SaveCollection(alice.Id, "routines", aliceRoutines);

        object bobRoutines = store.GetCollection(bob.Id, "routines");
        Assert(bobRoutines == null, "Bob cannot see Alice's routines");

        // Shared routine overwrite protection
        Dictionary<string, object> shareRec = new Dictionary<string, object>();
        shareRec["shareCode"] = "abc12345";
        shareRec["snapshot"] = ar;
        store.SaveSharedRoutine(alice.Id, shareRec);
        AssertThrows<UnauthorizedAccessException>(
            () => store.SaveSharedRoutine(bob.Id, shareRec),
            "Bob cannot overwrite Alice's shared routine code"
        );
        AssertThrows<UnauthorizedAccessException>(
            () => store.DeleteSharedRoutine(bob.Id, "abc12345"),
            "Bob cannot delete Alice's shared routine code"
        );

        // Token revocation on logout
        store.RevokeToken(aliceSession.Jti, alice.Id, aliceSession.ExpiresAtUnix);
        AssertThrows<UnauthorizedAccessException>(
            () => JscSecurity.VerifySessionToken(aliceToken, secret, store, now + 20),
            "Revoked session token is rejected after logout"
        );
    }

    private static void RunLegacyMigrationTests(string tempRoot)
    {
        Console.WriteLine("3. Legacy JSON Non-Destructive Migration Tests");
        string appData = Path.Combine(tempRoot, "app_data_mig");
        string legacyUserDir = Path.Combine(appData, "users", "legacy_user_example_com");
        Directory.CreateDirectory(legacyUserDir);

        string legacyRoutinesFile = Path.Combine(legacyUserDir, "routines.json");
        string legacyRoutinesJson = "[{\"id\":\"leg-1\",\"name\":\"Old Tabata\",\"intervals\":[{\"id\":\"iv-1\",\"duration\":20,\"unit\":\"seconds\",\"type\":\"work\",\"description\":\"Sprints\"}]}]";
        File.WriteAllText(legacyRoutinesFile, legacyRoutinesJson, Encoding.UTF8);

        string legacySessionsFile = Path.Combine(legacyUserDir, "sessions.json");
        File.WriteAllText(legacySessionsFile, "[{\"id\":\"s-1\",\"routineName\":\"Old Tabata\",\"totalDurationSec\":20,\"completedAt\":\"2026-01-01T10:00:00Z\"}]", Encoding.UTF8);

        StructuredFileDataStore store = new StructuredFileDataStore(appData);
        UserRecord user = store.UpsertGoogleUser(new VerifiedGoogleUser
        {
            Sub = "sub-legacy-user",
            Email = "legacy.user@example.com",
            EmailVerified = true,
            Name = "Legacy User"
        });

        int migratedCount = store.MigrateLegacyFilesForUser(user);
        Assert(migratedCount == 2, "Legacy migration imported routines and sessions collections (" + migratedCount + ")");
        Assert(File.Exists(legacyRoutinesFile) && File.ReadAllText(legacyRoutinesFile, Encoding.UTF8) == legacyRoutinesJson, "Original legacy JSON file is preserved untouched");

        object[] v2Routines = store.GetCollection(user.Id, "routines") as object[];
        Assert(v2Routines != null && v2Routines.Length == 1, "Migrated routine is present in v2 store");
    }

    private static void RunSyncAndConflictTests(string tempRoot)
    {
        Console.WriteLine("4. Sync & Conflict Resolution Tests");
        string appData = Path.Combine(tempRoot, "app_data_sync");
        StructuredFileDataStore store = new StructuredFileDataStore(appData);
        UserRecord user = store.UpsertGoogleUser(new VerifiedGoogleUser
        {
            Sub = "sub-sync-user",
            Email = "sync@example.com",
            EmailVerified = true,
            Name = "Sync User"
        });

        // Initial push
        Dictionary<string, object> r1 = new Dictionary<string, object>();
        r1["id"] = "r-1";
        r1["name"] = "Version 1";
        r1["version"] = 1;
        r1["updatedAt"] = "2026-12-01T10:00:00Z";

        Dictionary<string, object> req1 = new Dictionary<string, object>();
        req1["routines"] = new List<object> { r1 };
        SyncPayload res1 = JscSyncEngine.ExecuteSync(store, user.Id, req1);
        Assert(res1.Routines.Count == 1 && res1.Conflicts.Count == 0, "Initial sync stores routine with zero conflicts");

        // Server updates to v2
        Dictionary<string, object> r1ServerV2 = new Dictionary<string, object>(r1);
        r1ServerV2["name"] = "Server Newer v2";
        r1ServerV2["version"] = 2;
        r1ServerV2["updatedAt"] = "2026-12-01T12:00:00Z";
        Dictionary<string, object> req2 = new Dictionary<string, object>();
        req2["routines"] = new List<object> { r1ServerV2 };
        SyncPayload res2 = JscSyncEngine.ExecuteSync(store, user.Id, req2);
        Assert(JscJson.GetString(res2.Routines[0], "name") == "Server Newer v2", "Server accepts newer client update");

        // Stale client tries to overwrite with v1
        Dictionary<string, object> staleClient = new Dictionary<string, object>(r1);
        staleClient["name"] = "Stale Client Overwrite";
        staleClient["version"] = 1;
        staleClient["updatedAt"] = "2026-12-01T09:00:00Z";
        Dictionary<string, object> req3 = new Dictionary<string, object>();
        req3["routines"] = new List<object> { staleClient };
        SyncPayload res3 = JscSyncEngine.ExecuteSync(store, user.Id, req3);
        Assert(res3.Conflicts.Count == 1 && JscJson.GetString(res3.Routines[0], "name") == "Server Newer v2", "Conflict detected and newer server state preserved over stale client");
    }

    private static void RunRateLimitAndJsonTests()
    {
        Console.WriteLine("5. Rate Limit & Malformed Input Validation Tests");
        SlidingWindowRateLimiter.Reset();
        int retryAfter;
        bool ok1 = SlidingWindowRateLimiter.IsAllowed("test-bucket:1.2.3.4", 2, 60, out retryAfter);
        bool ok2 = SlidingWindowRateLimiter.IsAllowed("test-bucket:1.2.3.4", 2, 60, out retryAfter);
        bool blocked = !SlidingWindowRateLimiter.IsAllowed("test-bucket:1.2.3.4", 2, 60, out retryAfter);
        Assert(ok1 && ok2 && blocked && retryAfter >= 1, "Sliding window rate limiter blocks after max requests");

        AssertThrows<ArgumentException>(
            () => JscJson.DeserializeObject("not-json{"),
            "Malformed JSON is rejected"
        );
        AssertThrows<ArgumentException>(
            () => StructuredFileDataStore.ValidateCollectionType("../etc/passwd"),
            "Path traversal collection type is rejected"
        );
    }

    private static void RunEmbedInspectorTests()
    {
        Console.WriteLine("6. SSRF & Frame Embeddability Inspector Tests");
        Uri u;
        string err;
        Assert(!JscEmbedInspector.IsPublicHttpUrl("http://localhost:8017/secret", out u, out err) && err == "ssrf_blocked_host", "Blocks localhost URL for SSRF");
        Assert(!JscEmbedInspector.IsPublicHttpUrl("http://127.0.0.1/admin", out u, out err) && err == "ssrf_blocked_ip", "Blocks 127.0.0.1 loopback IP");
        Assert(!JscEmbedInspector.IsPublicHttpUrl("http://169.254.169.254/latest/meta-data/", out u, out err) && err == "ssrf_blocked_ip", "Blocks cloud metadata IP 169.254.169.254");
        Assert(!JscEmbedInspector.IsPublicHttpUrl("http://192.168.1.10/", out u, out err) && err == "ssrf_blocked_ip", "Blocks private LAN 192.168.x.x");
        Assert(!JscEmbedInspector.IsPublicHttpUrl("file:///etc/passwd", out u, out err) && err == "invalid_scheme", "Blocks non-http(s) schemes");

        EmbedCheckResult r1 = JscEmbedInspector.EvaluateHeaders(200, "SAMEORIGIN", null, "jsctrainer.example");
        Assert(!r1.Embeddable && r1.Reason == "x_frame_options", "Detects X-Frame-Options SAMEORIGIN");

        EmbedCheckResult r2 = JscEmbedInspector.EvaluateHeaders(200, null, "default-src 'self'; frame-ancestors 'none'", "jsctrainer.example");
        Assert(!r2.Embeddable && r2.Reason == "csp_frame_ancestors", "Detects CSP frame-ancestors 'none'");

        EmbedCheckResult r3 = JscEmbedInspector.EvaluateHeaders(200, null, "frame-ancestors https://jsctrainer.example https://partner.test", "jsctrainer.example");
        Assert(r3.Embeddable, "Allows CSP frame-ancestors matching host");

        EmbedCheckResult r4 = JscEmbedInspector.EvaluateHeaders(403, null, null, "jsctrainer.example");
        Assert(!r4.Embeddable && r4.Reason == "http_status_403", "Treats HTTP 403 block as non-embeddable");

        EmbedCheckResult r5 = JscEmbedInspector.EvaluateHeaders(200, null, null, "jsctrainer.example");
        Assert(r5.Embeddable && r5.Reason == "ok", "Allows clean HTTP 200 without framing restrictions");
    }
}

