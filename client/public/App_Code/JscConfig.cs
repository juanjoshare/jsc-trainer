using System;
using System.Collections.Generic;
using System.Configuration;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web;

namespace JSCTrainer.Backend
{
    public static class JscConfig
    {
        private static readonly object SecretLock = new object();
        private static string _cachedSecret;

        public static string GetSetting(string key, string fallback)
        {
            string envKey = "JSCTRAINER_" + key.ToUpperInvariant();
            string envVal = Environment.GetEnvironmentVariable(envKey);
            if (!string.IsNullOrWhiteSpace(envVal))
            {
                return envVal.Trim();
            }

            try
            {
                string cfgVal = ConfigurationManager.AppSettings[key];
                if (!string.IsNullOrWhiteSpace(cfgVal))
                {
                    return cfgVal.Trim();
                }
            }
            catch
            {
                // Ignore if running outside standard AppDomain config
            }

            return fallback;
        }

        public static string[] GetAllowedGoogleClientIds()
        {
            string raw = GetSetting(
                "GoogleClientId",
                "503799406164-qadm00fj25hsb4f6lci9hfm5v0dfoiap.apps.googleusercontent.com"
            );
            return SplitCsv(raw);
        }

        public static string[] GetAllowedCorsOrigins()
        {
            string raw = GetSetting(
                "AllowedCorsOrigins",
                "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://192.168.0.177:8017,capacitor://localhost,http://localhost,https://localhost"
            );
            return SplitCsv(raw);
        }

        public static string[] GetTrustedProxyIps()
        {
            string raw = GetSetting("TrustedProxyIps", "127.0.0.1,::1");
            return SplitCsv(raw);
        }

        public static bool TrustPrivateNetworkProxies()
        {
            string raw = GetSetting("TrustPrivateNetworkProxies", "true");
            return string.Equals(raw, "true", StringComparison.OrdinalIgnoreCase);
        }

        public static int GetSessionTtlSeconds()
        {
            int val;
            if (int.TryParse(GetSetting("SessionTtlSeconds", "604800"), out val) && val > 60)
            {
                return val;
            }
            return 604800; // 7 days
        }

        public static int GetMaxPayloadBytes()
        {
            int val;
            if (int.TryParse(GetSetting("MaxPayloadBytes", "10485760"), out val) && val > 1024)
            {
                return val;
            }
            return 10485760; // 10 MB
        }

        public static bool RequireHttps()
        {
            string raw = GetSetting("RequireHttps", "false");
            return string.Equals(raw, "true", StringComparison.OrdinalIgnoreCase);
        }

        public static string GetSqlConnectionString()
        {
            try
            {
                ConnectionStringSettings cs = ConfigurationManager.ConnectionStrings["JSCTrainerDb"];
                if (cs != null && !string.IsNullOrWhiteSpace(cs.ConnectionString))
                {
                    return cs.ConnectionString;
                }
            }
            catch
            {
                // Ignore outside Web context
            }
            return null;
        }

        public static string ResolveAppDataPath(HttpContext context)
        {
            string overrideDir = Environment.GetEnvironmentVariable("JSCTRAINER_APPDATA_DIR");
            if (!string.IsNullOrWhiteSpace(overrideDir))
            {
                return overrideDir;
            }

            if (context != null && context.Server != null)
            {
                return context.Server.MapPath("~/App_Data");
            }

            return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "App_Data");
        }

        public static string GetAuthSecret(string appDataDir)
        {
            string envSecret = Environment.GetEnvironmentVariable("JSCTRAINER_AUTH_SECRET");
            if (!string.IsNullOrWhiteSpace(envSecret) && envSecret.Length >= 32)
            {
                return envSecret.Trim();
            }

            string cfgSecret = GetSetting("AuthSessionSecret", "");
            if (!string.IsNullOrWhiteSpace(cfgSecret) &&
                !cfgSecret.StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase) &&
                cfgSecret.Length >= 32)
            {
                return cfgSecret;
            }

            lock (SecretLock)
            {
                if (!string.IsNullOrEmpty(_cachedSecret))
                {
                    return _cachedSecret;
                }

                if (!Directory.Exists(appDataDir))
                {
                    Directory.CreateDirectory(appDataDir);
                }

                string secretFile = Path.Combine(appDataDir, ".auth_secret");
                if (File.Exists(secretFile))
                {
                    string existing = File.ReadAllText(secretFile, Encoding.UTF8).Trim();
                    if (existing.Length >= 32)
                    {
                        _cachedSecret = existing;
                        return _cachedSecret;
                    }
                }

                byte[] bytes = new byte[48];
                using (RNGCryptoServiceProvider rng = new RNGCryptoServiceProvider())
                {
                    rng.GetBytes(bytes);
                }
                _cachedSecret = Convert.ToBase64String(bytes);
                File.WriteAllText(secretFile, _cachedSecret, Encoding.UTF8);
                return _cachedSecret;
            }
        }

        private static string[] SplitCsv(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return new string[0];
            string[] parts = raw.Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries);
            List<string> list = new List<string>();
            for (int i = 0; i < parts.Length; i++)
            {
                string trimmed = parts[i].Trim();
                if (!string.IsNullOrEmpty(trimmed))
                {
                    list.Add(trimmed);
                }
            }
            return list.ToArray();
        }
    }
}

