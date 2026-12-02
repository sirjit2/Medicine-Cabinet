import pg from 'pg';

// By default pg turns a DATE column into a JavaScript Date at midnight in the server's
// time zone, which can shift it by a day. Keep dates as plain 'YYYY-MM-DD' strings.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/**
 * One shared connection pool for the whole app.
 * A pool keeps a few open connections to PostgreSQL and lends them out per query,
 * which is much faster than connecting from scratch on every request.
 */
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

// Log (rather than crash on) errors from idle connections, e.g. if Postgres restarts.
pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL error on an idle client:', err.message);
});

/**
 * Run a parameterised query.
 * Always pass user input through `params` ($1, $2, ...) and never by
 * building the SQL string yourself: that is what prevents SQL injection.
 *
 *   await query('SELECT * FROM users WHERE email = $1', [email]);
 */
export const query = (text, params) => pool.query(text, params);

/**
 * Run several queries as one transaction: either all of them are saved or none are.
 * The callback gets its own client; use client.query inside it, not query().
 *
 *   await transaction(async (client) => {
 *     await client.query('UPDATE ...');
 *     await client.query('INSERT ...');
 *   });
 */
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
