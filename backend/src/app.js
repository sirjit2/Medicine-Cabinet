import { Router } from './router.js';
import { HttpError, sendJson, applyCors } from './http.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import medicationRoutes from './routes/medications.js';
import doseRoutes from './routes/doses.js';
import sideEffectRoutes from './routes/sideEffects.js';
import drugRoutes from './routes/drugs.js';

// Register every route once, at startup.
const router = new Router();
healthRoutes(router);
authRoutes(router);
medicationRoutes(router);
doseRoutes(router);
sideEffectRoutes(router);
drugRoutes(router);

// Origins allowed to call the API (the React dev server). Comma-separated in .env.
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim());

/**
 * Handles every incoming request. Node calls this once per request with:
 *   req: what the client sent (method, url, headers, body stream)
 *   res: what we send back
 */
export default async function handleRequest(req, res) {
  try {
    if (applyCors(req, res, allowedOrigins)) return; // preflight answered

    // req.url is only the path + query string, e.g. "/api/health?x=1"
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const found = router.match(req.method, url.pathname);

    if (!found) throw new HttpError(404, `No route for ${req.method} ${url.pathname}`);
    if (found.allowed) {
      res.setHeader('Allow', found.allowed.join(', '));
      throw new HttpError(405, `${req.method} is not allowed here. Use ${found.allowed.join(' or ')}.`);
    }

    // Every handler gets the same "context" object.
    await found.handler({ req, res, params: found.params, query: url.searchParams });
  } catch (err) {
    // Errors we threw on purpose (HttpError) are shown to the client.
    // Anything else is a bug or a database problem: log it, but don't leak details.
    if (err instanceof HttpError) {
      sendJson(res, err.status, err.fields ? { error: err.message, fields: err.fields } : { error: err.message });
    } else {
      console.error(err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong on the server.' });
    }
  }
}
