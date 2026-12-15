import React, { useState } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { CalendarIcon, ChevronDownIcon, TrashIcon } from './Icons';

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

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

  const hasSchedule = Boolean(days.length || timeOfDay || startDate || endDate);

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

  const handleClearSchedule = () => {
    onChange(null);
    setExpanded(false);
  };

  return (
    <div className="disclosure-box" style={{ marginBottom: 24 }}>
      <button
        type="button"
        className="disclosure-trigger"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <CalendarIcon size={18} style={{ color: 'var(--primary)' }} />
          <span>{t('Schedule.OptionalTitle') || 'Schedule (Optional)'}</span>
          {hasSchedule && !expanded && (
            <span className="section-duration-badge" style={{ fontSize: '.74rem', padding: '2px 8px' }}>
              {t('Schedule.ConfiguredSummary', { days: days.length }) || `${days.length} day(s) scheduled`}
              {timeOfDay ? ` · ${timeOfDay}` : ''}
            </span>
          )}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.82rem', color: 'var(--text-3)' }}>
          <span>{expanded ? (t('Schedule.Hide') || 'Hide') : (t('Schedule.Show') || 'Show')}</span>
          <ChevronDownIcon
            size={16}
            style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform .2s ease' }}
          />
        </span>
      </button>

      {expanded && (
        <div className="disclosure-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => update({ isActive: e.target.checked })}
                style={{ accentColor: 'var(--primary)', width: 16, height: 16 }}
              />
              <span>{t('Schedule.IsActive') || 'Schedule active'}</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '.78rem', color: 'var(--text-3)' }}>
                {timezone}
              </span>
              {hasSchedule && (
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  style={{ color: 'var(--danger)', borderColor: 'var(--danger-dim)' }}
                  onClick={handleClearSchedule}
                >
                  <TrashIcon size={13} />
                  <span>{t('Schedule.Clear') || 'Clear schedule'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">{t('Schedule.DaysOfWeek') || 'Days of Week'}</label>
            <div className="day-picker">
              {DAY_KEYS.map((key) => {
                const selected = days.includes(key);
                const label = t(`Common.Day_${key}`) || key.toUpperCase();
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selected}
                    className={`day-chip${selected ? ' selected' : ''}`}
                    onClick={() => toggleDay(key)}
                  >
                    {label}
                  </button>
                );
              })}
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
                style={{ accentColor: 'var(--primary)', width: 16, height: 16 }}
              />
              <span>{t('Schedule.EnableReminder') || 'Reminder notification'}</span>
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
