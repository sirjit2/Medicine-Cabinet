import { scrypt as scryptCallback, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

/**
 * Password hashing with scrypt, built into Node.
 *
 * Why not just SHA-256? Plain hashes are fast, so an attacker with a stolen database
 * can try billions of guesses per second. scrypt is deliberately slow and memory-hungry,
 * which makes each guess expensive.
 *
 * Why a salt? A random salt per user means two people with the same password get
 * different hashes, and precomputed "rainbow tables" are useless.
 */
const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

/** Returns a string like "scrypt$<salt>$<hash>" to store in users.password_hash. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

/** Checks a login attempt against a stored hash. */
export async function verifyPassword(password, stored) {
  const [algorithm, saltB64, hashB64] = String(stored).split('$');
  if (algorithm !== 'scrypt' || !saltB64 || !hashB64) return false;

  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);

  // timingSafeEqual takes the same time whether the first or last byte differs,
  // so an attacker can't learn anything from how long the comparison took.
  return timingSafeEqual(actual, expected);
}
