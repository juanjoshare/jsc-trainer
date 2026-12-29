/**
 * Authenticated Client for JSCTrainer Social Community & Creator Profiles (/api/community.ashx)
 */
import { getAuthToken } from '../api';

const PROFILE_CACHE_KEY = 'rt_social_profile_cache_v1';

async function requestCommunity(method, query = '', body = null) {
  const token = getAuthToken();
  if (!token) {
    throw new Error('Sign in with Google to use Community features.');
  }

  const url = `/api/community.ashx${query ? `?${query}` : ''}`;
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== null ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body !== null ? { body: JSON.stringify(body) } : {})
  };

  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.message || data.error || `Community request failed (${res.status})`);
  }
  return data;
}

export async function listCommunityRoutines({ discipline = 'all', q = '', sort = 'popular', limit = 50 } = {}) {
  const params = new URLSearchParams({
    action: 'list',
    discipline,
    q,
    sort,
    limit: String(limit)
  });
  return requestCommunity('GET', params.toString());
}

export async function getCommunityRoutineDetail(id) {
  const params = new URLSearchParams({ action: 'detail', id });
  const data = await requestCommunity('GET', params.toString());
  return data.routine;
}

export async function getMySocialProfile() {
  try {
    const data = await requestCommunity('GET', 'action=me');
    if (typeof localStorage !== 'undefined' && data?.profile) {
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(data));
    }
    return data;
  } catch (err) {
    if (typeof localStorage !== 'undefined') {
      const cached = localStorage.getItem(PROFILE_CACHE_KEY);
      if (cached) {
        try {
          return { ...JSON.parse(cached), fromCache: true };
        } catch {
          // ignore
        }
      }
    }
    throw err;
  }
}

export async function getCreatorProfileByHandle(handle) {
  const params = new URLSearchParams({ action: 'profile', handle });
  return requestCommunity('GET', params.toString());
}

export async function updateMySocialProfile(patch) {
  const data = await requestCommunity('POST', 'action=profile', patch);
  if (typeof localStorage !== 'undefined' && data?.profile) {
    try {
      const prev = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || '{}');
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({ ...prev, profile: data.profile }));
    } catch {
      // ignore
    }
  }
  return data.profile;
}

export async function publishRoutineToCommunity(sanitizedPayload) {
  const data = await requestCommunity('POST', 'action=publish', sanitizedPayload);
  return data.routine;
}

export async function unpublishRoutineFromCommunity({ id = '', sourceRoutineId = '' } = {}) {
  return requestCommunity('POST', 'action=unpublish', { id, sourceRoutineId });
}

export async function toggleCommunityLike(id) {
  return requestCommunity('POST', 'action=like', { id });
}

export async function recordCommunityClone(id) {
  return requestCommunity('POST', 'action=clone', { id });
}

export async function reportCommunityRoutine(id) {
  return requestCommunity('POST', 'action=report', { id });
}
