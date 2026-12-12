import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { openDb } from './db.js';
import { authenticate, requireRole, makeLimiter } from './lib/auth.js';
import { HttpError } from './lib/validate.js';
import { sweep } from './lib/bookings.js';
import authRoutes from './routes/auth.js';
import customerRoutes from './routes/customer.js';
import driverRoutes from './routes/driver.js';
import adminRoutes from './routes/admin.js';
import { safetyRoutes, fileRoutes, publicRoutes } from './routes/common.js';

export function createApp(cfg) {
  const db = openDb(cfg.dbPath);
  fs.mkdirSync(cfg.uploadDir, { recursive: true });
  const limit = makeLimiter();
  const ctx = { db, cfg, limit };
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'geolocation=(self), camera=(self), microphone=()',
      'Content-Security-Policy': [
        "default-src 'self'",
        "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "connect-src 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    });
    next();
  });
  app.use(express.json({ limit: '7mb' }));

  // General API rate limit per IP (protects against scripted abuse).
  app.use('/api', (req, _res, next) => {
    if (!cfg.demoMode && !limit(`api:${req.ip}`, 600, 60000)) return next(new HttpError(429, 'बहुत ज़्यादा रिक्वेस्ट, थोड़ी देर बाद कोशिश करें'));
    next();
  });
  app.use('/api', authenticate(db, cfg));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes(ctx));
  app.use('/api/public', publicRoutes(ctx));
  app.use('/api/customer', requireRole('customer'), customerRoutes(ctx));
  app.use('/api/driver', requireRole('driver'), driverRoutes(ctx));
  app.use('/api/admin', requireRole('admin'), adminRoutes(ctx));
  app.use('/api/trip', safetyRoutes(ctx));
  app.use('/api/files', fileRoutes(ctx));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'API नहीं मिली')));

  // Built web app (PWA). Any non-API path returns index.html so client routing works.
  if (fs.existsSync(cfg.webDist)) {
    app.use(express.static(cfg.webDist, {
      setHeaders(res, file) {
        if (file.endsWith('sw.js') || file.endsWith('index.html')) res.set('Cache-Control', 'no-cache');
      },
    }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(cfg.webDist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'फ़ोटो/डेटा बहुत बड़ा है' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'डेटा सही नहीं है' });
    console.error(err);
    res.status(500).json({ error: 'सर्वर में दिक़्क़त आई, थोड़ी देर बाद कोशिश करें' });
  });

  const timer = setInterval(() => { try { sweep(db); } catch (e) { console.error('sweep', e); } }, 60000);
  timer.unref?.();
  app.locals.db = db;
  app.locals.close = () => { clearInterval(timer); db.close(); };
  return app;
}
