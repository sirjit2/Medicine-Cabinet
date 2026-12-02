/**
 * Small helpers for working with Node's built-in http module.
 * These replace what a framework like Express would normally do for us.
 */

/** An error that carries an HTTP status code and is safe to show to the client. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Send a JSON response with the given status code. */
export function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/** Send an empty response, e.g. 204 No Content after a delete. */
export function sendEmpty(res, status = 204) {
  res.writeHead(status);
  res.end();
}

const MAX_BODY_BYTES = 100 * 1024; // 100 KB is plenty for this API

/**
 * Read the request body and parse it as JSON.
 * A request body arrives in chunks (a stream), so we collect them first.
 */
export async function readJson(req) {
  const type = req.headers['content-type'] || '';
  if (!type.includes('application/json')) {
    throw new HttpError(415, 'Send the request body as JSON (Content-Type: application/json).');
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk);
  }

  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON.');
  }
}

/**
 * CORS: browsers block a page on one origin (http://localhost:5173) from reading
 * responses from another (http://localhost:4000) unless the server allows it.
 * Returns true when the request was a CORS "preflight" that has now been answered.
 */
export function applyCors(req, res, allowedOrigins) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }

  // Before a POST/PUT/DELETE with JSON, the browser first asks permission with OPTIONS.
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
    sendEmpty(res, 204);
    return true;
  }
  return false;
}
