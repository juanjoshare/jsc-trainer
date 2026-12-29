using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace JSCTrainer.Backend
{
    public class EmbedCheckResult
    {
        public bool Embeddable;
        public string Reason;
        public int StatusCode;
        public string FinalUrl;
    }

    public static class JscEmbedInspector
    {
        private const int TimeoutMs = 3500;
        private const int MaxRedirects = 4;

        public static bool IsPublicHttpUrl(string rawUrl, out Uri uri, out string errorReason)
        {
            uri = null;
            errorReason = null;

            if (string.IsNullOrWhiteSpace(rawUrl) || rawUrl.Length > 2048)
            {
                errorReason = "invalid_url";
                return false;
            }

            if (!Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out uri))
            {
                errorReason = "invalid_url";
                return false;
            }

            if (!string.Equals(uri.Scheme, "http", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase))
            {
                errorReason = "invalid_scheme";
                return false;
            }

            // Restrict outbound probes strictly to standard web ports 80 / 443 to prevent internal port scanning
            if (uri.Port != 80 && uri.Port != 443)
            {
                errorReason = "disallowed_port";
                return false;
            }

            if (!string.IsNullOrEmpty(uri.UserInfo) || string.IsNullOrWhiteSpace(uri.DnsSafeHost))
            {
                errorReason = "invalid_host";
                return false;
            }

            string host = uri.DnsSafeHost.Trim().ToLowerInvariant();
            if (host == "localhost" ||
                host.EndsWith(".local", StringComparison.Ordinal) ||
                host.EndsWith(".internal", StringComparison.Ordinal) ||
                host.EndsWith(".localhost", StringComparison.Ordinal))
            {
                errorReason = "ssrf_blocked_host";
                return false;
            }

            IPAddress directIp;
            if (IPAddress.TryParse(host, out directIp))
            {
                if (IsPrivateOrReservedIp(directIp))
                {
                    errorReason = "ssrf_blocked_ip";
                    return false;
                }
                return true;
            }

            try
            {
                IPAddress[] addresses = Dns.GetHostAddresses(host);
                if (addresses == null || addresses.Length == 0)
                {
                    errorReason = "dns_unresolved";
                    return false;
                }
                for (int i = 0; i < addresses.Length; i++)
                {
                    if (IsPrivateOrReservedIp(addresses[i]))
                    {
                        errorReason = "ssrf_blocked_ip";
                        return false;
                    }
                }
            }
            catch (Exception)
            {
                errorReason = "dns_lookup_failed";
                return false;
            }

            return true;
        }

        public static bool IsPrivateOrReservedIp(IPAddress ip)
        {
            if (ip == null) return true;
            if (IPAddress.IsLoopback(ip)) return true;

            if (ip.IsIPv4MappedToIPv6)
            {
                ip = ip.MapToIPv4();
            }

            byte[] bytes = ip.GetAddressBytes();
            if (ip.AddressFamily == AddressFamily.InterNetwork && bytes.Length == 4)
            {
                int b0 = bytes[0];
                int b1 = bytes[1];
                if (b0 == 0) return true;                          // 0.0.0.0/8
                if (b0 == 10) return true;                         // 10.0.0.0/8
                if (b0 == 127) return true;                        // 127.0.0.0/8
                if (b0 == 169 && b1 == 254) return true;           // 169.254.0.0/16 (link-local + cloud metadata)
                if (b0 == 172 && b1 >= 16 && b1 <= 31) return true;// 172.16.0.0/12
                if (b0 == 192 && b1 == 168) return true;           // 192.168.0.0/16
                if (b0 == 100 && b1 >= 64 && b1 <= 127) return true;// 100.64.0.0/10 CGNAT
                if (b0 >= 224) return true;                        // Multicast / reserved
                return false;
            }

            if (ip.AddressFamily == AddressFamily.InterNetworkV6)
            {
                if (ip.Equals(IPAddress.IPv6Any) || ip.Equals(IPAddress.IPv6Loopback) || ip.Equals(IPAddress.IPv6None))
                {
                    return true;
                }
                if (ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast)
                {
                    return true;
                }
                // Unique Local Addresses fc00::/7
                if ((bytes[0] & 0xFE) == 0xFC) return true;
                // 6to4 (2002::/16), Teredo (2001:0000::/32), Documentation (2001:db8::/32), Discard-Only (0100::/64)
                if (bytes.Length == 16)
                {
                    if (bytes[0] == 0x20 && bytes[1] == 0x02) return true;
                    if (bytes[0] == 0x20 && bytes[1] == 0x01 && bytes[2] == 0x00 && bytes[3] == 0x00) return true;
                    if (bytes[0] == 0x20 && bytes[1] == 0x01 && bytes[2] == 0x0d && bytes[3] == 0xb8) return true;
                    if (bytes[0] == 0x01 && bytes[1] == 0x00) return true;
                }
            }

            return false;
        }

        public static EmbedCheckResult EvaluateHeaders(int statusCode, string xFrameOptions, string contentSecurityPolicy, string requestOriginHost)
        {
            string xfo = (xFrameOptions ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(xfo))
            {
                string upper = xfo.ToUpperInvariant();
                if (upper.Contains("DENY") || upper.Contains("SAMEORIGIN") || upper.Contains("ALLOW-FROM"))
                {
                    return new EmbedCheckResult
                    {
                        Embeddable = false,
                        Reason = "x_frame_options",
                        StatusCode = statusCode
                    };
                }
            }

            string csp = (contentSecurityPolicy ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(csp))
            {
                Match m = Regex.Match(csp, @"(?:^|;)\s*frame-ancestors\s+([^;]+)", RegexOptions.IgnoreCase);
                if (m.Success)
                {
                    string ancestors = m.Groups[1].Value.Trim().ToLowerInvariant();
                    bool allowsExternalFrame = false;
                    string[] tokens = ancestors.Split(new[] { ' ', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                    for (int i = 0; i < tokens.Length; i++)
                    {
                        string tok = tokens[i];
                        if (tok == "*" || tok == "https:" || tok == "http:")
                        {
                            allowsExternalFrame = true;
                            break;
                        }
                        if (!string.IsNullOrEmpty(requestOriginHost) && tok.Contains(requestOriginHost.ToLowerInvariant()))
                        {
                            allowsExternalFrame = true;
                            break;
                        }
                    }

                    if (!allowsExternalFrame)
                    {
                        return new EmbedCheckResult
                        {
                            Embeddable = false,
                            Reason = "csp_frame_ancestors",
                            StatusCode = statusCode
                        };
                    }
                }
            }

            if (statusCode == 401 || statusCode == 403 || statusCode == 451)
            {
                return new EmbedCheckResult
                {
                    Embeddable = false,
                    Reason = "http_status_" + statusCode,
                    StatusCode = statusCode
                };
            }

            return new EmbedCheckResult
            {
                Embeddable = true,
                Reason = "ok",
                StatusCode = statusCode
            };
        }

        public static EmbedCheckResult ProbeUrl(string rawUrl, string requestOriginHost)
        {
            Uri currentUri;
            string urlErr;
            if (!IsPublicHttpUrl(rawUrl, out currentUri, out urlErr))
            {
                throw new ArgumentException("Invalid or disallowed URL (" + urlErr + ").");
            }

            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;

            for (int hop = 0; hop <= MaxRedirects; hop++)
            {
                Uri validatedHop;
                string hopErr;
                if (!IsPublicHttpUrl(currentUri.AbsoluteUri, out validatedHop, out hopErr))
                {
                    throw new ArgumentException("Redirect target disallowed (" + hopErr + ").");
                }

                HttpWebResponse resp = SendHeaderProbe(validatedHop, "HEAD");
                try
                {
                    if ((int)resp.StatusCode == 405 || (int)resp.StatusCode == 501)
                    {
                        resp.Close();
                        resp = SendHeaderProbe(validatedHop, "GET");
                    }

                    int code = (int)resp.StatusCode;
                    string loc = resp.Headers != null ? resp.Headers["Location"] : null;
                    if (code >= 300 && code < 400 && !string.IsNullOrWhiteSpace(loc))
                    {
                        Uri nextUri;
                        if (!Uri.TryCreate(validatedHop, loc.Trim(), out nextUri))
                        {
                            return new EmbedCheckResult { Embeddable = true, Reason = "redirect_unparsed", StatusCode = code, FinalUrl = validatedHop.AbsoluteUri };
                        }
                        currentUri = nextUri;
                        continue;
                    }

                    string xfo = resp.Headers != null ? resp.Headers["X-Frame-Options"] : null;
                    string csp = resp.Headers != null ? resp.Headers["Content-Security-Policy"] : null;
                    EmbedCheckResult evaluated = EvaluateHeaders(code, xfo, csp, requestOriginHost);
                    evaluated.FinalUrl = validatedHop.AbsoluteUri;
                    return evaluated;
                }
                finally
                {
                    if (resp != null) resp.Close();
                }
            }

            return new EmbedCheckResult
            {
                Embeddable = true,
                Reason = "too_many_redirects",
                StatusCode = 0,
                FinalUrl = currentUri.AbsoluteUri
            };
        }

        private static HttpWebResponse SendHeaderProbe(Uri target, string method)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(target);
            req.Method = method;
            req.AllowAutoRedirect = false;
            req.Timeout = TimeoutMs;
            req.ReadWriteTimeout = TimeoutMs;
            req.MaximumResponseHeadersLength = 16; // 16 KB header cap
            req.AutomaticDecompression = DecompressionMethods.None;
            req.UserAgent = "Mozilla/5.0 (compatible; JSCTrainer/2.0)";

            try
            {
                return (HttpWebResponse)req.GetResponse();
            }
            catch (WebException wex)
            {
                HttpWebResponse errResp = wex.Response as HttpWebResponse;
                if (errResp != null)
                {
                    return errResp;
                }
                throw;
            }
        }
    }
}
