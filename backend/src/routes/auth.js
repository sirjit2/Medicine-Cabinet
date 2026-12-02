import { query } from '../db.js';
import { HttpError, sendJson, sendEmpty, readJson } from '../http.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { createSession, deleteSession, requireAuth } from '../auth/sessions.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ROLES = ['patient', 'caregiver', 'clinician'];

// Used when an email isn't registered, so a failed login takes the same time either
// way. Otherwise an attacker could tell which emails have accounts by timing replies.
const DUMMY_HASH = await hashPassword('not-a-real-password');

/** Only ever send these fields to the client, never password_hash. */
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.created_at });

/** Collects every problem with the input, so the form can show them all at once. */
function validateRegister({ name, email, password, role }) {
  const errors = {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
    errors.name = 'Enter your full name (2 to 100 characters).';
  }
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim()) || email.length > 255) {
    errors.email = 'Enter a valid email address.';
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    errors.password = 'Use 8 to 128 characters.';
  }
  if (role !== undefined && !ROLES.includes(role)) {
    errors.role = `Role must be one of: ${ROLES.join(', ')}.`;
  }
  return errors;
}

export default function authRoutes(router) {
  /**
   * POST /api/auth/register
   * Body: { name, email, password, role? }
   * Creates the account and signs the user in.
   */
  router.post('/api/auth/register', async ({ req, res }) => {
    const body = await readJson(req);
    const errors = validateRegister(body);
    if (Object.keys(errors).length) {
      return sendJson(res, 400, { error: 'Please fix the highlighted fields.', fields: errors });
    }

    const passwordHash = await hashPassword(body.password);
    let user;
    try {
      const { rows } = await query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, email, role, created_at`,
        [body.name.trim(), body.email.trim().toLowerCase(), passwordHash, body.role || 'patient']
      );
      user = rows[0];
    } catch (err) {
      // 23505 is PostgreSQL's code for "unique constraint violated": the email is taken.
      if (err.code === '23505') {
        return sendJson(res, 409, { error: 'An account with this email already exists.', fields: { email: 'This email is already registered.' } });
      }
      throw err;
    }

    const token = await createSession(user.id);
    sendJson(res, 201, { user: publicUser(user), token });
  });

  /**
   * POST /api/auth/login
   * Body: { email, password }
   */
  router.post('/api/auth/login', async ({ req, res }) => {
    const { email, password } = await readJson(req);
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      throw new HttpError(400, 'Enter your email and password.');
    }

    const { rows } = await query(
      'SELECT id, name, email, role, created_at, password_hash FROM users WHERE email = $1',
      [email.trim().toLowerCase()]
    );
    const user = rows[0];
    const ok = await verifyPassword(password, user ? user.password_hash : DUMMY_HASH);

    // Same message whether the email or the password was wrong: don't reveal which.
    if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect.');

    const token = await createSession(user.id);
    sendJson(res, 200, { user: publicUser(user), token });
  });

  /**
   * GET /api/auth/me
   * Returns the signed-in user. The frontend calls this on page load to restore a session.
   */
  router.get('/api/auth/me', async ({ req, res }) => {
    const { user } = await requireAuth(req);
    sendJson(res, 200, { user: publicUser(user) });
  });

  /**
   * POST /api/auth/logout
   * Deletes the session so the token stops working immediately.
   */
  router.post('/api/auth/logout', async ({ req, res }) => {
    const { token } = await requireAuth(req);
    await deleteSession(token);
    sendEmpty(res, 204);
  });
}
