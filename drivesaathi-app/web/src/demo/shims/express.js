// A small Express-compatible router that runs the real API routes inside the browser (offline demo build).

function compile(path, prefix) {
  if (path instanceof RegExp) return { re: path, keys: [] };
  const keys = [];
  const src = path.replace(/\/+$/, '').replace(/[.+*?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_m, k) => { keys.push(k); return '([^/]+)'; });
  return { re: new RegExp(`^${src}${prefix ? '(?=/|$)' : '/?$'}`), keys };
}

function makeRouter() {
  const stack = [];
  const add = (method, path, prefix, handlers) => {
    const c = compile(path, prefix);
    for (const h of handlers.flat()) stack.push({ method, prefix, ...c, h });
  };
  const router = {
    stack,
    locals: {},
    use(...args) { const path = typeof args[0] === 'string' ? args.shift() : '/'; add(null, path === '/' ? '' : path, true, args); return router; },
    get(path, ...h) { add('GET', path, false, h); return router; },
    post(path, ...h) { add('POST', path, false, h); return router; },
    put(path, ...h) { add('PUT', path, false, h); return router; },
    delete(path, ...h) { add('DELETE', path, false, h); return router; },
    set() { return router; },
    disable() { return router; },
    listen() { return { close() {} }; },
    handle(req, res, out) {
      let i = 0;
      const rel = req.relPath;
      const next = (err) => {
        if (res.finished) return;
        req.relPath = rel;
        const layer = stack[i++];
        if (!layer) { out(err); return; }
        if (layer.method && layer.method !== req.method) { next(err); return; }
        const m = layer.re.exec(rel);
        if (!m) { next(err); return; }
        const isErrorHandler = !layer.h.handle && layer.h.length === 4;
        if (err ? !isErrorHandler : isErrorHandler) { next(err); return; }
        const params = {};
        layer.keys.forEach((k, j) => { params[k] = decodeURIComponent(m[j + 1]); });
        if (layer.h.handle) {
          req.relPath = rel.slice(m[0].length) || '/';
          layer.h.handle(req, res, (e) => { req.relPath = rel; next(e); });
          return;
        }
        req.params = params;
        try {
          const r = err ? layer.h(err, req, res, next) : layer.h(req, res, next);
          if (r && typeof r.then === 'function') r.catch(next);
        } catch (e) {
          next(e);
        }
      };
      next();
    },
  };
  return router;
}

export function Router() { return makeRouter(); }

function express() { return makeRouter(); }
express.Router = Router;
express.json = () => (_req, _res, next) => next();
express.static = () => (_req, _res, next) => next();

/** Runs one request through an app built with this shim; resolves to { status, headers, body }. */
export function dispatch(app, { method, url, headers = {}, body }) {
  return new Promise((resolve) => {
    const u = new URL(url, 'http://demo.local');
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    const req = {
      method: method.toUpperCase(), path: u.pathname, url: u.pathname + u.search, relPath: u.pathname,
      query: Object.fromEntries(u.searchParams), headers: lower, params: {}, ip: '127.0.0.1',
      body: (() => { try { return body ? JSON.parse(body) : {}; } catch { return {}; } })(),
      get(name) { return lower[name.toLowerCase()]; },
    };
    const res = {
      statusCode: 200, headers: {}, finished: false,
      status(c) { this.statusCode = c; return this; },
      set(k, v) { if (typeof k === 'object') Object.assign(this.headers, k); else this.headers[k] = v; return this; },
      json(o) { this.headers['Content-Type'] = 'application/json'; return this.send(JSON.stringify(o)); },
      send(b) { if (this.finished) return this; this.finished = true; resolve({ status: this.statusCode, headers: this.headers, body: b }); return this; },
    };
    app.handle(req, res, (err) => res.status(err ? 500 : 404).json({ error: err ? String(err.message) : 'Not found' }));
  });
}

export default express;
