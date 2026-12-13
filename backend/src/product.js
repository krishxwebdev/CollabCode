import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { toNodeHandler, fromNodeHeaders } from 'better-auth/node';
import { createAuth } from './auth.js';
import { createCollaboration } from './collaboration.js';
import { roomRoutes } from './rooms.js';
import { ApiError } from './errors.js';

export function createProduct(db, { origin, secret, serveFrontend = true } = {}) {
  const auth = createAuth(db, { origin, secret });
  const live = createCollaboration(db, auth, origin);
  const app = express();
  app.disable('x-powered-by');
  // A separate policy confines user code to an opaque-origin frame and blob worker.
  app.get('/runner/frame', (req, res) => {
    res.set({ 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; connect-src 'none'; sandbox allow-scripts", 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"></head><body><script>${readFileSync(new URL('./runner-frame.js', import.meta.url), 'utf8')}</script></body></html>`);
  });
  app.use(helmet({ contentSecurityPolicy: {
    directives: { 'script-src': ["'self'"], 'worker-src': ["'self'", 'blob:'],
      'style-src': ["'self'", "'unsafe-inline'"], 'connect-src': ["'self'", origin.replace(/^http/, 'ws')],
      'upgrade-insecure-requests': origin.startsWith('https:') ? [] : null },
  } }));
  // Same-origin writes prevent other websites from acting with a user's session cookie.
  app.use('/api', (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin && req.headers.origin !== origin) {
      return next(new ApiError(403, 'ORIGIN_DENIED', 'This request origin is not allowed.'));
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['sec-fetch-site'] === 'cross-site') {
      return next(new ApiError(403, 'ORIGIN_DENIED', 'Cross-site requests are not allowed.'));
    }
    next();
  });
  app.use('/api', rateLimit({ windowMs: 60000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a minute.' } } }));
  // Better Auth must read the original stream before Express parses request bodies.
  app.all('/api/auth/*splat', async (req, res, next) => {
    // Overwrite client-supplied values; only the socket's peer is trusted here.
    req.headers['x-real-ip'] = req.socket.remoteAddress;
    if (req.path.endsWith('/sign-out')) {
      const current = await auth.api.getSession({ headers: fromNodeHeaders(req.headers), query: { disableCookieCache: true } });
      res.on('finish', () => { if (res.statusCode < 400 && current) live.disconnectSession(current.session.id); });
    }
    return toNodeHandler(auth)(req, res, next);
  });
  app.use(express.json({ limit: '16kb' }));
  app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'collabcode', database: db.engine }));
  app.use('/api', async (req, res, next) => {
    const identity = await auth.api.getSession({ headers: fromNodeHeaders(req.headers), query: { disableCookieCache: true } });
    if (!identity) throw new ApiError(401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.');
    req.identity = identity; next();
  });
  app.get('/api/me', (req, res) => res.json({ data: { id: req.identity.user.id, name: req.identity.user.name, email: req.identity.user.email } }));
  app.use('/api', roomRoutes(db, live));
  app.use('/api', (req, res, next) => next(new ApiError(404, 'ROUTE_NOT_FOUND', 'This API route does not exist.')));
  const frontend = resolve('dist');
  if (serveFrontend && existsSync(resolve(frontend, 'index.html'))) {
    app.use(express.static(frontend));
    app.get('/{*path}', (req, res) => res.sendFile(resolve(frontend, 'index.html')));
  }
  app.use((error, req, res, next) => {
    const status = error.type === 'entity.parse.failed' ? 400 : error.type === 'entity.too.large' ? 413 : error.status ?? 500;
    if (status >= 500) console.error('Request failed:', error.name);
    res.status(status).json({ error: { code: error.code ?? (status === 400 ? 'INVALID_JSON' : status === 413 ? 'BODY_TOO_LARGE' : 'INTERNAL_ERROR'),
      message: status >= 500 ? 'Something went wrong. Please try again.' : error.message } });
  });
  const server = createServer(app); live.attach(server);
  return { app, server, auth, live };
}
