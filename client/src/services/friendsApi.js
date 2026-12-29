/**
 * Authenticated Client for JSCTrainer Friends, Feed, Kudos, Weekly Leaderboard & Direct Routine Inbox (/api/friends.ashx)
 */
import { getAuthToken } from '../api';

async function requestFriends(method, query = '', body = null) {
  const token = getAuthToken();
  if (!token) {
    throw new Error('Sign in with Google to use Social features.');
  }

  const url = `/api/friends.ashx${query ? `?${query}` : ''}`;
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
    throw new Error(data.message || data.error || `Social request failed (${res.status})`);
  }
  return data;
}

export async function getSocialOverview() {
  return requestFriends('GET', 'action=overview');
}

export async function listFriends() {
  return requestFriends('GET', 'action=list');
}

export async function searchSocialUsers(query) {
  const params = new URLSearchParams({ action: 'search', q: query || '' });
  const data = await requestFriends('GET', params.toString());
  return Array.isArray(data.users) ? data.users : [];
}

export async function sendFriendRequest({ handle = '', email = '' } = {}) {
  return requestFriends('POST', 'action=request', { handle, email });
}

export async function respondFriendRequest(friendshipId, decision) {
  return requestFriends('POST', 'action=respond', { friendshipId, decision });
}

export async function removeFriend(friendshipId) {
  return requestFriends('POST', 'action=remove', { friendshipId });
}

export async function getFriendsFeed() {
  const data = await requestFriends('GET', 'action=feed');
  return Array.isArray(data.feed) ? data.feed : [];
}

export async function toggleFeedKudos(ownerUserId, sessionId) {
  return requestFriends('POST', 'action=kudos', { ownerUserId, sessionId });
}

export async function getWeeklyLeaderboard() {
  const data = await requestFriends('GET', 'action=leaderboard');
  return Array.isArray(data.rows) ? data.rows : [];
}

export async function getDirectInbox() {
  const data = await requestFriends('GET', 'action=inbox');
  return Array.isArray(data.items) ? data.items : [];
}

export async function sendRoutineToFriend({ toUserId, message = '', sanitizedPayload }) {
  return requestFriends('POST', 'action=send_routine', {
    toUserId,
    message,
    ...sanitizedPayload
  });
}

export async function updateDirectInboxStatus(shareId, status) {
  return requestFriends('POST', 'action=inbox_status', { shareId, status });
}
