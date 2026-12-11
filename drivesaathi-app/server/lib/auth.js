import crypto from 'node:crypto';
import { hmac } from '../config.js';
import { HttpError, forbidden } from './validate.js';

const SESSION_DAYS = 30;

export function createSession(db, cfg, userId, deviceId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash, user_id, device_id, expires_at) VALUES (?,?,?,?)')
    .run(hmac(cfg.secret, token), userId, deviceId, Date.now() + SESSION_DAYS * 86400000);
  return token;
}

export function deviceIdOf(req) {
  const d = String(req.get('x-device-id') || '').trim();
  return /^[A-Za-z0-9-]{8,64}$/.test(d) ? d : null;
}

/** Express middleware: loads req.user from the Bearer token. */
export function authenticate(db, cfg) {
  return (req, _res, next) => {
    const h = req.get('authorization') || '';
    const token = h.startsWith('Bearer ') ? h.slice(7).trim() : null;
    if (!token) return next();
    const s = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(hmac(cfg.secret, token));
    if (!s || s.expires_at < Date.now()) return next();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id);
    if (!user) return next();
    if (user.status === 'blocked') {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
      return next(forbidden('आपका अकाउंट ब्लॉक कर दिया गया है। सपोर्ट से संपर्क करें।', 'blocked'));
    }
    req.user = user;
    req.sessionHash = s.token_hash;
    next();
  };
}

export function requireRole(role) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'कृपया दोबारा लॉगिन करें', 'unauthenticated'));
    if (req.user.role !== role) return next(forbidden());
    next();
  };
}

/** Very small in-memory rate limiter (per key, sliding window). */
export function makeLimiter() {
  const hits = new Map();
  return function limit(key, max, windowMs) {
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) {
      hits.set(key, arr);
      return false;
    }
    arr.push(now);
    hits.set(key, arr);
    if (hits.size > 50000) hits.clear();
    return true;
  };
}
