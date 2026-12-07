using System;
using System.Web;

namespace JSCTrainer.Backend
{
    public static class JscRequestPipeline
    {
        public static bool BeginApiRequest(HttpContext context, string rateBucket, int maxRequestsPerMin)
        {
            JscSecurity.ApplySecurityHeaders(context);

            if (string.Equals(context.Request.HttpMethod, "OPTIONS", StringComparison.OrdinalIgnoreCase))
            {
                context.Response.StatusCode = 200;
                return false;
            }

            if (JscConfig.RequireHttps() && !context.Request.IsSecureConnection)
            {
                string proto = context.Request.Headers["X-Forwarded-Proto"];
                if (!string.Equals(proto, "https", StringComparison.OrdinalIgnoreCase))
                {
                    JscSecurity.WriteJsonError(context.Response, 403, "https_required", "HTTPS is required.");
                    return false;
                }
            }

            string ip = JscSecurity.GetClientIp(context.Request);
            int retryAfter;
            if (!SlidingWindowRateLimiter.IsAllowed(rateBucket + ":" + ip, maxRequestsPerMin, 60, out retryAfter))
            {
                context.Response.Headers["Retry-After"] = retryAfter.ToString();
                JscSecurity.WriteJsonError(context.Response, 429, "rate_limited", "Too many requests. Please try again shortly.");
                return false;
            }

            return true;
        }

        public static AuthenticatedSession RequireAuth(HttpContext context, IDataStore store, string appDataDir)
        {
            string token = JscSecurity.ExtractBearerToken(context.Request);
            if (string.IsNullOrWhiteSpace(token))
            {
                JscSecurity.WriteJsonError(context.Response, 401, "unauthorized", "Authentication token is required.");
                return null;
            }

            try
            {
                string secret = JscConfig.GetAuthSecret(appDataDir);
                AuthenticatedSession session = JscSecurity.VerifySessionToken(token, secret, store, null);

                string queryUser = context.Request.QueryString["user"];
                if (JscSecurity.IsCrossUserAttempt(session.User, queryUser))
                {
                    JscSecurity.WriteJsonError(context.Response, 403, "forbidden", "Cross-user access is forbidden.");
                    return null;
                }

                return session;
            }
            catch (UnauthorizedAccessException ex)
            {
                JscSecurity.WriteJsonError(context.Response, 401, "unauthorized", ex.Message);
                return null;
            }
        }

        public static string ReadBodyOrError(HttpContext context)
        {
            try
            {
                return JscSecurity.ReadValidatedBody(context.Request, JscConfig.GetMaxPayloadBytes());
            }
            catch (InvalidOperationException ex)
            {
                if (ex.Message == "PAYLOAD_TOO_LARGE")
                {
                    JscSecurity.WriteJsonError(context.Response, 413, "payload_too_large", "Request payload exceeds maximum allowed size.");
                    return null;
                }
                JscSecurity.WriteJsonError(context.Response, 400, "invalid_body", "Unable to read request body.");
                return null;
            }
        }
    }
}

