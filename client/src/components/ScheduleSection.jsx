import React, { useState } from 'react';
import { useConfig } from '../contexts/ConfigContext';

const DAYS = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' }
];

export default function ScheduleSection({ schedule, onChange }) {
  const { t } = useConfig();
  const [expanded, setExpanded] = useState(Boolean(schedule?.daysOfWeek?.length));

  const days = schedule?.daysOfWeek || [];
  const timeOfDay = schedule?.timeOfDay || '';
  const startDate = schedule?.startDate || '';
  const endDate = schedule?.endDate || '';
  const isActive = schedule?.isActive !== false;
  const reminderEnabled = Boolean(schedule?.reminderEnabled);
  const reminderMinutesBefore = schedule?.reminderMinutesBefore ?? 15;
  const timezone =
    schedule?.timezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC');

  const update = (patch) => {
    const next = {
      daysOfWeek: days,
      timeOfDay,
      startDate,
      endDate,
      isActive,
      reminderEnabled,
      reminderMinutesBefore,
      timezone,
      ...schedule,
      ...patch
    };
    if (!next.daysOfWeek?.length && !next.timeOfDay && !next.startDate && !next.endDate) {
      onChange(null);
    } else {
      onChange(next);
    }
  };

  const toggleDay = (key) => {
    const next = days.includes(key) ? days.filter((d) => d !== key) : [...days, key];
    update({ daysOfWeek: next });
  };

  const handleToggle = () => {
    if (expanded) {
      onChange(null);
      setExpanded(false);
    } else {
      setExpanded(true);
    }
  };

  return (
    <div className="schedule-section">
      <div className="schedule-header" onClick={handleToggle}>
        <h3>📅 {t('Schedule.OptionalTitle') || 'Schedule (Optional)'}</h3>
        <span className="schedule-toggle">{expanded ? '— Hide' : '+ Show'}</span>
      </div>

      {expanded && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => update({ isActive: e.target.checked })}
              />
              <span>{t('Schedule.IsActive') || 'Schedule active'}</span>
            </label>
            <span style={{ fontSize: '.78rem', color: 'var(--text-3)' }}>
              🌐 {timezone}
            </span>
          </div>

          <div className="form-group">
            <label className="form-label">{t('Schedule.DaysOfWeek') || 'Days of Week'}</label>
            <div className="day-picker">
              {DAYS.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  className={`day-chip${days.includes(d.key) ? ' selected' : ''}`}
                  onClick={() => toggleDay(d.key)}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-row-3">
            <div className="form-group">
              <label className="form-label" htmlFor="sched-time">{t('Schedule.TimeOfDay') || 'Time of Day'}</label>
              <input
                id="sched-time"
                className="form-input"
                type="time"
                value={timeOfDay}
                onChange={(e) => update({ timeOfDay: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="sched-start">{t('Schedule.StartDate') || 'Start Date'}</label>
              <input
                id="sched-start"
                className="form-input"
                type="date"
                value={startDate}
                onChange={(e) => update({ startDate: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="sched-end">{t('Schedule.EndDate') || 'End Date'}</label>
              <input
                id="sched-end"
                className="form-input"
                type="date"
                value={endDate}
                onChange={(e) => update({ endDate: e.target.value })}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginTop: 6 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.88rem' }}>
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => update({ reminderEnabled: e.target.checked })}
              />
              <span>🔔 {t('Schedule.EnableReminder') || 'Reminder notification'}</span>
            </label>
            {reminderEnabled && (
              <select
                className="form-select"
                style={{ width: 170, fontSize: '.85rem' }}
                value={reminderMinutesBefore}
                onChange={(e) => update({ reminderMinutesBefore: Number(e.target.value) })}
              >
                <option value={0}>{t('Schedule.AtStartTime') || 'At start time'}</option>
                <option value={10}>10 min {t('Schedule.Before') || 'before'}</option>
                <option value={15}>15 min {t('Schedule.Before') || 'before'}</option>
                <option value={30}>30 min {t('Schedule.Before') || 'before'}</option>
                <option value={60}>1h {t('Schedule.Before') || 'before'}</option>
              </select>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
