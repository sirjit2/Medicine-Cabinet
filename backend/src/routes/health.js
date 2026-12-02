import { query } from '../db.js';
import { sendJson } from '../http.js';

/** Registers the health-check route on the router. */
export default function healthRoutes(router) {
  /**
   * GET /api/health
   * Confirms the API is running and can reach the database.
   */
  router.get('/api/health', async ({ res }) => {
    const { rows } = await query('SELECT now() AS time, current_database() AS database');
    sendJson(res, 200, { status: 'ok', database: rows[0].database, time: rows[0].time });
  });
}
