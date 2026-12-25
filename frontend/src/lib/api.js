/**
 * Talks to the Medicine Cabinet backend.
 * Every request goes through `request`, which adds the session token and turns
 * failures into an ApiError with a message that is safe to show in the UI.
 */

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
const TOKEN_KEY = 'mc_session';

/** An error from the API, with the HTTP status and any per-field messages. */
export class ApiError extends Error {
  constructor(message, status = 0, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

/* ───────── Session token ─────────
 * "Keep me signed in" stores the token in localStorage (survives closing the browser).
 * Otherwise it goes in sessionStorage (cleared when the tab is closed).
 * Storage can be unavailable (private mode, blocked site data), so every access is guarded.
 */
const stores = () => [window.localStorage, window.sessionStorage];

export function getToken() {
  for (const store of stores()) {
    try {
      const t = store.getItem(TOKEN_KEY);
      if (t) return t;
    } catch { /* storage unavailable */ }
  }
  return null;
}

function setToken(token, remember) {
  clearToken();
  try {
    (remember ? window.localStorage : window.sessionStorage).setItem(TOKEN_KEY, token);
  } catch { /* storage unavailable: the session lasts until refresh */ }
}

export function clearToken() {
  for (const store of stores()) {
    try { store.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  }
}

/* ───────── Core request ───────── */

async function request(method, path, body) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // fetch only throws when the server can't be reached at all.
    throw new ApiError("Can't reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return null;

  let data = null;
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }

  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status}).`, res.status, data?.fields || {});
  }
  return data;
}

/* ───────── Auth ───────── */

export async function register({ name, email, password }) {
  const { user, token } = await request('POST', '/auth/register', { name, email, password });
  setToken(token, true);
  return user;
}

export async function login({ email, password, remember = true }) {
  const { user, token } = await request('POST', '/auth/login', { email, password });
  setToken(token, remember);
  return user;
}

/** Returns the signed-in user, or null if there is no valid session. */
export async function getCurrentUser() {
  if (!getToken()) return null;
  try {
    const { user } = await request('GET', '/auth/me');
    return user;
  } catch (err) {
    if (err.status === 401) clearToken(); // expired or logged out elsewhere
    throw err;
  }
}

export async function logout() {
  try {
    await request('POST', '/auth/logout');
  } finally {
    // Sign out locally even if the server call fails.
    clearToken();
  }
}

/* ───────── Medications ───────── */

export const listMedications = async () => (await request('GET', '/medications')).medications;
export const createMedication = async (data) => (await request('POST', '/medications', data)).medication;
/** Sends only the fields to change. */
export const updateMedication = async (id, changes) => (await request('PATCH', `/medications/${id}`, changes)).medication;
export const deleteMedication = (id) => request('DELETE', `/medications/${id}`);

/* ───────── Medicine look-ups (RxNorm and openFDA, through our API) ───────── */

/** Up to 10 medicine names that match what the user has typed. */
export const searchDrugs = async (q) => (await request('GET', `/drugs/search?${new URLSearchParams({ q })}`)).names;
/** The strengths and forms of one medicine, each with its RxNorm id (rxcui). */
export const drugProducts = async (name) => (await request('GET', `/drugs/products?${new URLSearchParams({ name })}`)).products;
/** Label sections from openFDA for a medication, or null when there is no label. */
export const drugLabel = async ({ rxcui, name }) => {
  const params = new URLSearchParams({ name });
  if (rxcui) params.set('rxcui', rxcui);
  return (await request('GET', `/drugs/label?${params}`)).label;
};

/* ───────── Dose log ─────────
 * A dose is identified by its medication and the local date and time it was due.
 */

/** Logged doses between two 'YYYY-MM-DD' dates, inclusive. */
export const listDoses = async (from, to) =>
  (await request('GET', `/doses?${new URLSearchParams({ from, to })}`)).doses;

/** Returns { dose, medication }; the medication carries the updated stock. */
export const logDose = ({ medicationId, date, time, status, lateBy }) =>
  request('PUT', '/doses', { medicationId, date, time, status, lateBy });

/** Returns { medication } with the updated stock. */
export const undoDose = ({ medicationId, date, time }) =>
  request('DELETE', `/doses?${new URLSearchParams({ medicationId, date, time })}`);

/* ───────── Side effects ───────── */

export const listSideEffects = async () => (await request('GET', '/side-effects')).sideEffects;
export const createSideEffect = async (data) => (await request('POST', '/side-effects', data)).sideEffect;
export const deleteSideEffect = (id) => request('DELETE', `/side-effects/${id}`);
