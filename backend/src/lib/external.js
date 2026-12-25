/**
 * Calls to outside services (RxNorm, openFDA), with a time limit and a small in-memory cache.
 * Medicine data changes slowly, so caching for hours keeps the app fast and well inside
 * the services' rate limits.
 */
import { HttpError } from '../http.js';

const TIMEOUT_MS = 8000;
const MAX_CACHE_ENTRIES = 500;
const cache = new Map(); // key -> { value, expires }

/**
 * Returns the cached value for `key`, or runs `load` and caches what it returns.
 * Failures are not cached, so the next request tries again.
 */
export async function cached(key, ttlMs, load) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  const value = await load();
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value); // drop the oldest
  cache.set(key, { value, expires: Date.now() + ttlMs });
  return value;
}

/**
 * GET a JSON URL. Answers 502 with a friendly message if the service is slow or down,
 * so the page can tell the user to type the details in themselves.
 * `notFound` lists statuses that mean "no results" rather than an error; they return null.
 */
export async function getJson(url, serviceName, { notFound = [] } = {}) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } });
  } catch {
    throw new HttpError(502, `${serviceName} is not responding right now. Please try again later.`);
  }
  if (notFound.includes(res.status)) return null;
  if (!res.ok) {
    throw new HttpError(502, `${serviceName} could not answer right now (${res.status}). Please try again later.`);
  }
  try {
    return await res.json();
  } catch {
    throw new HttpError(502, `${serviceName} sent an answer we could not read.`);
  }
}
