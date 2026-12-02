/**
 * Creates (or resets) all tables by running db/schema.sql.
 * Usage: npm run db:init
 *
 * WARNING: this drops existing tables, so any data in them is lost.
 */
import { readFile } from 'node:fs/promises';
import { pool } from '../src/db.js';

const schemaUrl = new URL('../db/schema.sql', import.meta.url);

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set in backend/.env.');
  console.error('It should look like: DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/medicine_cabinet');
  process.exit(1);
}

try {
  const sql = await readFile(schemaUrl, 'utf8');
  await pool.query(sql);
  const { rows } = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' ORDER BY table_name`
  );
  console.log('Schema created. Tables:', rows.map((r) => r.table_name).join(', '));
} catch (err) {
  console.error('Failed to create schema:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
