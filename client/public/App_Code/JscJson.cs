using System;
using System.Collections;
using System.Collections.Generic;
using System.Web.Script.Serialization;

namespace JSCTrainer.Backend
{
    public static class JscJson
    {
        public static JavaScriptSerializer CreateSerializer()
        {
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 16777216;
            serializer.RecursionLimit = 100;
            return serializer;
        }

        public static string Serialize(object value)
        {
            return CreateSerializer().Serialize(value);
        }

        public static object DeserializeAny(string json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                throw new ArgumentException("Empty JSON payload.");
            }
            try
            {
                return CreateSerializer().DeserializeObject(json);
            }
            catch (ArgumentException)
            {
                throw;
            }
            catch (Exception ex)
            {
                throw new ArgumentException("Malformed JSON payload: " + ex.Message);
            }
        }

        public static Dictionary<string, object> DeserializeObject(string json)
        {
            object parsed = DeserializeAny(json);
            Dictionary<string, object> dict = parsed as Dictionary<string, object>;
            if (dict == null)
            {
                throw new ArgumentException("JSON root must be an object.");
            }
            return dict;
        }

        public static string GetString(IDictionary<string, object> dict, string key, string fallback = null)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return fallback;
            return Convert.ToString(dict[key]);
        }

        public static int GetInt(IDictionary<string, object> dict, string key, int fallback = 0)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return fallback;
            try
            {
                return Convert.ToInt32(dict[key]);
            }
            catch
            {
                return fallback;
            }
        }

        public static long GetLong(IDictionary<string, object> dict, string key, long fallback = 0)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return fallback;
            try
            {
                return Convert.ToInt64(dict[key]);
            }
            catch
            {
                return fallback;
            }
        }

        public static double GetDouble(IDictionary<string, object> dict, string key, double fallback = 0)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return fallback;
            try
            {
                return Convert.ToDouble(dict[key]);
            }
            catch
            {
                return fallback;
            }
        }

        public static bool GetBool(IDictionary<string, object> dict, string key, bool fallback = false)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return fallback;
            try
            {
                return Convert.ToBoolean(dict[key]);
            }
            catch
            {
                return fallback;
            }
        }

        public static Dictionary<string, object> GetDict(IDictionary<string, object> dict, string key)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return null;
            return dict[key] as Dictionary<string, object>;
        }

        public static List<object> GetList(IDictionary<string, object> dict, string key)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return null;
            object raw = dict[key];
            object[] arr = raw as object[];
            if (arr != null)
            {
                return new List<object>(arr);
            }
            ArrayList al = raw as ArrayList;
            if (al != null)
            {
                List<object> list = new List<object>();
                foreach (object item in al) list.Add(item);
                return list;
            }
            return raw as List<object>;
        }
    }
}
