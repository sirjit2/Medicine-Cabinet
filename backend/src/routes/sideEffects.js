import { query, transaction } from '../db.js';
import { HttpError, sendJson, sendEmpty, readJson } from '../http.js';
import { requireAuth } from '../auth/sessions.js';
import { isDate, isId, parseId, failIfErrors } from '../validate.js';

/** Each side effect with the ids of the medications it is linked to. */
const SELECT = `
  SELECT s.id, s.symptom, s.severity, s.occurred_on, s.notes, s.created_at,
         COALESCE(array_agg(l.medication_id ORDER BY l.medication_id)
                  FILTER (WHERE l.medication_id IS NOT NULL), '{}') AS linked_meds
    FROM side_effects s
    LEFT JOIN side_effect_medications l ON l.side_effect_id = s.id`;

const toSideEffect = (r) => ({
  id: r.id,
  date: r.occurred_on,
  symptom: r.symptom,
  severity: r.severity,
  linkedMeds: r.linked_meds,
  notes: r.notes ?? '',
  createdAt: r.created_at,
});

function parseSideEffect(body) {
  const errors = {};
  const symptom = typeof body.symptom === 'string' ? body.symptom.trim() : '';
  if (!symptom) errors.symptom = 'Choose or type a symptom.';
  else if (symptom.length > 120) errors.symptom = 'Keep the symptom under 120 characters.';

  if (!(Number.isInteger(body.severity) && body.severity >= 1 && body.severity <= 5)) {
    errors.severity = 'Severity must be a number from 1 to 5.';
  }
  if (!isDate(body.date)) errors.date = 'Use a date like 2026-01-31.';

  const notes = body.notes == null ? '' : body.notes;
  if (typeof notes !== 'string' || notes.length > 2000) errors.notes = 'Keep notes under 2000 characters.';

  const linked = body.linkedMeds ?? [];
  if (!Array.isArray(linked) || linked.length > 50 || !linked.every(isId)) {
    errors.linkedMeds = 'Linked medications must be a list of medication ids.';
  }

  failIfErrors(errors);
  return { symptom, severity: body.severity, date: body.date, notes: notes.trim() || null, linked: [...new Set(linked)] };
}

export default function sideEffectRoutes(router) {
  /** GET /api/side-effects — newest first. */
  router.get('/api/side-effects', async ({ req, res }) => {
    const { user } = await requireAuth(req);
    const { rows } = await query(
      `${SELECT} WHERE s.user_id = $1 GROUP BY s.id ORDER BY s.occurred_on DESC, s.id DESC`,
      [user.id]
    );
    sendJson(res, 200, { sideEffects: rows.map(toSideEffect) });
  });

  /** POST /api/side-effects — Body: { date, symptom, severity, linkedMeds?, notes? } */
  router.post('/api/side-effects', async ({ req, res }) => {
    const { user } = await requireAuth(req);
    const v = parseSideEffect(await readJson(req));

    const row = await transaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO side_effects (user_id, symptom, severity, occurred_on, notes)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [user.id, v.symptom, v.severity, v.date, v.notes]
      );
      const id = rows[0].id;

      if (v.linked.length) {
        // Only link medications that belong to this user; anything else is refused.
        const linked = await client.query(
          `INSERT INTO side_effect_medications (side_effect_id, medication_id)
           SELECT $1, id FROM medications WHERE user_id = $2 AND id = ANY($3::int[])`,
          [id, user.id, v.linked]
        );
        if (linked.rowCount !== v.linked.length) {
          const e = new HttpError(400, 'Please fix the highlighted fields.');
          e.fields = { linkedMeds: 'One of the linked medications was not found.' };
          throw e; // rolls back the whole insert
        }
      }

      const { rows: full } = await client.query(`${SELECT} WHERE s.id = $1 GROUP BY s.id`, [id]);
      return full[0];
    });

    sendJson(res, 201, { sideEffect: toSideEffect(row) });
  });

  /** DELETE /api/side-effects/:id */
  router.delete('/api/side-effects/:id', async ({ req, res, params }) => {
    const { user } = await requireAuth(req);
    const id = parseId(params.id, 'Side effect');
    const { rowCount } = await query('DELETE FROM side_effects WHERE id = $1 AND user_id = $2', [id, user.id]);
    if (!rowCount) throw new HttpError(404, 'Side effect not found.');
    sendEmpty(res, 204);
  });
}
