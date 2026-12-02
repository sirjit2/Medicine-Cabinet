import pg from 'pg';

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
