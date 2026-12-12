import crypto from 'node:crypto';
import { Router } from 'express';
import { hmac } from '../config.js';
import { createSession, deviceIdOf } from '../lib/auth.js';
import { sendOtpSms } from '../lib/sms.js';
import { bad, forbidden, normalizePhone, isObviouslyFakePhone, oneOf, str, HttpError } from '../lib/validate.js';
import { isBlacklisted, raiseFlag } from '../lib/flags.js';
import { tx } from '../db.js';

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export default function authRoutes({ db, cfg, limit }) {
  const r = Router();

  function checkRoleAllowed(phone, role) {
    if (role === 'admin' && !cfg.adminPhones.includes(phone)) {
      throw forbidden('यह नंबर मैनेजमेंट टीम में नहीं है');
    }
    if (role !== 'admin' && isObviouslyFakePhone(phone)) throw bad('कृपया अपना असली मोबाइल नंबर डालें');
  }

  // Step 1: request an OTP
  r.post('/otp/request', async (req, res) => {
    const role = oneOf(req.body.role, ['customer', 'driver', 'admin'], 'रोल');
    const phone = normalizePhone(req.body.phone);
    if (!phone) throw bad('10 अंकों का सही मोबाइल नंबर डालें');
    checkRoleAllowed(phone, role);
    const deviceId = deviceIdOf(req);
    if (isBlacklisted(db, 'phone', phone) || isBlacklisted(db, 'device', deviceId)) {
      throw forbidden('इस नंबर/फ़ोन से रजिस्ट्रेशन की अनुमति नहीं है। सपोर्ट से संपर्क करें।', 'blacklisted');
    }
    if (!cfg.demoMode && (!limit(`otp:${phone}`, 3, 10 * 60000) || !limit(`otp-ip:${req.ip}`, 15, 60 * 60000))) {
      throw new HttpError(429, 'बहुत बार OTP माँगा गया। 10 मिनट बाद कोशिश करें।');
    }
    const code = String(crypto.randomInt(100000, 1000000));
    db.prepare('DELETE FROM otp_codes WHERE phone = ? AND role = ?').run(phone, role);
    db.prepare('INSERT INTO otp_codes (phone, role, code_hash, expires_at, created_at) VALUES (?,?,?,?,?)')
      .run(phone, role, hmac(cfg.secret, `${phone}:${role}:${code}`), Date.now() + OTP_TTL_MS, Date.now());
    await sendOtpSms(cfg, phone, code);
    res.json({ ok: true, expiresInSec: OTP_TTL_MS / 1000, ...(cfg.devOtp ? { devOtp: code } : {}) });
  });

  // Step 2: verify the OTP → session token
  r.post('/otp/verify', (req, res) => {
    const role = oneOf(req.body.role, ['customer', 'driver', 'admin'], 'रोल');
    const phone = normalizePhone(req.body.phone);
    if (!phone) throw bad('10 अंकों का सही मोबाइल नंबर डालें');
    checkRoleAllowed(phone, role);
    const code = String(req.body.code || '').trim();
    const deviceId = deviceIdOf(req);

    const otp = db.prepare('SELECT * FROM otp_codes WHERE phone = ? AND role = ? ORDER BY id DESC LIMIT 1').get(phone, role);
    if (!otp || otp.expires_at < Date.now()) throw bad('OTP एक्सपायर हो गया है, नया OTP माँगें', 'otp_expired');
    if (otp.attempts >= MAX_ATTEMPTS) throw bad('बहुत बार गलत OTP डाला गया, नया OTP माँगें', 'otp_locked');
    const expected = Buffer.from(otp.code_hash, 'hex');
    const given = Buffer.from(hmac(cfg.secret, `${phone}:${role}:${code}`), 'hex');
    if (!crypto.timingSafeEqual(expected, given)) {
      db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?').run(otp.id);
      throw bad(`OTP गलत है (${MAX_ATTEMPTS - otp.attempts - 1} कोशिश बाक़ी)`, 'otp_wrong');
    }

    const result = tx(db, () => {
      db.prepare('DELETE FROM otp_codes WHERE id = ?').run(otp.id);
      let user = db.prepare('SELECT * FROM users WHERE phone = ? AND role = ?').get(phone, role);
      let isNew = false;
      if (!user) {
        const name = str(req.body.name, { max: 60 });
        const id = db.prepare('INSERT INTO users (phone, role, name) VALUES (?,?,?)').run(phone, role, name).lastInsertRowid;
        if (role === 'driver') db.prepare('INSERT INTO driver_profiles (user_id) VALUES (?)').run(id);
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
        isNew = true;
      }
      if (user.status === 'blocked') throw forbidden('आपका अकाउंट ब्लॉक कर दिया गया है। सपोर्ट से संपर्क करें।', 'blocked');
      // The offline demo plays every role on one phone, so the multi-account check is skipped there.
      if (deviceId && !cfg.demoMode) {
        db.prepare('INSERT OR IGNORE INTO user_devices (user_id, device_id) VALUES (?,?)').run(user.id, deviceId);
        db.prepare('UPDATE users SET last_device_id = ? WHERE id = ?').run(deviceId, user.id);
        // Fraud signal: many customer accounts from one phone handset (coupon abuse, fake accounts).
        const n = db.prepare(`SELECT COUNT(DISTINCT ud.user_id) n FROM user_devices ud JOIN users u ON u.id = ud.user_id
                              WHERE ud.device_id = ? AND u.role = ?`).get(deviceId, role).n;
        if (n >= 3) {
          raiseFlag(db, { kind: 'multi_account_device', userId: user.id,
            message: `एक ही फ़ोन (डिवाइस) से ${n} अलग-अलग ${role === 'driver' ? 'ड्राइवर' : 'ग्राहक'} अकाउंट बने हैं — जाँच करें।`,
            dedupeKey: `multidev:${role}:${deviceId}:${n}` });
        }
      }
      const token = createSession(db, cfg, user.id, deviceId);
      return { token, isNew, user: publicUser(db, user) };
    });
    res.json(result);
  });

  r.post('/logout', (req, res) => {
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionHash);
    res.json({ ok: true });
  });

  r.get('/me', (req, res) => {
    if (!req.user) throw new HttpError(401, 'कृपया लॉगिन करें', 'unauthenticated');
    res.json({ user: publicUser(db, req.user) });
  });

  return r;
}

export function publicUser(db, u) {
  const out = {
    id: u.id, phone: u.phone, role: u.role, name: u.name, gender: u.gender, status: u.status, statusReason: u.status_reason,
    emergencyName: u.emergency_name, emergencyPhone: u.emergency_phone,
    idStatus: u.id_status, idNote: u.id_note,
    rating: u.rating_count ? Math.round((u.rating_sum / u.rating_count) * 10) / 10 : null, ratingCount: u.rating_count,
  };
  if (u.role === 'driver') {
    const p = db.prepare('SELECT kyc_status, level, online FROM driver_profiles WHERE user_id = ?').get(u.id);
    out.kycStatus = p?.kyc_status; out.level = p?.level; out.online = !!p?.online;
  }
  return out;
}
