import { randomBytes, createHash } from 'node:crypto';
import { query } from '../db.js';
import { HttpError } from '../http.js';

const SESSION_DAYS = 7;

/** The token is only ever stored as a hash, like a password. */
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

/** Starts a session for a user and returns the token to give to the browser. */
export async function createSession(userId) {
  const token = randomBytes(32).toString('base64url'); // 256 random bits: unguessable
  await query(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [userId, hashToken(token), SESSION_DAYS]
  );
  // Tidy up: remove this user's expired sessions.
  await query('DELETE FROM sessions WHERE user_id = $1 AND expires_at < now()', [userId]);
  return token;
}

/** Ends a session (logout). */
export async function deleteSession(token) {
  await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

/** Reads "Authorization: Bearer <token>" from the request. */
function readBearerToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

/**
 * Use at the start of any route that needs a logged-in user:
 *   const { user } = await requireAuth(req);
 * Throws 401 if there is no valid, unexpired session.
 */
export async function requireAuth(req) {
  const token = readBearerToken(req);
  if (!token) throw new HttpError(401, 'You need to sign in.');

  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.role, u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)]
  );
  if (!rows[0]) throw new HttpError(401, 'Your session has expired. Please sign in again.');

  return { user: rows[0], token };
}
