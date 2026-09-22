import React, { useState } from 'react';

const DAYS = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];

export default function ScheduleSection({ schedule, onChange }) {
  const [expanded, setExpanded] = useState(Boolean(schedule?.daysOfWeek?.length));

  const days = schedule?.daysOfWeek || [];
  const timeOfDay = schedule?.timeOfDay || '';
  const startDate = schedule?.startDate || '';
  const endDate = schedule?.endDate || '';

  const update = (patch) => {
    const next = { daysOfWeek: days, timeOfDay, startDate, endDate, ...schedule, ...patch };
    // If everything is empty, set schedule to null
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
      // Collapse = clear schedule
      onChange(null);
      setExpanded(false);
    } else {
      setExpanded(true);
    }
  };

  return (
    <div className="schedule-section">
      <div className="schedule-header" onClick={handleToggle}>
        <h3>📅 Schedule (Optional)</h3>
        <span className="schedule-toggle">{expanded ? '— Hide' : '+ Show'}</span>
      </div>

      {expanded && (
        <div>
          <div className="form-group">
            <label className="form-label">Days of Week</label>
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
              <label className="form-label" htmlFor="sched-time">Time of Day</label>
              <input
                id="sched-time"
                className="form-input"
                type="time"
                value={timeOfDay}
                onChange={(e) => update({ timeOfDay: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="sched-start">Start Date</label>
              <input
                id="sched-start"
                className="form-input"
                type="date"
                value={startDate}
                onChange={(e) => update({ startDate: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="sched-end">End Date</label>
              <input
                id="sched-end"
                className="form-input"
                type="date"
                value={endDate}
                onChange={(e) => update({ endDate: e.target.value })}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
