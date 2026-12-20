import { INTERACTIONS } from '../data/interactions';

/* ───────── Dates ───────── */

/** YYYY-MM-DD in the user's local time zone. */
export const dateKey = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const daysAgo = (n, from = new Date()) => {
  const d = new Date(from);
  d.setDate(d.getDate() - n);
  return d;
};

/** "20:00" -> "8:00 PM" */
export const formatTime = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
};

const minutesOf = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const partOfDay = (hhmm) => {
  const h = Number(hhmm.split(':')[0]);
  if (h < 12) return 'Morning';
  if (h < 17) return 'Afternoon';
  return 'Evening';
};

/* ───────── Schedules ───────── */

const DEFAULT_TIMES = {
  'Once daily': ['09:00'],
  'Once nightly': ['21:00'],
  'Twice daily': ['08:00', '20:00'],
  'Three times daily': ['08:00', '14:00', '20:00'],
  'Four times daily': ['08:00', '12:00', '16:00', '20:00'],
  'As needed': [],
};

export const FREQUENCIES = Object.keys(DEFAULT_TIMES);

/** Default dose times for a frequency, e.g. Twice daily -> 08:00, 20:00. */
export const defaultTimes = (frequency) => [...(DEFAULT_TIMES[frequency] ?? ['09:00'])];

/** Scheduled times for a medication; falls back to a sensible default for its frequency. */
export const doseTimes = (med) => {
  if (med.frequency === 'As needed') return [];
  return med.times?.length ? med.times : defaultTimes(med.frequency);
};

export const doseId = (day, medId, time) => `${day}|${medId}|${time}`;

/**
 * Whether a medication was being taken on a day ('YYYY-MM-DD'): from its start date
 * (or the day it was added, if no start date was given) up to its end date.
 * Without this, a medication added today would count as missed all last week.
 */
export const isScheduledOn = (med, key) => {
  const start = med.startDate || (med.createdAt ? dateKey(new Date(med.createdAt)) : '');
  return (!start || start <= key) && (!med.endDate || med.endDate >= key);
};

/** A dose counts as late once it is this many minutes past its scheduled time. */
export const LATE_AFTER_MIN = 60;

/**
 * Every dose scheduled for a given day, with its status:
 *  taken | skipped (logged by the user), late (overdue, not logged), due (within the hour), upcoming.
 */
export const dosesForDay = (medications, log, day = new Date(), now = new Date()) => {
  const key = dateKey(day);
  const isToday = key === dateKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  return medications
    .filter((m) => m.active && isScheduledOn(m, key))
    .flatMap((med) => doseTimes(med).map((time) => {
      const id = doseId(key, med.id, time);
      const entry = log[id];
      let status;
      if (entry) status = entry.status;
      else if (!isToday) status = key < dateKey(now) ? 'missed' : 'upcoming';
      else {
        const diff = nowMin - minutesOf(time);
        status = diff > LATE_AFTER_MIN ? 'late' : diff >= -30 ? 'due' : 'upcoming';
      }
      const takenLate = entry?.status === 'taken' && entry.lateBy > LATE_AFTER_MIN;
      return { id, day: key, med, time, status, entry, takenLate };
    }))
    .sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
};

/**
 * Adherence for one day: taken / due. Doses that are still upcoming (or inside their
 * due window) today are not counted yet, so the morning doesn't look like a bad day.
 */
export const adherenceForDay = (medications, log, day, now = new Date()) => {
  const doses = dosesForDay(medications, log, day, now);
  const due = doses.filter((d) => d.status !== 'upcoming' && d.status !== 'due').length;
  const taken = doses.filter((d) => d.status === 'taken').length;
  return {
    taken,
    due,
    scheduled: doses.length,
    pct: due ? Math.round((taken / due) * 100) : null,
  };
};

/** How many months the Dose history page covers, including the current one. */
export const HISTORY_MONTHS = 6;

/** First day of the month `n` months before `from`. */
export const monthStart = (n, from = new Date()) => new Date(from.getFullYear(), from.getMonth() - n, 1);

/** Adherence added up over several days. pct is null when nothing was due. */
export const adherenceForDays = (medications, log, days, now = new Date()) => {
  let taken = 0;
  let due = 0;
  days.forEach((day) => {
    const a = adherenceForDay(medications, log, day, now);
    taken += a.taken;
    due += a.due;
  });
  return { taken, due, pct: due ? Math.round((taken / due) * 100) : null };
};

/** Minutes between the scheduled time and now, for recording late doses. */
export const minutesLate = (time, now = new Date()) =>
  now.getHours() * 60 + now.getMinutes() - minutesOf(time);

/* ───────── Refills ───────── */

export const REFILL_WARN_DAYS = 7;

/** Days of supply left, or null when the stock is not being tracked. */
export const daysOfSupply = (med) => {
  const perDay = doseTimes(med).length;
  return typeof med.stock === 'number' && perDay > 0 ? Math.floor(med.stock / perDay) : null;
};

/* ───────── Alerts ───────── */

const SEVERITY_RANK = { severe: 3, moderate: 2, mild: 1, none: 0 };

/** Interactions between the user's active medications that need a review (moderate or worse). */
export const activeInteractions = (medications) => {
  const names = new Set(medications.filter((m) => m.active).map((m) => m.name.toLowerCase()));
  return INTERACTIONS
    .filter((i) => names.has(i.drug1.toLowerCase()) && names.has(i.drug2.toLowerCase()))
    .filter((i) => SEVERITY_RANK[i.severity] >= 2)
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
};

/**
 * Everything that needs the user's attention, most urgent first.
 * Used by the dashboard and the notifications menu.
 */
export const buildAlerts = (medications, log, now = new Date()) => {
  const alerts = [];

  activeInteractions(medications).forEach((i) => alerts.push({
    id: `ix-${i.drug1}-${i.drug2}`,
    kind: 'interaction',
    tone: i.severity === 'severe' ? 'danger' : 'warning',
    title: `${i.drug1} + ${i.drug2}`,
    text: i.recommendation,
    page: 'interactions',
    action: 'Review',
  }));

  dosesForDay(medications, log, now, now)
    .filter((d) => d.status === 'late')
    .forEach((d) => alerts.push({
      id: `late-${d.id}`,
      kind: 'late',
      tone: 'warning',
      title: `${d.med.name} ${d.med.dosage} is overdue`,
      text: `Scheduled for ${formatTime(d.time)}. Mark it taken or skipped.`,
      page: 'dashboard',
      action: 'Log dose',
    }));

  medications
    .filter((m) => m.active)
    .map((m) => ({ m, days: daysOfSupply(m) }))
    .filter(({ days }) => days !== null && days <= REFILL_WARN_DAYS)
    .sort((a, b) => a.days - b.days)
    .forEach(({ m, days }) => alerts.push({
      id: `refill-${m.id}`,
      kind: 'refill',
      tone: days <= 3 ? 'danger' : 'info',
      title: `${m.name} refill due`,
      text: days === 0 ? 'Out of supply today.' : `About ${days} day${days === 1 ? '' : 's'} of supply left.`,
      page: 'medications',
      action: 'Update',
    }));

  return alerts;
};
