/**
 * A tiny router: maps "METHOD /path" to a handler function.
 *
 * Paths can contain parameters, written with a colon:
 *   router.get('/api/medications/:id', handler)
 * matches /api/medications/42 and gives the handler params.id === '42'.
 */
export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, path, handler) {
    // Turn '/api/medications/:id' into the regular expression ^/api/medications/([^/]+)$
    const paramNames = [];
    const pattern = path.replace(/:(\w+)/g, (_, name) => {
      paramNames.push(name);
      return '([^/]+)';
    });
    this.routes.push({ method, regex: new RegExp(`^${pattern}/?$`), paramNames, handler });
  }

  get(path, handler) { this.add('GET', path, handler); }
  post(path, handler) { this.add('POST', path, handler); }
  put(path, handler) { this.add('PUT', path, handler); }
  patch(path, handler) { this.add('PATCH', path, handler); }
  delete(path, handler) { this.add('DELETE', path, handler); }

  /**
   * Find the handler for a request.
   * Returns { handler, params }, or { allowed } listing valid methods when only the
   * method is wrong (so we can answer 405 instead of 404), or null for no match.
   */
  match(method, pathname) {
    const allowed = [];
    for (const route of this.routes) {
      const m = route.regex.exec(pathname);
      if (!m) continue;
      if (route.method !== method) {
        allowed.push(route.method);
        continue;
      }
      const params = {};
      route.paramNames.forEach((name, i) => { params[name] = decodeURIComponent(m[i + 1]); });
      return { handler: route.handler, params };
    }
    return allowed.length ? { allowed } : null;
  }
}
