import { query } from '../db.js';
import { HttpError, sendJson, sendEmpty, readJson } from '../http.js';
import { requireAuth } from '../auth/sessions.js';
import { isDate, isTime, parseId, failIfErrors } from '../validate.js';

// Must match the options in the frontend (src/lib/schedule.js).
const FREQUENCIES = ['Once daily', 'Once nightly', 'Twice daily', 'Three times daily', 'Four times daily', 'As needed'];

/**
 * Columns to select. `times` is a TIME[] in the database; convert each one to 'HH:MM'
 * text here so the client gets ["08:00", "20:00"] rather than "08:00:00".
 */
const COLUMNS = `
  id, name, rxcui, dosage, frequency,
  ARRAY(SELECT to_char(t, 'HH24:MI') FROM unnest(times) AS t ORDER BY t) AS times,
  category, color, doctor, notes, stock, start_date, end_date, active, created_at, updated_at`;

/** A database row in the shape the frontend uses (camelCase, '' for empty text). */
export const toMedication = (r) => ({
  id: r.id,
  name: r.name,
  rxcui: r.rxcui,
  dosage: r.dosage,
  frequency: r.frequency,
  times: r.times,
  category: r.category,
  color: r.color,
  doctor: r.doctor ?? '',
  notes: r.notes ?? '',
  stock: r.stock, // null when not tracked
  startDate: r.start_date ?? '',
  endDate: r.end_date ?? '',
  active: r.active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Request field -> database column. Only these fields can ever be written. */
const COLUMN_FOR = {
  name: 'name', rxcui: 'rxcui', dosage: 'dosage', frequency: 'frequency', times: 'times',
  category: 'category', color: 'color', doctor: 'doctor', notes: 'notes', stock: 'stock',
  startDate: 'start_date', endDate: 'end_date', active: 'active',
};

/**
 * Checks the body and returns the cleaned values.
 * partial = true for updates, where any field may be left out.
 */
function parseMedication(body, partial) {
  const errors = {};
  const v = {};
  const given = (k) => body[k] !== undefined;
  const empty = (k) => body[k] === null || body[k] === '';

  const text = (k, label, max, required = false) => {
    if (!given(k)) {
      if (required && !partial) errors[k] = `Enter the ${label}.`;
      return;
    }
    if (!empty(k) && typeof body[k] !== 'string') { errors[k] = `The ${label} must be text.`; return; }
    const s = empty(k) ? '' : body[k].trim();
    if (required && !s) errors[k] = `Enter the ${label}.`;
    else if (s.length > max) errors[k] = `Keep the ${label} under ${max} characters.`;
    else v[k] = s || null;
  };

  text('name', 'medication name', 120, true);
  text('dosage', 'dosage', 50, true);
  text('category', 'category', 40);
  text('doctor', 'doctor', 120);
  text('notes', 'notes', 2000);
  text('rxcui', 'RxNorm id', 20);
  if (v.rxcui && !/^\d+$/.test(v.rxcui)) errors.rxcui = 'The RxNorm id must be a number.';
  if (v.category === null) v.category = 'Other';

  if (given('frequency')) {
    if (FREQUENCIES.includes(body.frequency)) v.frequency = body.frequency;
    else errors.frequency = `Frequency must be one of: ${FREQUENCIES.join(', ')}.`;
  }

  if (given('times')) {
    const t = body.times;
    if (!Array.isArray(t) || t.length > 12 || !t.every(isTime)) {
      errors.times = 'Dose times must be a list of up to 12 times like "08:00".';
    } else {
      v.times = [...new Set(t)].sort();
    }
  }

  if (given('stock')) {
    if (empty('stock')) v.stock = null;
    else if (Number.isInteger(body.stock) && body.stock >= 0 && body.stock <= 100000) v.stock = body.stock;
    else errors.stock = 'Enter a whole number of 0 or more.';
  }

  for (const k of ['startDate', 'endDate']) {
    if (!given(k)) continue;
    if (empty(k)) v[k] = null;
    else if (isDate(body[k])) v[k] = body[k];
    else errors[k] = 'Use a date like 2026-01-31.';
  }
  if (v.startDate && v.endDate && v.endDate < v.startDate) {
    errors.endDate = 'The end date must be on or after the start date.';
  }

  if (given('active')) {
    if (typeof body.active === 'boolean') v.active = body.active;
    else errors.active = 'Active must be true or false.';
  }

  if (given('color')) {
    if (empty('color')) v.color = null;
    else if (typeof body.color === 'string' && /^#[0-9a-f]{6}$/i.test(body.color)) v.color = body.color;
    else errors.color = 'Colour must look like #0f7b6c.';
  }

  failIfErrors(errors);
  return v;
}

/** PostgreSQL rejected a CHECK constraint, e.g. an end date before an existing start date. */
function rethrowCheck(err) {
  if (err.code === '23514') {
    const e = new HttpError(400, 'Please fix the highlighted fields.');
    e.fields = err.constraint?.includes('stock')
      ? { stock: 'Enter a whole number of 0 or more.' }
      : { endDate: 'The end date must be on or after the start date.' };
    throw e;
  }
  throw err;
}

export default function medicationRoutes(router) {
  /** GET /api/medications — every medication of the signed-in user. */
  router.get('/api/medications', async ({ req, res }) => {
    const { user } = await requireAuth(req);
    const { rows } = await query(
      `SELECT ${COLUMNS} FROM medications WHERE user_id = $1 ORDER BY created_at, id`,
      [user.id]
    );
    sendJson(res, 200, { medications: rows.map(toMedication) });
  });

  /** POST /api/medications — add one. Body: { name, dosage, frequency?, times?, ... } */
  router.post('/api/medications', async ({ req, res }) => {
    const { user } = await requireAuth(req);
    const v = parseMedication(await readJson(req), false);

    // Column names come from COLUMN_FOR (never from the request), values are parameters.
    const keys = Object.keys(v);
    const cols = ['user_id', ...keys.map((k) => COLUMN_FOR[k])];
    const params = [user.id, ...keys.map((k) => v[k])];
    const placeholders = params.map((_, i) => `$${i + 1}`);

    try {
      const { rows } = await query(
        `INSERT INTO medications (${cols.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING ${COLUMNS}`,
        params
      );
      sendJson(res, 201, { medication: toMedication(rows[0]) });
    } catch (err) {
      rethrowCheck(err);
    }
  });

  /** PATCH /api/medications/:id — change some fields. Only fields sent are changed. */
  router.patch('/api/medications/:id', async ({ req, res, params: p }) => {
    const { user } = await requireAuth(req);
    const id = parseId(p.id, 'Medication');
    const v = parseMedication(await readJson(req), true);

    const keys = Object.keys(v);
    const sets = keys.map((k, i) => `${COLUMN_FOR[k]} = $${i + 3}`);
    sets.push('updated_at = now()');

    let rows;
    try {
      ({ rows } = await query(
        `UPDATE medications SET ${sets.join(', ')} WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
        [id, user.id, ...keys.map((k) => v[k])]
      ));
    } catch (err) {
      rethrowCheck(err);
    }
    // Someone else's medication looks exactly like one that doesn't exist.
    if (!rows.length) throw new HttpError(404, 'Medication not found.');
    sendJson(res, 200, { medication: toMedication(rows[0]) });
  });

  /** DELETE /api/medications/:id — also deletes its dose history (ON DELETE CASCADE). */
  router.delete('/api/medications/:id', async ({ req, res, params: p }) => {
    const { user } = await requireAuth(req);
    const id = parseId(p.id, 'Medication');
    const { rowCount } = await query('DELETE FROM medications WHERE id = $1 AND user_id = $2', [id, user.id]);
    if (!rowCount) throw new HttpError(404, 'Medication not found.');
    sendEmpty(res, 204);
  });
}

export { COLUMNS as MEDICATION_COLUMNS };
