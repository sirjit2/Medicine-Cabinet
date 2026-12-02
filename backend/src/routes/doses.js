import { query, transaction } from '../db.js';
import { HttpError, sendJson, readJson } from '../http.js';
import { requireAuth } from '../auth/sessions.js';
import { isDate, isTime, isId, failIfErrors } from '../validate.js';
import { toMedication, MEDICATION_COLUMNS } from './medications.js';

const STATUSES = ['taken', 'skipped'];
const MAX_RANGE_DAYS = 366;

const toDose = (r) => ({
  medicationId: r.medication_id,
  date: r.dose_date,
  time: r.dose_time,
  status: r.status,
  lateBy: r.late_by_min,
  loggedAt: r.logged_at,
});

const DOSE_COLUMNS = `medication_id, dose_date, to_char(dose_time, 'HH24:MI') AS dose_time, status, late_by_min, logged_at`;

/** Which dose: the medication plus the local date and time it was due. */
function parseDoseKey(src) {
  const errors = {};
  const medicationId = Number(src.medicationId);
  if (!isId(medicationId)) errors.medicationId = 'Choose a medication.';
  if (!isDate(src.date)) errors.date = 'Use a date like 2026-01-31.';
  if (!isTime(src.time)) errors.time = 'Use a time like 08:00.';
  return { errors, key: { medicationId, date: src.date, time: src.time } };
}

/**
 * Locks the medication row (so two quick taps can't both change the stock from
 * the same starting value) and checks it belongs to the user.
 */
async function lockMedication(client, medicationId, userId) {
  const { rows } = await client.query(
    'SELECT id FROM medications WHERE id = $1 AND user_id = $2 FOR UPDATE',
    [medicationId, userId]
  );
  if (!rows.length) throw new HttpError(404, 'Medication not found.');
}

/** Changes stock by delta (never below 0) and returns the updated medication. */
async function adjustStock(client, medicationId, delta) {
  const { rows } = await client.query(
    `UPDATE medications
        SET stock = CASE WHEN stock IS NULL THEN NULL ELSE GREATEST(stock + $2, 0) END,
            updated_at = CASE WHEN $2 = 0 THEN updated_at ELSE now() END
      WHERE id = $1
  RETURNING ${MEDICATION_COLUMNS}`,
    [medicationId, delta]
  );
  return toMedication(rows[0]);
}

export default function doseRoutes(router) {
  /**
   * GET /api/doses?from=2026-11-01&to=2026-12-02
   * Logged doses between two dates (inclusive). The client sends its own local dates.
   */
  router.get('/api/doses', async ({ req, res, query: q }) => {
    const { user } = await requireAuth(req);
    const from = q.get('from');
    const to = q.get('to');
    if (!isDate(from) || !isDate(to)) throw new HttpError(400, 'Send from and to as dates like 2026-01-31.');
    if (to < from) throw new HttpError(400, '"to" must be on or after "from".');
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (days > MAX_RANGE_DAYS) throw new HttpError(400, `Ask for at most ${MAX_RANGE_DAYS} days at a time.`);

    const { rows } = await query(
      `SELECT d.medication_id, d.dose_date, to_char(d.dose_time, 'HH24:MI') AS dose_time,
              d.status, d.late_by_min, d.logged_at
         FROM dose_logs d
         JOIN medications m ON m.id = d.medication_id
        WHERE m.user_id = $1 AND d.dose_date BETWEEN $2 AND $3
        ORDER BY d.dose_date, d.dose_time`,
      [user.id, from, to]
    );
    sendJson(res, 200, { doses: rows.map(toDose) });
  });

  /**
   * PUT /api/doses
   * Body: { medicationId, date, time, status: 'taken' | 'skipped', lateBy? }
   * Logs a dose, or changes how it was logged. Taking a dose uses one from the stock.
   * Returns the dose and the medication (with its new stock).
   */
  router.put('/api/doses', async ({ req, res }) => {
    const { user } = await requireAuth(req);
    const body = await readJson(req);
    const { errors, key } = parseDoseKey(body);
    if (!STATUSES.includes(body.status)) errors.status = 'Status must be taken or skipped.';
    const lateBy = body.lateBy === undefined || body.lateBy === null ? null : body.lateBy;
    if (lateBy !== null && !(Number.isInteger(lateBy) && Math.abs(lateBy) <= 2880)) {
      errors.lateBy = 'lateBy must be a whole number of minutes.';
    }
    failIfErrors(errors);

    const result = await transaction(async (client) => {
      await lockMedication(client, key.medicationId, user.id);

      const before = await client.query(
        'SELECT status FROM dose_logs WHERE medication_id = $1 AND dose_date = $2 AND dose_time = $3',
        [key.medicationId, key.date, key.time]
      );
      const wasTaken = before.rows[0]?.status === 'taken';

      const { rows } = await client.query(
        `INSERT INTO dose_logs (medication_id, dose_date, dose_time, status, late_by_min)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (medication_id, dose_date, dose_time)
         DO UPDATE SET status = EXCLUDED.status, late_by_min = EXCLUDED.late_by_min, logged_at = now()
         RETURNING ${DOSE_COLUMNS}`,
        [key.medicationId, key.date, key.time, body.status, body.status === 'taken' ? lateBy : null]
      );

      const isTaken = body.status === 'taken';
      const delta = (wasTaken ? 1 : 0) - (isTaken ? 1 : 0); // -1 when newly taken, +1 when un-taken
      const medication = await adjustStock(client, key.medicationId, delta);
      return { dose: toDose(rows[0]), medication };
    });

    sendJson(res, 200, result);
  });

  /**
   * DELETE /api/doses?medicationId=1&date=2026-12-02&time=08:00
   * Undoes a logged dose. If it had been taken, the dose goes back into stock.
   */
  router.delete('/api/doses', async ({ req, res, query: q }) => {
    const { user } = await requireAuth(req);
    const { errors, key } = parseDoseKey(Object.fromEntries(q));
    failIfErrors(errors);

    const result = await transaction(async (client) => {
      await lockMedication(client, key.medicationId, user.id);
      const { rows } = await client.query(
        `DELETE FROM dose_logs WHERE medication_id = $1 AND dose_date = $2 AND dose_time = $3
         RETURNING status`,
        [key.medicationId, key.date, key.time]
      );
      if (!rows.length) throw new HttpError(404, 'That dose has not been logged.');
      const medication = await adjustStock(client, key.medicationId, rows[0].status === 'taken' ? 1 : 0);
      return { medication };
    });

    sendJson(res, 200, result);
  });
}
