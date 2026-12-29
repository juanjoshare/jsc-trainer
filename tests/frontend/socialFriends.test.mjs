import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sortLeaderboardRows,
  computeAchievementBadges,
  buildFriendInviteLinks
} from '../../client/src/utils/socialFriends.js';
import { isAdAllowedOnRoute } from '../../client/src/services/adsPolicy.js';

test('sortLeaderboardRows ranks friends cleanly by minutes, sessions, and streak with medals', () => {
  const rows = [
    { userId: 'u1', handle: 'ana', weekMinutes: 45, weekSessions: 5, currentStreak: 2 },
    { userId: 'u2', handle: 'juanjo', weekMinutes: 120, weekSessions: 4, currentStreak: 9 },
    { userId: 'u3', handle: 'luis', weekMinutes: 80, weekSessions: 2, currentStreak: 1 }
  ];

  const byMinutes = sortLeaderboardRows(rows, 'minutes');
  assert.equal(byMinutes[0].handle, 'juanjo');
  assert.equal(byMinutes[0].medal, '🥇');
  assert.equal(byMinutes[0].barPct, 100);
  assert.equal(byMinutes[1].handle, 'luis');
  assert.equal(byMinutes[1].medal, '🥈');

  const bySessions = sortLeaderboardRows(rows, 'sessions');
  assert.equal(bySessions[0].handle, 'ana');
  assert.equal(bySessions[0].metricValue, 5);

  const byStreak = sortLeaderboardRows(rows, 'streak');
  assert.equal(byStreak[0].handle, 'juanjo');
  assert.equal(byStreak[0].metricValue, 9);
});

test('computeAchievementBadges unlocks expected milestones from detailed stats', () => {
  const badges = computeAchievementBadges(
    {
      totalSessions: 14,
      totalMinutes: 360,
      currentStreak: 3,
      bestStreak: 8,
      bestBpm: 118,
      stopwatchSessions: 2
    },
    'es'
  );
  assert.equal(badges.length, 6);
  assert.equal(badges.filter((b) => b.unlocked).length, 6);

  const newbie = computeAchievementBadges({ totalSessions: 1, totalMinutes: 10, bestStreak: 1, bestBpm: 0, stopwatchSessions: 0 }, 'en');
  assert.equal(newbie.filter((b) => b.unlocked).length, 1);
  assert.equal(newbie.find((b) => b.id === 'first_session').unlocked, true);
});

test('buildFriendInviteLinks generates WhatsApp and Email mailto invite links with personal profile URL', () => {
  const links = buildFriendInviteLinks({
    handle: '@juanjo_gtr',
    displayName: 'Juanjo',
    origin: 'http://192.168.0.177:8017/',
    email: 'amigo@example.com',
    lang: 'es'
  });

  assert.equal(links.inviteUrl, 'http://192.168.0.177:8017/profile/juanjo_gtr?invite=1');
  assert.ok(links.whatsappUrl.startsWith('https://wa.me/?text='));
  assert.ok(links.whatsappUrl.includes(encodeURIComponent(links.inviteUrl)));
  assert.ok(links.mailtoUrl.startsWith('mailto:amigo%40example.com?subject='));
  assert.ok(links.mailtoUrl.includes(encodeURIComponent(links.inviteUrl)));
  assert.equal(isAdAllowedOnRoute('/social'), true);
});
