/**
 * Small checks for request input. The database has its own constraints too,
 * but checking here lets us send a clear message for each field.
 */
import { HttpError } from './http.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 'YYYY-MM-DD' that is a real calendar date (rejects 2026-02-30). */
export function isDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** 'HH:MM' in 24-hour time. */
export const isTime = (value) => typeof value === 'string' && TIME_RE.test(value);

/** A positive whole number, e.g. a row id. */
export const isId = (value) => Number.isInteger(value) && value > 0 && value <= 2147483647;

/** Turns the :id from a URL into a number, or answers 404 for anything else. */
export function parseId(raw, what = 'Item') {
  const id = Number(raw);
  if (!/^\d+$/.test(String(raw)) || !isId(id)) throw new HttpError(404, `${what} not found.`);
  return id;
}

/** Answers 400 with every field problem at once, if there are any. */
export function failIfErrors(errors) {
  if (Object.keys(errors).length) {
    const err = new HttpError(400, 'Please fix the highlighted fields.');
    err.fields = errors;
    throw err;
  }
}
