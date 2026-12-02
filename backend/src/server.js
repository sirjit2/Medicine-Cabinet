import { createServer } from 'node:http';
import handleRequest from './app.js';
import { pool } from './db.js';

const port = Number(process.env.PORT) || 4000;

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

// Check the database is reachable before accepting requests.
try {
  await pool.query('SELECT 1');
  console.log('Connected to PostgreSQL');
} catch (err) {
  console.error('Could not connect to PostgreSQL:', err.message);
  console.error('Check that Postgres is running and DATABASE_URL in .env is correct.');
  process.exit(1);
}

// Node's built-in HTTP server: calls handleRequest for every request.
const server = createServer(handleRequest);

server.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
