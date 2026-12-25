import { useEffect, useState } from 'react';
import {
  Check, X, Undo2, Clock, ShieldAlert, ShieldCheck, Package, CalendarCheck,
  Activity, FileText, ArrowRight, Sun, Sunset, Moon, CheckCircle2, Plus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  dosesForDay, adherenceForDay, buildAlerts, activeInteractions, daysOfSupply,
  formatTime, partOfDay, daysAgo, dateKey, REFILL_WARN_DAYS,
} from '../lib/schedule';
import './Dashboard.css';

const PART_ICONS = { Morning: Sun, Afternoon: Sunset, Evening: Moon };
const ALERT_ICONS = { interaction: ShieldAlert, refill: Package, late: Clock };
const SEVERITY_LABELS = ['', 'Very mild', 'Mild', 'Moderate', 'Severe', 'Very severe'];
const SUPPLY_SCALE_DAYS = 30;

const STATUS = {
  taken: { label: 'Taken', cls: 'ok' },
  skipped: { label: 'Skipped', cls: 'muted' },
  late: { label: 'Overdue', cls: 'warn' },
  due: { label: 'Due now', cls: 'due' },
  upcoming: { label: 'Upcoming', cls: 'neutral' },
};

const greeting = (h) => (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');

const relativeDay = (key, now) => {
  const diff = Math.round((new Date(`${dateKey(now)}T00:00`) - new Date(`${key}T00:00`)) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return `${diff} days ago`;
  return new Date(`${key}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** Re-render every minute so due / overdue states stay accurate. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const Dashboard = () => {
  const {
    user, medications, sideEffects, doseLog, logDoses, undoDose, setActivePage, addToast, openMedForm,
  } = useApp();
  const now = useNow();

  const activeMeds = medications.filter((m) => m.active);
  const doses = dosesForDay(medications, doseLog, now, now);
  const takenToday = doses.filter((d) => d.status === 'taken').length;
  const remaining = doses.filter((d) => ['due', 'late', 'upcoming'].includes(d.status)).length;
  const overdue = doses.filter((d) => d.status === 'late').length;

  const week = Array.from({ length: 7 }, (_, i) => {
    const day = daysAgo(6 - i, now);
    return { day, isToday: i === 6, ...adherenceForDay(medications, doseLog, day, now) };
  });
  const weekTaken = week.reduce((s, d) => s + d.taken, 0);
  const weekDue = week.reduce((s, d) => s + d.due, 0);
  const weekPct = weekDue ? Math.round((weekTaken / weekDue) * 100) : null;

  const interactions = activeInteractions(medications);
  const alerts = buildAlerts(medications, doseLog, now).filter((a) => a.kind !== 'late');
  const supply = activeMeds
    .map((m) => ({ m, days: daysOfSupply(m) }))
    .filter((s) => s.days !== null)
    .sort((a, b) => a.days - b.days);
  const lowSupply = supply.filter((s) => s.days <= REFILL_WARN_DAYS);

  const recentEffects = [...sideEffects].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);

  /* ───────── Dose actions (saved through the API; stock is updated by the server) ───────── */
  // Ids of doses with a request in flight, so a double tap can't send two.
  const [busy, setBusy] = useState(() => new Set());
  const withBusy = async (items, fn) => {
    const ids = items.map((d) => d.id);
    if (ids.some((id) => busy.has(id))) return;
    setBusy((s) => new Set([...s, ...ids]));
    try {
      await fn();
    } finally {
      setBusy((s) => { const next = new Set(s); ids.forEach((id) => next.delete(id)); return next; });
    }
  };

  const logDose = (dose, status) => withBusy([dose], async () => {
    if (await logDoses([dose], status)) {
      addToast(`${dose.med.name} ${status === 'taken' ? 'marked as taken' : 'skipped'}`, status === 'taken' ? 'success' : 'info');
    }
  });

  const undoLoggedDose = (dose) => withBusy([dose], () => undoDose(dose));

  const takeAllDue = () => {
    const due = doses.filter((d) => d.status === 'due' || d.status === 'late');
    return withBusy(due, async () => {
      const n = await logDoses(due, 'taken');
      if (n) addToast(`${n} dose${n === 1 ? '' : 's'} marked as taken`);
    });
  };

  // The phone layout leads with the one dose that needs doing next.
  const nextDose = ['late', 'due', 'upcoming']
    .map((s) => doses.find((d) => d.status === s))
    .find(Boolean);
  const loggedToday = doses.length - remaining;
  const RING = 2 * Math.PI * 22;

  const dueNowCount = doses.filter((d) => d.status === 'due' || d.status === 'late').length;
  const groups = ['Morning', 'Afternoon', 'Evening']
    .map((part) => ({ part, items: doses.filter((d) => partOfDay(d.time) === part) }))
    .filter((g) => g.items.length);

  /* ───────── Summary sentence ───────── */
  const summary = [];
  if (doses.length === 0) summary.push('No doses are scheduled today.');
  else if (remaining === 0) summary.push('Every dose for today is logged.');
  else summary.push(`${remaining} dose${remaining === 1 ? '' : 's'} left today${overdue ? `, ${overdue} overdue` : ''}.`);
  if (alerts.length) summary.push(`${alerts.length} item${alerts.length === 1 ? '' : 's'} to review.`);

  const firstName = (user?.name || '').split(' ')[0];

  return (
    <div className="db">
      {/* ───────── Header ───────── */}
      <header className="db-head">
        <div>
          <p className="db-date">
            {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <h2>{greeting(now.getHours())}{firstName ? `, ${firstName}` : ''}</h2>
          <p className="db-sub">{summary.join(' ')}</p>
        </div>
        <div className="db-head-actions">
          <button type="button" className="db-btn db-btn--ghost" onClick={() => setActivePage('sideeffects')}>
            <Activity size={16} /> Log symptom
          </button>
          <button type="button" className="db-btn db-btn--ghost" onClick={() => setActivePage('reports')}>
            <FileText size={16} /> Doctor report
          </button>
        </div>
      </header>

      {/* ───────── Up next (phones only) ───────── */}
      {doses.length > 0 && (
        <section className={`db-next ${nextDose ? `is-${nextDose.status}` : 'is-done'}`} aria-label="Up next">
          <div className="db-next-top">
            <span className="db-next-tag">
              {!nextDose ? 'All done' : nextDose.status === 'late' ? 'Overdue' : nextDose.status === 'due' ? 'Due now' : 'Up next'}
            </span>
            <span className="db-next-ring" role="img" aria-label={`${loggedToday} of ${doses.length} doses logged today`}>
              <svg viewBox="0 0 52 52" aria-hidden="true">
                <circle cx="26" cy="26" r="22" />
                <circle cx="26" cy="26" r="22" className="on" strokeDasharray={RING} strokeDashoffset={RING * (1 - loggedToday / doses.length)} />
              </svg>
              <b>{loggedToday}/{doses.length}</b>
            </span>
          </div>
          {nextDose ? (
            <>
              <p className="db-next-time">{formatTime(nextDose.time)}</p>
              <p className="db-next-med">
                <i style={{ background: nextDose.med.color }} aria-hidden="true" />
                {nextDose.med.name} <span>{nextDose.med.dosage}</span>
              </p>
              {nextDose.med.notes && <p className="db-next-note">{nextDose.med.notes}</p>}
              <div className="db-next-actions">
                <button type="button" className="db-next-take" onClick={() => logDose(nextDose, 'taken')} disabled={busy.has(nextDose.id)}>
                  <Check size={20} strokeWidth={2.6} /> Take {nextDose.med.name}
                </button>
                <button type="button" className="db-next-skip" onClick={() => logDose(nextDose, 'skipped')} disabled={busy.has(nextDose.id)} aria-label={`Skip ${nextDose.med.name} at ${formatTime(nextDose.time)}`}>
                  <X size={20} />
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="db-next-time db-next-time--done"><CheckCircle2 size={30} /> All logged</p>
              <p className="db-next-note">Every dose for today is logged. Nice work.</p>
            </>
          )}
        </section>
      )}

      {/* ───────── KPI tiles ───────── */}
      <section className="db-kpis" aria-label="Summary">
        <button type="button" className="db-kpi" onClick={() => document.getElementById('db-schedule')?.scrollIntoView({ behavior: 'smooth' })}>
          <span className="db-kpi-label"><CalendarCheck size={16} /> Today's doses</span>
          <span className="db-kpi-value">{takenToday}<small> of {doses.length}</small></span>
          <span className="db-kpi-bar" role="progressbar" aria-valuenow={takenToday} aria-valuemin={0} aria-valuemax={doses.length} aria-label="Doses taken today">
            <i style={{ width: `${doses.length ? (takenToday / doses.length) * 100 : 0}%` }} />
          </span>
          <span className="db-kpi-foot">{overdue ? <em className="t-warn">{overdue} overdue</em> : remaining ? `${remaining} still to take` : 'All done for today'}</span>
        </button>

        <button type="button" className="db-kpi" onClick={() => setActivePage('timeline')}>
          <span className="db-kpi-label"><CheckCircle2 size={16} /> Adherence, 7 days</span>
          <span className="db-kpi-value">{weekPct ?? '–'}{weekPct !== null && <small>%</small>}</span>
          <span className="db-kpi-foot">{weekTaken} of {weekDue} due doses taken</span>
        </button>

        <button type="button" className="db-kpi" onClick={() => setActivePage('interactions')}>
          <span className="db-kpi-label"><ShieldAlert size={16} /> Interaction alerts</span>
          <span className="db-kpi-value">{interactions.length}</span>
          <span className="db-kpi-foot">
            {interactions.length
              ? <em className="t-warn">Review with your pharmacist</em>
              : <em className="t-ok">No combinations flagged</em>}
          </span>
        </button>

        <button type="button" className="db-kpi" onClick={() => setActivePage('medications')}>
          <span className="db-kpi-label"><Package size={16} /> Refills due soon</span>
          <span className="db-kpi-value">{lowSupply.length}</span>
          <span className="db-kpi-foot">
            {lowSupply.length
              ? <em className="t-warn">{lowSupply[0].m.name}: {lowSupply[0].days} day{lowSupply[0].days === 1 ? '' : 's'} left</em>
              : `${activeMeds.length} active medication${activeMeds.length === 1 ? '' : 's'} stocked`}
          </span>
        </button>
      </section>

      <div className="db-grid">
        <div className="db-col">
          {/* ───────── Today's schedule ───────── */}
        <section className="db-card db-schedule" id="db-schedule" aria-labelledby="db-schedule-h">
          <div className="db-card-head">
            <div>
              <h3 id="db-schedule-h">Today's schedule</h3>
              <p>{takenToday} of {doses.length} taken</p>
            </div>
            {dueNowCount > 1 && (
              <button type="button" className="db-btn db-btn--soft" onClick={takeAllDue} disabled={busy.size > 0}>
                <Check size={16} /> Mark {dueNowCount} due as taken
              </button>
            )}
          </div>

          {doses.length === 0 ? (
            <div className="db-empty">
              <CalendarCheck size={26} />
              <p>No doses scheduled today.</p>
              <button type="button" className="db-btn db-btn--primary" onClick={() => openMedForm()}>
                <Plus size={16} /> Add a medication
              </button>
            </div>
          ) : groups.map(({ part, items }) => {
            const PartIcon = PART_ICONS[part];
            return (
              <div className="db-part" key={part}>
                <h4 className="db-part-h"><PartIcon size={14} /> {part}</h4>
                <ul className="db-doses">
                  {items.map((d) => {
                    const st = STATUS[d.status];
                    const logged = d.status === 'taken' || d.status === 'skipped';
                    return (
                      <li key={d.id} className={`db-dose is-${d.status}`}>
                        <span className="db-dose-time">{formatTime(d.time)}</span>
                        <span className="db-dose-swatch" style={{ background: d.med.color }} aria-hidden="true" />
                        <div className="db-dose-main">
                          <strong>{d.med.name} <span>{d.med.dosage}</span></strong>
                          {d.med.notes && <p>{d.med.notes}</p>}
                        </div>
                        <span className={`db-pill db-pill--${d.takenLate ? 'warn' : st.cls}`}>
                          {d.status === 'taken' && <Check size={12} strokeWidth={3} />}
                          {d.takenLate ? 'Taken late' : st.label}
                        </span>
                        <div className="db-dose-actions">
                          {logged ? (
                            <button type="button" className="db-btn db-btn--text" onClick={() => undoLoggedDose(d)} disabled={busy.has(d.id)} aria-label={`Undo ${d.med.name} at ${formatTime(d.time)}`}>
                              <Undo2 size={15} /> Undo
                            </button>
                          ) : (
                            <>
                              <button type="button" className="db-btn db-btn--icon" onClick={() => logDose(d, 'skipped')} disabled={busy.has(d.id)} aria-label={`Skip ${d.med.name} at ${formatTime(d.time)}`} title="Skip">
                                <X size={16} />
                              </button>
                              <button type="button" className="db-btn db-btn--take" onClick={() => logDose(d, 'taken')} disabled={busy.has(d.id)} aria-label={`Mark ${d.med.name} at ${formatTime(d.time)} as taken`}>
                                <Check size={16} /> <span className="db-take-l">Take</span>
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>

        {/* ───────── Adherence chart ───────── */}
        <section className="db-card" aria-labelledby="db-adh-h">
          <div className="db-card-head">
            <div>
              <h3 id="db-adh-h">Adherence this week</h3>
              <p>Share of scheduled doses taken each day</p>
            </div>
            <button type="button" className="db-link" onClick={() => setActivePage('timeline')}>Full history</button>
          </div>
          <div className="db-chart" role="img" aria-label={`Daily adherence for the past 7 days. Average ${weekPct ?? 0} percent.`}>
            <div className="db-chart-grid" aria-hidden="true">
              <span data-v="100%" /><span data-v="50%" /><span data-v="0%" />
            </div>
            <div className="db-bars">
              {week.map((d) => {
                const label = d.isToday ? 'Today' : d.day.toLocaleDateString(undefined, { weekday: 'short' });
                const pct = d.pct ?? 0;
                return (
                  <div className={`db-bar-col ${d.isToday ? 'is-today' : ''}`} key={label} tabIndex={0}>
                    <span className="db-bar-track">
                      {(d.isToday || pct < 80) && d.pct !== null && <span className="db-bar-val">{pct}%</span>}
                      <span className="db-bar" style={{ height: `${Math.max(pct, 2)}%` }} />
                    </span>
                    <span className="db-bar-l">{label}</span>
                    <span className="db-tip" role="tooltip">
                      <strong>{d.day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</strong>
                      {d.pct === null
                        ? 'Nothing due yet'
                        : `${d.taken} of ${d.due} due doses taken (${pct}%)`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <table className="sr-only">
            <caption>Daily adherence, past 7 days</caption>
            <thead><tr><th>Day</th><th>Taken</th><th>Due</th><th>Percent</th></tr></thead>
            <tbody>
              {week.map((d) => (
                <tr key={dateKey(d.day)}>
                  <td>{dateKey(d.day)}</td><td>{d.taken}</td><td>{d.due}</td><td>{d.pct ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        </div>

        {/* ───────── Right column ───────── */}
        <div className="db-side">
          <section className="db-card" aria-labelledby="db-attn-h">
            <div className="db-card-head">
              <div>
                <h3 id="db-attn-h">Needs attention</h3>
                <p>{alerts.length ? `${alerts.length} item${alerts.length === 1 ? '' : 's'}` : 'Nothing right now'}</p>
              </div>
            </div>
            {alerts.length === 0 ? (
              <div className="db-allclear">
                <ShieldCheck size={22} />
                <p>No interactions or refills need action.</p>
              </div>
            ) : (
              <ul className="db-alerts">
                {alerts.map((a) => {
                  const Icon = ALERT_ICONS[a.kind];
                  return (
                    <li key={a.id}>
                      <button type="button" className="db-alert" onClick={() => setActivePage(a.page)}>
                        <span className={`db-alert-ic tone-${a.tone}`}><Icon size={17} /></span>
                        <span className="db-alert-body">
                          <strong>{a.title}</strong>
                          <span>{a.text}</span>
                        </span>
                        <span className="db-alert-go">{a.action}<ArrowRight size={14} /></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="db-card" aria-labelledby="db-supply-h">
            <div className="db-card-head">
              <div>
                <h3 id="db-supply-h">Supply</h3>
                <p>Days left at your current schedule</p>
              </div>
              <button type="button" className="db-link" onClick={() => setActivePage('medications')}>Manage</button>
            </div>
            <ul className="db-supply">
              {supply.map(({ m, days }) => {
                const low = days <= REFILL_WARN_DAYS;
                return (
                  <li key={m.id}>
                    <div className="db-supply-row">
                      <span><i style={{ background: m.color }} />{m.name}</span>
                      <strong className={low ? 't-warn' : ''}>{days} day{days === 1 ? '' : 's'}</strong>
                    </div>
                    <span className={`db-meter ${low ? 'is-low' : ''}`}>
                      <i style={{ width: `${Math.min(days / SUPPLY_SCALE_DAYS, 1) * 100}%` }} />
                    </span>
                  </li>
                );
              })}
              {supply.length === 0 && <li className="db-muted">Add a pill count to a medication to track refills.</li>}
            </ul>
          </section>

          {/* ───────── Recent side effects ───────── */}
          <section className="db-card" aria-labelledby="db-se-h">
            <div className="db-card-head">
              <div>
                <h3 id="db-se-h">Recent side effects</h3>
                <p>{sideEffects.length} logged in total</p>
              </div>
              <button type="button" className="db-link" onClick={() => setActivePage('sideeffects')}>Log symptom</button>
            </div>
            {recentEffects.length === 0 ? (
              <p className="db-muted db-pad">No symptoms logged yet.</p>
            ) : (
              <ul className="db-effects">
                {recentEffects.map((se) => {
                  const linked = se.linkedMeds
                    .map((id) => medications.find((m) => m.id === id)?.name)
                    .filter(Boolean);
                  return (
                    <li key={se.id}>
                      <div className="db-effect-main">
                        <strong>{se.symptom}</strong>
                        <span>{relativeDay(se.date, now)}{linked.length ? ` · while taking ${linked.join(', ')}` : ''}</span>
                      </div>
                      <span className="db-sev" aria-label={`Severity ${se.severity} of 5, ${SEVERITY_LABELS[se.severity]}`}>
                        <span className="db-sev-dots" aria-hidden="true">
                          {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= se.severity ? `on s${se.severity >= 4 ? 'hi' : se.severity === 3 ? 'mid' : 'lo'}` : ''} />)}
                        </span>
                        <span className="db-sev-l">{SEVERITY_LABELS[se.severity]}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="db-footnote">
              A symptom appearing after a medication is started doesn't prove the medication caused it. Share patterns with your doctor.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
