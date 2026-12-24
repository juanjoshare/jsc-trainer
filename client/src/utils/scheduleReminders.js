/**
 * Schedule Reminder Utilities — RFC 5545 .ics Recurring Calendar Export & Native Reminder Payloads
 */
import { calculateRoutineDuration } from './routineCalculations.js';

const ICS_DAY_MAP = {
  mon: 'MO',
  tue: 'TU',
  wed: 'WE',
  thu: 'TH',
  fri: 'FR',
  sat: 'SA',
  sun: 'SU'
};

const JS_DAY_INDEX = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatIcsLocalDateTime(dt) {
  return (
    `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}` +
    `T${pad2(dt.getHours())}${pad2(dt.getMinutes())}${pad2(dt.getSeconds())}`
  );
}

function formatIcsUtcStamp(dt) {
  return (
    `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}` +
    `T${pad2(dt.getUTCHours())}${pad2(dt.getUTCMinutes())}${pad2(dt.getUTCSeconds())}Z`
  );
}

function escapeIcsText(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Finds the next local Date matching one of `daysOfWeek` at `hour:minute` on or after `now`.
 */
export function findNextScheduledDate(daysOfWeek = [], timeOfDay = '09:00', now = new Date()) {
  const validDays = (Array.isArray(daysOfWeek) ? daysOfWeek : []).filter((d) => JS_DAY_INDEX[d] !== undefined);
  const [hRaw, mRaw] = String(timeOfDay || '09:00').split(':').map(Number);
  const hour = Number.isFinite(hRaw) ? Math.max(0, Math.min(23, hRaw)) : 9;
  const minute = Number.isFinite(mRaw) ? Math.max(0, Math.min(59, mRaw)) : 0;

  if (validDays.length === 0) {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
    if (dt <= now) dt.setDate(dt.getDate() + 1);
    return dt;
  }

  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute, 0, 0);
    const dayIdx = candidate.getDay();
    const matchesDay = validDays.some((d) => JS_DAY_INDEX[d] === dayIdx);
    if (matchesDay && candidate >= now) {
      return candidate;
    }
  }
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hour, minute, 0, 0);
}

/**
 * Generates an RFC 5545 .ics calendar file string with weekly recurrence and 10-minute reminder alarm.
 */
export function buildRoutineIcsCalendar(routine, { appOrigin = '', now = new Date(), alarmMinutesBefore = 10 } = {}) {
  if (!routine || !routine.name) {
    throw new Error('Valid routine is required to export calendar reminder.');
  }

  const sched = routine.schedule || {};
  const daysOfWeek = Array.isArray(sched.daysOfWeek) ? sched.daysOfWeek.filter((d) => ICS_DAY_MAP[d]) : [];
  const timeOfDay = sched.timeOfDay || '09:00';
  const startDt = findNextScheduledDate(daysOfWeek, timeOfDay, now);

  const durationSec = Math.max(300, calculateRoutineDuration(routine) || 900);
  const endDt = new Date(startDt.getTime() + durationSec * 1000);

  const playbackUrl = appOrigin ? `${appOrigin.replace(/\/+$/, '')}/playback/${routine.id}` : '';
  const summary = `JSCTrainer: ${routine.name}`;
  const descParts = [
    routine.description || '',
    playbackUrl ? `Start session: ${playbackUrl}` : ''
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JSCTrainer//Routine Reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:jsctrainer-${routine.id || 'routine'}@jsctrainer.app`,
    `DTSTAMP:${formatIcsUtcStamp(now)}`,
    `DTSTART:${formatIcsLocalDateTime(startDt)}`,
    `DTEND:${formatIcsLocalDateTime(endDt)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    ...(descParts.length > 0 ? [`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`] : []),
    ...(playbackUrl ? [`URL:${playbackUrl}`] : [])
  ];

  if (daysOfWeek.length > 0) {
    const byDay = daysOfWeek.map((d) => ICS_DAY_MAP[d]).join(',');
    let rrule = `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`;
    if (sched.endDate) {
      const cleanEnd = String(sched.endDate).replace(/-/g, '');
      if (/^\d{8}$/.test(cleanEnd)) {
        rrule += `;UNTIL=${cleanEnd}T235959Z`;
      }
    }
    lines.push(rrule);
  }

  if (alarmMinutesBefore > 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `TRIGGER:-PT${Math.round(alarmMinutesBefore)}M`,
      `DESCRIPTION:${escapeIcsText(summary)}`,
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Generates deterministic native weekly reminder descriptors for Capacitor Local Notifications.
 */
export function buildNativeReminderPayloads(routines = []) {
  const reminders = [];
  for (const r of routines || []) {
    const sched = r?.schedule;
    if (!sched || sched.isActive === false || !Array.isArray(sched.daysOfWeek) || sched.daysOfWeek.length === 0) {
      continue;
    }
    const [hRaw, mRaw] = String(sched.timeOfDay || '09:00').split(':').map(Number);
    const hour = Number.isFinite(hRaw) ? Math.max(0, Math.min(23, hRaw)) : 9;
    const minute = Number.isFinite(mRaw) ? Math.max(0, Math.min(59, mRaw)) : 0;

    for (const dayKey of sched.daysOfWeek) {
      if (JS_DAY_INDEX[dayKey] === undefined) continue;
      // Capacitor weekday: Sunday=1 .. Saturday=7
      const capacitorWeekday = JS_DAY_INDEX[dayKey] + 1;
      const hashStr = `${r.id}:${dayKey}`;
      let idNum = 1000;
      for (let i = 0; i < hashStr.length; i++) {
        idNum = (idNum * 31 + hashStr.charCodeAt(i)) % 2000000000;
      }
      reminders.push({
        id: Math.abs(idNum) || 1001,
        routineId: r.id,
        routineName: r.name,
        weekday: capacitorWeekday,
        hour,
        minute
      });
    }
  }
  return reminders;
}
