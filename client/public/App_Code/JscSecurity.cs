using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web;

namespace JSCTrainer.Backend
{
    public interface IJwksProvider
    {
        Dictionary<string, RSAParameters> GetKeys();
    }

    public class GoogleHttpJwksProvider : IJwksProvider
    {
        private const string GoogleCertsUrl = "https://www.googleapis.com/oauth2/v3/certs";
        private static readonly object CacheLock = new object();
        private static Dictionary<string, RSAParameters> _cachedKeys;
        private static DateTime _cacheExpiresAt = DateTime.MinValue;

        public Dictionary<string, RSAParameters> GetKeys()
        {
            lock (CacheLock)
            {
                if (_cachedKeys != null && DateTime.UtcNow < _cacheExpiresAt)
                {
                    return _cachedKeys;
                }

                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                using (WebClient wc = new WebClient())
                {
                    wc.Encoding = Encoding.UTF8;
                    string json = wc.DownloadString(GoogleCertsUrl);
                    Dictionary<string, RSAParameters> parsed = ParseJwks(json);
                    if (parsed.Count == 0)
                    {
                        throw new InvalidOperationException("Google JWKS returned no valid RSA keys.");
                    }

                    int maxAgeSec = 3600;
                    string cacheControl = wc.ResponseHeaders != null ? wc.ResponseHeaders["Cache-Control"] : null;
                    if (!string.IsNullOrEmpty(cacheControl))
                    {
                        Match m = Regex.Match(cacheControl, @"max-age=(\d+)", RegexOptions.IgnoreCase);
                        int parsedAge;
                        if (m.Success && int.TryParse(m.Groups[1].Value, out parsedAge) && parsedAge > 60)
                        {
                            maxAgeSec = parsedAge;
                        }
                    }

                    _cachedKeys = parsed;
                    _cacheExpiresAt = DateTime.UtcNow.AddSeconds(maxAgeSec);
                    return _cachedKeys;
                }
            }
        }

        public static Dictionary<string, RSAParameters> ParseJwks(string jwksJson)
        {
            Dictionary<string, object> root = JscJson.DeserializeObject(jwksJson);
            List<object> keys = JscJson.GetList(root, "keys");
            Dictionary<string, RSAParameters> result = new Dictionary<string, RSAParameters>();
            if (keys == null) return result;

            for (int i = 0; i < keys.Count; i++)
            {
                Dictionary<string, object> k = keys[i] as Dictionary<string, object>;
                if (k == null) continue;
                string kty = JscJson.GetString(k, "kty");
                string kid = JscJson.GetString(k, "kid");
                string n = JscJson.GetString(k, "n");
                string e = JscJson.GetString(k, "e");
                if (kty == "RSA" && !string.IsNullOrEmpty(kid) && !string.IsNullOrEmpty(n) && !string.IsNullOrEmpty(e))
                {
                    RSAParameters rsaParams = new RSAParameters();
                    rsaParams.Modulus = JscSecurity.Base64UrlDecode(n);
                    rsaParams.Exponent = JscSecurity.Base64UrlDecode(e);
                    result[kid] = rsaParams;
                }
            }
            return result;
        }
    }

    public static class SlidingWindowRateLimiter
    {
        private class Bucket
        {
            public readonly Queue<DateTime> Timestamps = new Queue<DateTime>();
        }

        private static readonly object LockObj = new object();
        private static readonly Dictionary<string, Bucket> Buckets = new Dictionary<string, Bucket>();
        private const int MaxTrackedBuckets = 10000;

        public static bool IsAllowed(string key, int maxRequests, int windowSeconds, out int retryAfterSeconds)
        {
            retryAfterSeconds = 0;
            DateTime now = DateTime.UtcNow;
            DateTime cutoff = now.AddSeconds(-windowSeconds);

            lock (LockObj)
            {
                Bucket bucket;
                if (!Buckets.TryGetValue(key, out bucket))
                {
                    if (Buckets.Count >= MaxTrackedBuckets)
                    {
                        CleanupStaleBuckets(cutoff);
                        if (Buckets.Count >= MaxTrackedBuckets)
                        {
                            EvictOldestBuckets(MaxTrackedBuckets / 4);
                        }
                    }
                    bucket = new Bucket();
                    Buckets[key] = bucket;
                }

                while (bucket.Timestamps.Count > 0 && bucket.Timestamps.Peek() < cutoff)
                {
                    bucket.Timestamps.Dequeue();
                }

                if (bucket.Timestamps.Count >= maxRequests)
                {
                    DateTime oldest = bucket.Timestamps.Peek();
                    retryAfterSeconds = Math.Max(1, (int)Math.Ceiling((oldest.AddSeconds(windowSeconds) - now).TotalSeconds));
                    return false;
                }

                bucket.Timestamps.Enqueue(now);

                if (Buckets.Count > 2000)
                {
                    CleanupStaleBuckets(cutoff);
                }
                return true;
            }
        }

        private static void EvictOldestBuckets(int targetRemoveCount)
        {
            List<KeyValuePair<string, DateTime>> entries = new List<KeyValuePair<string, DateTime>>(Buckets.Count);
            foreach (KeyValuePair<string, Bucket> kv in Buckets)
            {
                DateTime ts = kv.Value.Timestamps.Count > 0 ? kv.Value.Timestamps.Peek() : DateTime.MinValue;
                entries.Add(new KeyValuePair<string, DateTime>(kv.Key, ts));
            }
            entries.Sort(delegate(KeyValuePair<string, DateTime> a, KeyValuePair<string, DateTime> b)
            {
                return a.Value.CompareTo(b.Value);
            });
            int removeCount = Math.Min(targetRemoveCount, entries.Count);
            for (int i = 0; i < removeCount; i++)
            {
                Buckets.Remove(entries[i].Key);
            }
        }

        public static void Reset()
        {
            lock (LockObj)
            {
                Buckets.Clear();
            }
        }

        private static void CleanupStaleBuckets(DateTime cutoff)
        {
            List<string> toRemove = new List<string>();
            foreach (KeyValuePair<string, Bucket> kv in Buckets)
            {
                if (kv.Value.Timestamps.Count == 0 || kv.Value.Timestamps.Peek() < cutoff)
                {
                    toRemove.Add(kv.Key);
                }
            }
            for (int i = 0; i < toRemove.Count; i++)
            {
                Buckets.Remove(toRemove[i]);
            }
        }
    }

    public static class JscSecurity
    {
        private static readonly DateTime UnixEpoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        public static IJwksProvider DefaultJwksProvider = new GoogleHttpJwksProvider();

        public static long GetUnixTimeSeconds()
        {
            return (long)(DateTime.UtcNow - UnixEpoch).TotalSeconds;
        }

        public static string Base64UrlEncode(byte[] input)
        {
            return Convert.ToBase64String(input).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        }

        public static byte[] Base64UrlDecode(string input)
        {
            if (string.IsNullOrEmpty(input))
            {
                throw new FormatException("Empty base64url segment.");
            }
            string padded = input.Replace('-', '+').Replace('_', '/');
            switch (padded.Length % 4)
            {
                case 2: padded += "=="; break;
                case 3: padded += "="; break;
                case 0: break;
                default: throw new FormatException("Invalid base64url length.");
            }
            return Convert.FromBase64String(padded);
        }

        public static bool ConstantTimeEquals(byte[] a, byte[] b)
        {
            if (a == null || b == null || a.Length != b.Length) return false;
            int diff = 0;
            for (int i = 0; i < a.Length; i++)
            {
                diff |= (a[i] ^ b[i]);
            }
            return diff == 0;
        }

        public static string ComputeSha256Hex(string input)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(input));
                StringBuilder sb = new StringBuilder(hash.Length * 2);
                for (int i = 0; i < hash.Length; i++)
                {
                    sb.Append(hash[i].ToString("x2", CultureInfo.InvariantCulture));
                }
                return sb.ToString();
            }
        }

        public static string DeriveUserIdFromGoogleSub(string googleSub)
        {
            return "u_" + ComputeSha256Hex("jsctrainer:" + googleSub).Substring(0, 24);
        }

        public static string SanitizeLegacyKey(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return "guest";
            return Regex.Replace(raw.Trim().ToLowerInvariant(), @"[^a-z0-9_]", "_");
        }

        public static VerifiedGoogleUser VerifyGoogleIdToken(
            string idToken,
            string[] allowedAudiences,
            IJwksProvider jwksProvider,
            long? nowUnixOverride)
        {
            if (string.IsNullOrWhiteSpace(idToken))
            {
                throw new UnauthorizedAccessException("Missing Google credential.");
            }

            string[] parts = idToken.Split('.');
            if (parts.Length != 3)
            {
                throw new UnauthorizedAccessException("Malformed Google ID token.");
            }

            Dictionary<string, object> header = JscJson.DeserializeObject(Encoding.UTF8.GetString(Base64UrlDecode(parts[0])));
            Dictionary<string, object> payload = JscJson.DeserializeObject(Encoding.UTF8.GetString(Base64UrlDecode(parts[1])));
            byte[] signature = Base64UrlDecode(parts[2]);

            string alg = JscJson.GetString(header, "alg");
            string kid = JscJson.GetString(header, "kid");
            if (alg != "RS256" || string.IsNullOrEmpty(kid))
            {
                throw new UnauthorizedAccessException("Unsupported Google token header.");
            }

            IJwksProvider provider = jwksProvider ?? DefaultJwksProvider;
            Dictionary<string, RSAParameters> keys = provider.GetKeys();
            RSAParameters rsaParams;
            if (!keys.TryGetValue(kid, out rsaParams))
            {
                throw new UnauthorizedAccessException("Unknown Google signing key.");
            }

            byte[] signedBytes = Encoding.ASCII.GetBytes(parts[0] + "." + parts[1]);
            using (RSACryptoServiceProvider rsa = new RSACryptoServiceProvider())
            {
                rsa.ImportParameters(rsaParams);
                bool validSig = rsa.VerifyData(signedBytes, CryptoConfig.MapNameToOID("SHA256"), signature);
                if (!validSig)
                {
                    throw new UnauthorizedAccessException("Invalid Google token signature.");
                }
            }

            long nowUnix = nowUnixOverride.HasValue ? nowUnixOverride.Value : GetUnixTimeSeconds();
            string iss = JscJson.GetString(payload, "iss");
            if (iss != "https://accounts.google.com" && iss != "accounts.google.com")
            {
                throw new UnauthorizedAccessException("Invalid Google token issuer.");
            }

            string aud = JscJson.GetString(payload, "aud");
            bool audMatched = false;
            if (allowedAudiences != null)
            {
                for (int i = 0; i < allowedAudiences.Length; i++)
                {
                    if (string.Equals(aud, allowedAudiences[i], StringComparison.Ordinal))
                    {
                        audMatched = true;
                        break;
                    }
                }
            }
            if (!audMatched)
            {
                throw new UnauthorizedAccessException("Google token audience mismatch.");
            }

            long exp = JscJson.GetLong(payload, "exp", 0);
            if (exp <= nowUnix - 60)
            {
                throw new UnauthorizedAccessException("Google token has expired.");
            }

            long nbf = JscJson.GetLong(payload, "nbf", 0);
            if (nbf > 0 && nbf > nowUnix + 60)
            {
                throw new UnauthorizedAccessException("Google token is not valid yet.");
            }

            string sub = JscJson.GetString(payload, "sub");
            string email = JscJson.GetString(payload, "email");
            bool emailVerified = JscJson.GetBool(payload, "email_verified", false);
            if (string.IsNullOrWhiteSpace(sub))
            {
                throw new UnauthorizedAccessException("Google token missing subject.");
            }
            if (!string.IsNullOrEmpty(email) && !emailVerified)
            {
                throw new UnauthorizedAccessException("Google email is not verified.");
            }

            VerifiedGoogleUser result = new VerifiedGoogleUser();
            result.Sub = sub;
            result.Email = email ?? "";
            result.EmailVerified = emailVerified;
            result.Name = JscJson.GetString(payload, "name") ?? (string.IsNullOrEmpty(email) ? "Athlete" : email.Split('@')[0]);
            result.Picture = JscJson.GetString(payload, "picture") ?? "";
            return result;
        }

        public static string IssueSessionToken(UserRecord user, string secret, int ttlSeconds, long? nowUnixOverride)
        {
            long now = nowUnixOverride.HasValue ? nowUnixOverride.Value : GetUnixTimeSeconds();
            long exp = now + ttlSeconds;

            Dictionary<string, object> header = new Dictionary<string, object>();
            header["alg"] = "HS256";
            header["typ"] = "JWT";

            Dictionary<string, object> payload = new Dictionary<string, object>();
            payload["iss"] = "jsctrainer";
            payload["aud"] = "jsctrainer-api";
            payload["sub"] = user.Id;
            payload["googleSub"] = user.GoogleSub;
            payload["email"] = user.Email;
            payload["name"] = user.Name;
            payload["ver"] = user.TokenVersion;
            payload["iat"] = now;
            payload["exp"] = exp;
            payload["jti"] = Guid.NewGuid().ToString("N");

            string headerB64 = Base64UrlEncode(Encoding.UTF8.GetBytes(JscJson.Serialize(header)));
            string payloadB64 = Base64UrlEncode(Encoding.UTF8.GetBytes(JscJson.Serialize(payload)));
            string signingInput = headerB64 + "." + payloadB64;

            using (HMACSHA256 hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret)))
            {
                byte[] sig = hmac.ComputeHash(Encoding.ASCII.GetBytes(signingInput));
                return signingInput + "." + Base64UrlEncode(sig);
            }
        }

        public static AuthenticatedSession VerifySessionToken(
            string token,
            string secret,
            IDataStore store,
            long? nowUnixOverride)
        {
            if (string.IsNullOrWhiteSpace(token))
            {
                throw new UnauthorizedAccessException("Authentication token is required.");
            }

            string[] parts = token.Split('.');
            if (parts.Length != 3)
            {
                throw new UnauthorizedAccessException("Malformed session token.");
            }

            byte[] expectedSig;
            using (HMACSHA256 hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret)))
            {
                expectedSig = hmac.ComputeHash(Encoding.ASCII.GetBytes(parts[0] + "." + parts[1]));
            }

            byte[] actualSig;
            try
            {
                actualSig = Base64UrlDecode(parts[2]);
            }
            catch
            {
                throw new UnauthorizedAccessException("Invalid token encoding.");
            }

            if (!ConstantTimeEquals(expectedSig, actualSig))
            {
                throw new UnauthorizedAccessException("Invalid session token signature.");
            }

            Dictionary<string, object> header = JscJson.DeserializeObject(Encoding.UTF8.GetString(Base64UrlDecode(parts[0])));
            Dictionary<string, object> payload = JscJson.DeserializeObject(Encoding.UTF8.GetString(Base64UrlDecode(parts[1])));

            if (JscJson.GetString(header, "alg") != "HS256")
            {
                throw new UnauthorizedAccessException("Invalid session token algorithm.");
            }

            if (JscJson.GetString(payload, "iss") != "jsctrainer" || JscJson.GetString(payload, "aud") != "jsctrainer-api")
            {
                throw new UnauthorizedAccessException("Invalid session token claims.");
            }

            long now = nowUnixOverride.HasValue ? nowUnixOverride.Value : GetUnixTimeSeconds();
            long exp = JscJson.GetLong(payload, "exp", 0);
            if (exp <= now)
            {
                throw new UnauthorizedAccessException("Session token expired.");
            }

            string userId = JscJson.GetString(payload, "sub");
            string jti = JscJson.GetString(payload, "jti");
            int ver = JscJson.GetInt(payload, "ver", -1);

            if (string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(jti))
            {
                throw new UnauthorizedAccessException("Invalid session token identity.");
            }

            if (store.IsTokenRevoked(jti))
            {
                throw new UnauthorizedAccessException("Session token has been revoked.");
            }

            UserRecord user = store.GetUserById(userId);
            if (user == null)
            {
                throw new UnauthorizedAccessException("Account no longer exists.");
            }

            if (user.TokenVersion != ver)
            {
                throw new UnauthorizedAccessException("Session token is no longer valid.");
            }

            AuthenticatedSession session = new AuthenticatedSession();
            session.User = user;
            session.Jti = jti;
            session.ExpiresAtUnix = exp;
            return session;
        }

        public static string ExtractBearerToken(HttpRequest request)
        {
            if (request == null) return null;
            string authHeader = request.Headers["Authorization"];
            if (string.IsNullOrWhiteSpace(authHeader)) return null;
            if (authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                return authHeader.Substring(7).Trim();
            }
            return null;
        }

        public static bool IsCrossUserAttempt(UserRecord authUser, string requestedUserParam)
        {
            if (string.IsNullOrWhiteSpace(requestedUserParam)) return false;
            string cleaned = requestedUserParam.Trim();
            if (string.Equals(cleaned, authUser.Id, StringComparison.OrdinalIgnoreCase)) return false;
            if (string.Equals(cleaned, authUser.GoogleSub, StringComparison.OrdinalIgnoreCase)) return false;
            if (!string.IsNullOrEmpty(authUser.LegacyUserKey) &&
                string.Equals(cleaned, authUser.LegacyUserKey, StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }
            return true;
        }

        public static void ApplySecurityHeaders(HttpContext context)
        {
            HttpResponse res = context.Response;
            res.ContentType = "application/json; charset=utf-8";
            res.Headers["X-Content-Type-Options"] = "nosniff";
            res.Headers["X-Frame-Options"] = "DENY";
            res.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
            res.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
            res.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate";

            string origin = context.Request.Headers["Origin"];
            if (!string.IsNullOrWhiteSpace(origin))
            {
                string[] allowed = JscConfig.GetAllowedCorsOrigins();
                for (int i = 0; i < allowed.Length; i++)
                {
                    if (string.Equals(allowed[i], origin, StringComparison.OrdinalIgnoreCase) || allowed[i] == "*")
                    {
                        res.Headers["Access-Control-Allow-Origin"] = origin;
                        res.Headers["Vary"] = "Origin";
                        break;
                    }
                }
            }
            res.Headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS";
            res.Headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
        }

        public static string ReadValidatedBody(HttpRequest request, int maxBytes)
        {
            if (request.ContentLength > maxBytes)
            {
                throw new InvalidOperationException("PAYLOAD_TOO_LARGE");
            }

            using (MemoryStream ms = new MemoryStream())
            {
                byte[] buffer = new byte[8192];
                int total = 0;
                int read;
                while ((read = request.InputStream.Read(buffer, 0, buffer.Length)) > 0)
                {
                    total += read;
                    if (total > maxBytes)
                    {
                        throw new InvalidOperationException("PAYLOAD_TOO_LARGE");
                    }
                    ms.Write(buffer, 0, read);
                }
                return Encoding.UTF8.GetString(ms.ToArray());
            }
        }

        public static void WriteJsonError(HttpResponse response, int statusCode, string code, string message)
        {
            response.StatusCode = statusCode;
            Dictionary<string, object> err = new Dictionary<string, object>();
            err["success"] = false;
            err["error"] = message;
            err["code"] = code;
            response.Write(JscJson.Serialize(err));
        }

        private static bool IsTrustedProxyIp(string ipText)
        {
            if (string.IsNullOrWhiteSpace(ipText)) return false;
            string clean = ipText.Trim();
            string[] configured = JscConfig.GetTrustedProxyIps();
            for (int i = 0; i < configured.Length; i++)
            {
                if (string.Equals(configured[i], clean, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }

            IPAddress parsed;
            if (!IPAddress.TryParse(clean, out parsed)) return false;
            if (IPAddress.IsLoopback(parsed)) return true;

            if (JscConfig.TrustPrivateNetworkProxies() && JscEmbedInspector.IsPrivateOrReservedIp(parsed))
            {
                return true;
            }
            return false;
        }

        private static string TryNormalizeIp(string candidate)
        {
            if (string.IsNullOrWhiteSpace(candidate)) return null;
            string trimmed = candidate.Trim();
            if (trimmed.Length > 64) return null;
            IPAddress ip;
            return IPAddress.TryParse(trimmed, out ip) ? ip.ToString() : null;
        }

        public static string GetClientIp(HttpRequest request)
        {
            if (request == null) return "unknown";
            string remoteIp = string.IsNullOrWhiteSpace(request.UserHostAddress) ? "unknown" : request.UserHostAddress.Trim();

            // Security best practice: only inspect proxy forwarding headers when the direct socket peer
            // is a trusted loopback or LAN reverse proxy (prevents X-Forwarded-For rate-limit spoofing).
            if (IsTrustedProxyIp(remoteIp))
            {
                string cfIp = TryNormalizeIp(request.Headers["CF-Connecting-IP"]);
                if (!string.IsNullOrEmpty(cfIp))
                {
                    return cfIp;
                }

                string fwd = request.Headers["X-Forwarded-For"];
                if (!string.IsNullOrWhiteSpace(fwd))
                {
                    // Walk right-to-left to pick the closest untrusted client IP appended by our proxy,
                    // ignoring any forged leftmost entries injected by the caller.
                    string[] parts = fwd.Split(',');
                    for (int i = parts.Length - 1; i >= 0; i--)
                    {
                        string normalized = TryNormalizeIp(parts[i]);
                        if (string.IsNullOrEmpty(normalized)) continue;
                        if (!IsTrustedProxyIp(normalized))
                        {
                            return normalized;
                        }
                    }
                }
            }

            return TryNormalizeIp(remoteIp) ?? "unknown";
        }
    }
}

