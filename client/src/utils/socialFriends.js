/**
 * Pure Social Phase 2 Utilities:
 * - Weekly Leaderboard sorting & rank medals
 * - Achievement Badges unlocked from user stats
 * - WhatsApp & Email personal invite link builders
 */

export function sortLeaderboardRows(rows = [], metric = 'minutes') {
  const safe = Array.isArray(rows) ? [...rows] : [];
  const key =
    metric === 'sessions'
      ? 'weekSessions'
      : metric === 'streak'
      ? 'currentStreak'
      : 'weekMinutes';

  safe.sort((a, b) => {
    const diff = (Number(b?.[key]) || 0) - (Number(a?.[key]) || 0);
    if (diff !== 0) return diff;
    const tieMin = (Number(b?.weekMinutes) || 0) - (Number(a?.weekMinutes) || 0);
    if (tieMin !== 0) return tieMin;
    return (Number(b?.weekSessions) || 0) - (Number(a?.weekSessions) || 0);
  });

  const maxVal = Math.max(1, ...safe.map((r) => Number(r?.[key]) || 0));

  return safe.map((row, idx) => ({
    ...row,
    rank: idx + 1,
    medal: idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`,
    metricValue: Number(row?.[key]) || 0,
    barPct: Math.min(100, Math.max(4, Math.round(((Number(row?.[key]) || 0) / maxVal) * 100)))
  }));
}

/**
 * Derives unlocked achievement badges from a creator/friend's detailed stats object.
 */
export function computeAchievementBadges(stats, lang = 'en') {
  if (!stats || typeof stats !== 'object') return [];
  const isEs = lang === 'es';
  const totalSessions = Number(stats.totalSessions) || 0;
  const totalMinutes = Number(stats.totalMinutes) || 0;
  const bestStreak = Math.max(Number(stats.bestStreak) || 0, Number(stats.currentStreak) || 0);
  const bestBpm = Number(stats.bestBpm) || 0;
  const stopwatchSessions = Number(stats.stopwatchSessions) || 0;

  const catalog = [
    {
      id: 'first_session',
      icon: '🚀',
      title: isEs ? 'Primer Paso' : 'First Step',
      desc: isEs ? '1+ sesión completada' : '1+ completed session',
      unlocked: totalSessions >= 1
    },
    {
      id: 'ten_sessions',
      icon: '🏅',
      title: isEs ? 'Constancia 10×' : '10× Consistent',
      desc: isEs ? '10+ sesiones completadas' : '10+ completed sessions',
      unlocked: totalSessions >= 10
    },
    {
      id: 'streak_7',
      icon: '🔥',
      title: isEs ? 'Racha 7 días' : '7-Day Streak',
      desc: isEs ? '7 días seguidos activo' : '7 consecutive active days',
      unlocked: bestStreak >= 7
    },
    {
      id: 'hours_5',
      icon: '⏱️',
      title: isEs ? 'Club +5 horas' : '5+ Hours Club',
      desc: isEs ? '300+ minutos entrenados' : '300+ minutes trained',
      unlocked: totalMinutes >= 300
    },
    {
      id: 'bpm_master',
      icon: '🥁',
      title: isEs ? 'Maestro del Tempo' : 'Tempo Master',
      desc: bestBpm > 0 ? `${bestBpm} BPM` : isEs ? 'Sesiones con metrónomo' : 'Metronome sessions',
      unlocked: bestBpm >= 100
    },
    {
      id: 'free_tracker',
      icon: '⚡',
      title: isEs ? 'Ritmo Libre' : 'Free Flow',
      desc: isEs ? 'Usa el Cronómetro libre' : 'Uses Free Stopwatch',
      unlocked: stopwatchSessions >= 1
    }
  ];

  return catalog;
}

/**
 * Builds personal invite URL + pre-filled WhatsApp and Email (mailto:) URLs.
 */
export function buildFriendInviteLinks({ handle = '', displayName = '', origin = '', email = '', lang = 'en' } = {}) {
  const cleanHandle = String(handle || '').trim().replace(/^@+/, '');
  const baseOrigin = String(origin || 'https://jsctrainer.app').replace(/\/+$/, '');
  const inviteUrl = cleanHandle ? `${baseOrigin}/profile/${encodeURIComponent(cleanHandle)}?invite=1` : baseOrigin;
  const isEs = lang === 'es';
  const senderLabel = displayName || (cleanHandle ? `@${cleanHandle}` : 'JSCTrainer');

  const text = isEs
    ? `¡Hola! Entreno y practico con JSCTrainer. Agrégame como amigo (@${cleanHandle}) para compartir rutinas y ver nuestros retos semanales: ${inviteUrl}`
    : `Hey! I train & practice with JSCTrainer. Add me as a friend (@${cleanHandle}) to share routines and track weekly streaks together: ${inviteUrl}`;

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;

  const subject = isEs
    ? `${senderLabel} te invita a entrenar juntos en JSCTrainer`
    : `${senderLabel} invited you to train together on JSCTrainer`;

  const body = isEs
    ? `¡Hola!\n\nTe invito a conectarte conmigo en JSCTrainer (@${cleanHandle}) para compartir rutinas de entrenamiento o práctica musical, ver logros y motivarnos con el ranking semanal.\n\nEntra aquí para añadirme como amigo:\n${inviteUrl}\n`
    : `Hi!\n\nJoin me on JSCTrainer (@${cleanHandle}) to share interval & music practice routines, view achievements, and stay consistent on the weekly leaderboard.\n\nOpen this link to add me as a friend:\n${inviteUrl}\n`;

  const cleanEmail = String(email || '').trim();
  const mailtoUrl = `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return {
    inviteUrl,
    shareText: text,
    whatsappUrl,
    mailtoUrl
  };
}
