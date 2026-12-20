import { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  adherenceForDay, adherenceForDays, dateKey, daysAgo, doseTimes, monthStart, HISTORY_MONTHS,
} from '../lib/schedule';

const barColor = (pct) => (pct >= 90 ? 'var(--accent)' : pct >= 75 ? '#f59e0b' : '#ef4444');
const textColor = (pct) => (pct >= 90 ? 'var(--success)' : pct >= 75 ? 'var(--warning)' : 'var(--danger)');
const percent = (pct) => (pct === null ? '–' : `${pct}%`);
const shortDate = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** The last few months, oldest first, each with its days up to today. */
const recentMonths = (now) => Array.from({ length: HISTORY_MONTHS }, (_, i) => {
  const first = monthStart(HISTORY_MONTHS - 1 - i, now);
  const days = [];
  for (let d = new Date(first); d.getMonth() === first.getMonth() && d <= now; d.setDate(d.getDate() + 1)) {
    days.push(new Date(d));
  }
  return { key: dateKey(first), label: first.toLocaleDateString(undefined, { month: 'short' }), days };
});

const Timeline = () => {
  const { medications, doseLog } = useApp();
  const [selectedMed, setSelectedMed] = useState('all');

  const now = new Date();
  const months = recentMonths(now);
  const allDays = months.flatMap((m) => m.days);

  // Paused and "as needed" medications have no schedule to measure adherence against.
  const scheduledMeds = medications.filter((m) => m.active && doseTimes(m).length > 0);
  const displayMeds = selectedMed === 'all'
    ? scheduledMeds
    : scheduledMeds.filter((m) => m.id === Number(selectedMed));

  const overview = months.map((m) => ({ ...m, ...adherenceForDays(displayMeds, doseLog, m.days, now) }));
  const average = adherenceForDays(displayMeds, doseLog, allDays, now).pct;

  const monday = daysAgo((now.getDay() + 6) % 7, now);
  const weekDays = Array.from({ length: 7 }, (_, i) => daysAgo(-i, monday));

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <h2 className="page-title">Dosage Timeline</h2>
          <p className="page-subtitle">Visual history of your medication adherence over time</p>
        </div>
        <select
          id="timeline-med-filter"
          className="select"
          style={{ width: 'auto', minWidth: '180px' }}
          value={selectedMed}
          onChange={e => setSelectedMed(e.target.value)}
        >
          <option value="all">All Medications</option>
          {scheduledMeds.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>

      {/* Adherence Chart */}
      <div className="section-card animate-fade-up" style={{ marginBottom: '20px' }}>
        <div className="section-card-header">
          <span className="section-card-title">6-Month Adherence Overview</span>
          <span className="badge badge-primary">Average: {percent(average)}</span>
        </div>
        <div className="section-card-body">
          {/* Bar Chart */}
          <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-end', height: '180px', padding: '0 8px' }}>
            {overview.map(({ key, label, taken, due, pct }) => (
              <div key={key} title={`${taken} of ${due} due doses taken`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{percent(pct)}</span>
                <div style={{
                  width: '100%', height: `${(pct ?? 0) * 1.3}px`,
                  background: barColor(pct ?? 0),
                  borderRadius: 'var(--radius-sm) var(--radius-sm) 0 0',
                  transition: 'height 0.8s ease',
                }} />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{label}</span>
              </div>
            ))}
          </div>

          {/* Legend */}
          <div style={{ marginTop: '20px', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            {[
              { color: 'var(--accent)', label: '≥ 90% (Excellent)' },
              { color: '#f59e0b', label: '75–89% (Good)' },
              { color: '#ef4444', label: '< 75% (Needs attention)' },
            ].map((item, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                <div style={{ width: '14px', height: '14px', borderRadius: '3px', background: item.color, flexShrink: 0 }} />
                {item.label}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Per-Medication Adherence */}
      <div className="section-card animate-fade-up delay-2" style={{ marginBottom: '20px' }}>
        <div className="section-card-header">
          <span className="section-card-title">Medication-by-Medication Breakdown</span>
        </div>
        <div className="section-card-body">
          {displayMeds.length === 0 && (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              Add a medication with a daily schedule to see your dose history.
            </p>
          )}
          {displayMeds.map((med, i) => {
            const monthly = months.map((m) => adherenceForDays([med], doseLog, m.days, now).pct);
            const avgAdherence = adherenceForDays([med], doseLog, allDays, now).pct;
            return (
              <div key={med.id} style={{ marginBottom: i < displayMeds.length - 1 ? '20px' : 0, paddingBottom: i < displayMeds.length - 1 ? '20px' : 0, borderBottom: i < displayMeds.length - 1 ? '1px solid var(--border-color)' : 'none' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: med.color }} />
                    <span style={{ fontWeight: 700 }}>{med.name}</span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{med.dosage} · {med.frequency}</span>
                  </div>
                  <span style={{
                    fontWeight: 800, fontSize: '0.9rem',
                    color: avgAdherence === null ? 'var(--text-muted)' : textColor(avgAdherence),
                  }}>
                    {percent(avgAdherence)}
                  </span>
                </div>
                {/* Mini sparkline */}
                <div style={{ display: 'flex', gap: '4px', alignItems: 'flex-end', height: '40px' }}>
                  {monthly.map((val, vi) => (
                    <div key={months[vi].key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                      <div style={{
                        width: '100%', height: `${(val ?? 0) * 0.35}px`,
                        background: med.color,
                        borderRadius: '2px 2px 0 0',
                        opacity: 0.7,
                      }} />
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px' }}>
                  {months.map(m => (
                    <span key={m.key} style={{ flex: 1, textAlign: 'center', fontSize: '0.65rem', color: 'var(--text-muted)' }}>{m.label}</span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* This Week's Calendar View */}
      <div className="section-card animate-fade-up delay-3">
        <div className="section-card-header">
          <span className="section-card-title">This Week at a Glance</span>
          <span className="badge badge-primary">{shortDate(weekDays[0])} – {shortDate(weekDays[6])}</span>
        </div>
        <div className="section-card-body" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '500px' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '8px 12px', fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Medication</th>
                {weekDays.map(d => (
                  <th key={dateKey(d)} style={{ textAlign: 'center', padding: '8px 8px', fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>{d.toLocaleDateString(undefined, { weekday: 'short' })}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayMeds.map((med) => (
                <tr key={med.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: med.color }} />
                      <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{med.name}</span>
                    </div>
                  </td>
                  {weekDays.map((day) => {
                    const { taken, due } = adherenceForDay([med], doseLog, day, now);
                    const complete = due > 0 && taken === due;
                    const label = due ? `${taken} of ${due} due doses taken` : 'Nothing due yet';
                    return (
                      <td key={dateKey(day)} style={{ textAlign: 'center', padding: '10px 8px' }}>
                        <div
                          role="img"
                          title={label}
                          aria-label={label}
                          style={{
                            width: '32px', height: '32px', borderRadius: '50%',
                            background: complete ? med.color : 'var(--bg-secondary)',
                            border: `2px solid ${complete ? med.color : 'var(--border-color)'}`,
                            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '0.7rem', color: complete ? 'white' : 'var(--text-secondary)',
                            fontWeight: 700,
                          }}
                        >
                          {due ? `${taken}/${due}` : '–'}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Timeline;
