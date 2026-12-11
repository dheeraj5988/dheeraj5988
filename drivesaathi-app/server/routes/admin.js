import { Router } from 'express';
import { hmac } from '../config.js';
import { tx } from '../db.js';
import { getPricing, savePricing, DEFAULT_PRICING } from '../lib/pricing.js';
import { purgeFile } from '../lib/files.js';
import { issueThankYouCoupon } from '../lib/coupons.js';
import { bookingView, driverBusy, sweep } from '../lib/bookings.js';
import { KYC_DOCS } from './driver.js';
import { bad, notFound, conflict, str, int, oneOf, bool, normalizePhone, normalizeReg, normalizeAadhaar, istDayStart } from '../lib/validate.js';
import { publicUser } from './auth.js';
import { districtName, DISTRICTS } from '../lib/areas.js';

const avg = (u) => (u.rating_count ? Math.round((u.rating_sum / u.rating_count) * 10) / 10 : null);

export default function adminRoutes({ db, cfg }) {
  const r = Router();
  const audit = (req, action, target, details) =>
    db.prepare('INSERT INTO audit_log (admin_id, action, target, details) VALUES (?,?,?,?)')
      .run(req.user.id, action, String(target ?? ''), details ? JSON.stringify(details) : null);

  // ---------- Dashboard ----------
  r.get('/dashboard', (_req, res) => {
    sweep(db);
    const t = istDayStart().toISOString();
    const one = (sql, ...a) => db.prepare(sql).get(...a);
    res.json({
      bookingsToday: one("SELECT COUNT(*) n FROM bookings WHERE created_at >= datetime(?)", t).n,
      completedToday: one("SELECT COUNT(*) n, COALESCE(SUM(total),0) revenue, COALESCE(SUM(total - driver_earning),0) platform FROM bookings WHERE status = 'completed' AND ended_at >= ?", t),
      activeTrips: one("SELECT COUNT(*) n FROM bookings WHERE status IN ('assigned','arrived','started')").n,
      waiting: one("SELECT COUNT(*) n FROM bookings WHERE status = 'requested'").n,
      onlineDrivers: one("SELECT COUNT(*) n FROM driver_profiles dp JOIN users u ON u.id = dp.user_id WHERE dp.online = 1 AND u.status = 'active'").n,
      approvedDrivers: one("SELECT COUNT(*) n FROM driver_profiles WHERE kyc_status = 'approved'").n,
      pendingKyc: one("SELECT COUNT(*) n FROM driver_profiles WHERE kyc_status = 'under_review'").n,
      pendingCustomerId: one("SELECT COUNT(*) n FROM users WHERE role = 'customer' AND id_status = 'pending'").n,
      customers: one("SELECT COUNT(*) n FROM users WHERE role = 'customer'").n,
      openAlerts: one("SELECT (SELECT COUNT(*) FROM sos_alerts WHERE status = 'open') + (SELECT COUNT(*) FROM reports WHERE status != 'closed') + (SELECT COUNT(*) FROM flags WHERE status = 'open') n").n,
      openSos: one("SELECT COUNT(*) n FROM sos_alerts WHERE status = 'open'").n,
      avgDriverRating: one("SELECT ROUND(SUM(rating)*1.0/COUNT(*),2) a FROM ratings WHERE from_role = 'customer'").a,
      byDistrict: DISTRICTS.map((d) => ({
        key: d.key, name: d.name,
        drivers: one("SELECT COUNT(*) n FROM driver_profiles WHERE kyc_status = 'approved' AND district = ?", d.key).n,
        online: one("SELECT COUNT(*) n FROM driver_profiles WHERE online = 1 AND kyc_status = 'approved' AND district = ?", d.key).n,
        bookings7d: one("SELECT COUNT(*) n FROM bookings WHERE district = ? AND created_at >= datetime('now','-7 days')", d.key).n,
        noDriver7d: one("SELECT COUNT(*) n FROM bookings WHERE district = ? AND status = 'no_driver' AND created_at >= datetime('now','-7 days')", d.key).n,
      })),
      newPlacements: one("SELECT COUNT(*) n FROM placement_requests WHERE status = 'new'").n,
      last7: db.prepare(`SELECT date(ended_at) day, COUNT(*) trips, SUM(total) revenue FROM bookings
        WHERE status = 'completed' AND ended_at >= ? GROUP BY day ORDER BY day`).all(new Date(Date.now() - 7 * 86400000).toISOString()),
    });
  });

  // ---------- Drivers ----------
  r.get('/drivers', (req, res) => {
    const status = req.query.status ? String(req.query.status) : null;
    const district = req.query.district ? String(req.query.district) : null;
    const q = req.query.q ? `%${String(req.query.q).trim()}%` : null;
    const rows = db.prepare(`SELECT u.*, dp.kyc_status, dp.level, dp.online, dp.trips_completed, dp.district, dp.town, dp.gear_skill, dp.experience_years
      FROM users u JOIN driver_profiles dp ON dp.user_id = u.id
      WHERE (? IS NULL OR dp.kyc_status = ?) AND (? IS NULL OR u.name LIKE ? OR u.phone LIKE ?) AND (? IS NULL OR dp.district = ?)
      ORDER BY CASE dp.kyc_status WHEN 'under_review' THEN 0 ELSE 1 END, u.id DESC LIMIT 200`).all(status, status, q, q, q, district, district);
    res.json({ drivers: rows.map((d) => ({ id: d.id, name: d.name, phone: d.phone, gender: d.gender, status: d.status,
      kycStatus: d.kyc_status, level: d.level, online: !!d.online, trips: d.trips_completed, rating: avg(d), ratingCount: d.rating_count,
      district: d.district, town: d.town, gearSkill: d.gear_skill, experienceYears: d.experience_years, createdAt: d.created_at })) });
  });

  r.get('/drivers/:id', (req, res) => {
    const u = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'driver'").get(Number(req.params.id));
    if (!u) throw notFound('ड्राइवर नहीं मिला');
    const p = db.prepare('SELECT * FROM driver_profiles WHERE user_id = ?').get(u.id);
    const docs = db.prepare(`SELECT id, kind, path IS NOT NULL available, created_at FROM files WHERE owner_id = ? AND kind LIKE 'kyc_%' ORDER BY created_at DESC`).all(u.id);
    const latest = {};
    for (const d of docs) if (!latest[d.kind]) latest[d.kind] = { id: d.id, available: !!d.available, uploadedAt: d.created_at };
    res.json({
      user: publicUser(db, u),
      profile: { ...p, aadhaar_hash: undefined },
      docs: latest, requiredDocs: KYC_DOCS,
      devices: db.prepare('SELECT device_id, first_seen FROM user_devices WHERE user_id = ?').all(u.id),
      ratings: db.prepare(`SELECT r.booking_id, r.rating, r.tags, r.comment, r.created_at FROM ratings r WHERE to_user = ? ORDER BY id DESC LIMIT 30`).all(u.id),
      cancellations: db.prepare('SELECT booking_id, reason, created_at FROM driver_cancellations WHERE driver_id = ? ORDER BY id DESC LIMIT 20').all(u.id),
      reports: db.prepare(`SELECT rp.* FROM reports rp JOIN bookings b ON b.id = rp.booking_id WHERE b.driver_id = ? ORDER BY rp.id DESC LIMIT 20`).all(u.id),
    });
  });

  r.post('/drivers/:id/kyc', (req, res) => {
    const id = Number(req.params.id);
    const p = db.prepare('SELECT * FROM driver_profiles WHERE user_id = ?').get(id);
    if (!p) throw notFound('ड्राइवर नहीं मिला');
    const decision = oneOf(req.body.decision, ['approve', 'reject', 'needs_info'], 'फ़ैसला');
    const note = str(req.body.note, { max: 300 });
    if (decision !== 'approve' && !note) throw bad('रिजेक्ट/जानकारी माँगने का कारण लिखें');
    tx(db, () => {
      if (decision === 'approve') {
        db.prepare("UPDATE driver_profiles SET kyc_status = 'approved', kyc_note = ?, kyc_reviewed_at = ? WHERE user_id = ?").run(note, new Date().toISOString(), id);
        // Privacy: once verified, the Aadhaar image is deleted. Only the last 4 digits and a hash remain.
        for (const f of db.prepare("SELECT id FROM files WHERE owner_id = ? AND kind = 'kyc_aadhaar' AND path IS NOT NULL").all(id)) purgeFile(db, cfg, f.id);
      } else if (decision === 'reject') {
        db.prepare("UPDATE driver_profiles SET kyc_status = 'rejected', kyc_note = ?, kyc_reviewed_at = ?, online = 0 WHERE user_id = ?").run(note, new Date().toISOString(), id);
      } else {
        db.prepare("UPDATE driver_profiles SET kyc_status = 'incomplete', kyc_note = ? WHERE user_id = ?").run(note, id);
      }
      audit(req, 'driver_kyc_' + decision, id, { note });
    });
    res.json({ ok: true });
  });

  r.post('/drivers/:id/level', (req, res) => {
    const id = Number(req.params.id);
    const level = oneOf(req.body.level, ['bronze', 'silver', 'gold'], 'लेवल');
    const locked = req.body.locked === undefined ? true : bool(req.body.locked);
    if (!db.prepare('UPDATE driver_profiles SET level = ?, level_locked = ? WHERE user_id = ?').run(level, locked ? 1 : 0, id).changes) throw notFound();
    audit(req, 'driver_level', id, { level, locked });
    res.json({ ok: true });
  });

  // ---------- Users (status / block) ----------
  r.post('/users/:id/status', (req, res) => {
    const id = Number(req.params.id);
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u || u.role === 'admin') throw notFound();
    const status = oneOf(req.body.status, ['active', 'suspended', 'blocked'], 'स्टेटस');
    const reason = str(req.body.reason, { max: 200, required: status !== 'active', field: 'कारण' });
    tx(db, () => {
      db.prepare('UPDATE users SET status = ?, status_reason = ? WHERE id = ?').run(status, reason, id);
      if (status !== 'active') {
        db.prepare('UPDATE driver_profiles SET online = 0 WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      }
      if (status === 'blocked' && bool(req.body.blacklist)) {
        // Block the phone number, every handset the account used and (for drivers) the Aadhaar,
        // so the person cannot simply sign up again.
        const add = db.prepare('INSERT OR IGNORE INTO blacklist (kind, value, reason) VALUES (?,?,?)');
        add.run('phone', u.phone, reason);
        for (const d of db.prepare('SELECT device_id FROM user_devices WHERE user_id = ?').all(id)) add.run('device', d.device_id, reason);
        const p = db.prepare('SELECT aadhaar_hash FROM driver_profiles WHERE user_id = ?').get(id);
        if (p?.aadhaar_hash) add.run('aadhaar', p.aadhaar_hash, reason);
      }
      audit(req, 'user_status', id, { status, reason, blacklist: bool(req.body.blacklist) });
    });
    res.json({ ok: true });
  });

  // ---------- Customers ----------
  r.get('/customers', (req, res) => {
    const q = req.query.q ? `%${String(req.query.q).trim()}%` : null;
    const idStatus = req.query.idStatus ? String(req.query.idStatus) : null;
    const rows = db.prepare(`SELECT u.*, (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = u.id AND b.status = 'completed') trips,
        (SELECT MAX(created_at) FROM bookings b WHERE b.customer_id = u.id) last_booking
      FROM users u WHERE u.role = 'customer' AND (? IS NULL OR u.name LIKE ? OR u.phone LIKE ?) AND (? IS NULL OR u.id_status = ?)
      ORDER BY CASE u.id_status WHEN 'pending' THEN 0 ELSE 1 END, u.id DESC LIMIT 200`).all(q, q, q, idStatus, idStatus);
    res.json({ customers: rows.map((c) => ({ id: c.id, name: c.name, phone: c.phone, status: c.status, idStatus: c.id_status,
      idDocType: c.id_doc_type, score: avg(c), ratingCount: c.rating_count, trips: c.trips, lastBooking: c.last_booking, createdAt: c.created_at })) });
  });

  r.get('/customers/:id', (req, res) => {
    const u = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'customer'").get(Number(req.params.id));
    if (!u) throw notFound();
    const idDoc = db.prepare("SELECT id FROM files WHERE owner_id = ? AND kind = 'customer_id' AND path IS NOT NULL ORDER BY created_at DESC LIMIT 1").get(u.id);
    res.json({
      user: { ...publicUser(db, u), idDocType: u.id_doc_type },
      idDocId: idDoc?.id || null,
      vehicles: db.prepare('SELECT id, reg_number reg, make_model model, gear, category, verified, removed FROM vehicles WHERE customer_id = ?').all(u.id),
      devices: db.prepare('SELECT device_id, first_seen FROM user_devices WHERE user_id = ?').all(u.id),
      ratings: db.prepare(`SELECT booking_id, rating, details, comment, created_at FROM ratings WHERE to_user = ? ORDER BY id DESC LIMIT 30`).all(u.id),
      bookings: db.prepare('SELECT id, status, type, total, start_at FROM bookings WHERE customer_id = ? ORDER BY id DESC LIMIT 30').all(u.id),
    });
  });

  r.post('/customers/:id/id-verification', (req, res) => {
    const id = Number(req.params.id);
    const decision = oneOf(req.body.decision, ['approve', 'reject'], 'फ़ैसला');
    const note = str(req.body.note, { max: 300, required: decision === 'reject', field: 'कारण' });
    if (!db.prepare("UPDATE users SET id_status = ?, id_note = ? WHERE id = ? AND role = 'customer'").run(decision === 'approve' ? 'approved' : 'rejected', note, id).changes) throw notFound();
    audit(req, 'customer_id_' + decision, id, { note });
    res.json({ ok: true });
  });

  r.post('/vehicles/:id/verify', (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('UPDATE vehicles SET verified = ? WHERE id = ?').run(bool(req.body.verified) ? 1 : 0, id).changes) throw notFound();
    audit(req, 'vehicle_verify', id, { verified: bool(req.body.verified) });
    res.json({ ok: true });
  });

  // ---------- Bookings ----------
  r.get('/bookings', (req, res) => {
    sweep(db);
    const status = req.query.status ? String(req.query.status) : null;
    const district = req.query.district ? String(req.query.district) : null;
    const active = req.query.active === '1';
    const rows = db.prepare(`SELECT b.*, c.name cname, c.phone cphone, d.name dname, v.reg_number, v.make_model FROM bookings b
      JOIN users c ON c.id = b.customer_id LEFT JOIN users d ON d.id = b.driver_id JOIN vehicles v ON v.id = b.vehicle_id
      WHERE (? IS NULL OR b.status = ?) AND (? = 0 OR b.status IN ('requested','assigned','arrived','started')) AND (? IS NULL OR b.district = ?)
      ORDER BY b.id DESC LIMIT 200`).all(status, status, active ? 1 : 0, district, district);
    res.json({ bookings: rows.map((b) => ({ id: b.id, status: b.status, type: b.type, hours: b.hours, days: b.days, startAt: b.start_at,
      district: districtName(b.district), town: b.town, customer: b.cname || b.cphone, driver: b.dname, vehicle: `${b.make_model} · ${b.reg_number}`, total: b.total,
      platformShare: b.total - b.driver_earning, pickupAddress: b.pickup_address, isNight: !!b.is_night, paymentMethod: b.payment_method })) });
  });

  r.get('/bookings/:id', (req, res) => {
    const b = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(req.params.id));
    if (!b) throw notFound('बुकिंग नहीं मिली');
    res.json({ booking: bookingView(db, b, 'admin') });
  });

  r.post('/bookings/:id/cancel', (req, res) => {
    const b = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(req.params.id));
    if (!b) throw notFound();
    if (!['requested', 'assigned', 'arrived', 'started'].includes(b.status)) throw conflict('यह बुकिंग पहले ही बंद है');
    const reason = str(req.body.reason, { max: 200, required: true, field: 'कारण' });
    db.prepare("UPDATE bookings SET status = 'cancelled', cancelled_by = 'admin', cancel_reason = ?, ended_at = COALESCE(ended_at, ?) WHERE id = ?")
      .run(reason, new Date().toISOString(), b.id);
    audit(req, 'booking_cancel', b.id, { reason });
    res.json({ ok: true });
  });

  // Manual assignment by the operations team (useful when the auto-matching finds nobody).
  r.post('/bookings/:id/assign', (req, res) => {
    const b = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(req.params.id));
    if (!b) throw notFound();
    if (!['requested', 'no_driver'].includes(b.status)) throw conflict('सिर्फ़ इंतज़ार वाली बुकिंग पर ड्राइवर लगा सकते हैं');
    const driverId = int(req.body.driverId, { min: 1, field: 'ड्राइवर' });
    const p = db.prepare(`SELECT dp.kyc_status, u.status FROM driver_profiles dp JOIN users u ON u.id = dp.user_id WHERE dp.user_id = ?`).get(driverId);
    if (!p || p.kyc_status !== 'approved' || p.status !== 'active') throw bad('यह ड्राइवर अप्रूव्ड/एक्टिव नहीं है');
    if (driverBusy(db, driverId, b)) throw conflict('इस ड्राइवर की इसी समय दूसरी ट्रिप है');
    db.prepare("UPDATE bookings SET driver_id = ?, status = 'assigned', accepted_at = ? WHERE id = ? AND status IN ('requested','no_driver')")
      .run(driverId, new Date().toISOString(), b.id);
    audit(req, 'booking_assign', b.id, { driverId });
    res.json({ ok: true });
  });

  // ---------- Alerts: SOS, reports, automatic flags ----------
  r.get('/alerts', (_req, res) => {
    sweep(db);
    res.json({
      sos: db.prepare(`SELECT s.*, u.name, u.phone, u.emergency_name, u.emergency_phone FROM sos_alerts s JOIN users u ON u.id = s.user_id
        ORDER BY s.status = 'open' DESC, s.id DESC LIMIT 50`).all(),
      reports: db.prepare(`SELECT r.*, u.name reporter_name, u.phone reporter_phone FROM reports r JOIN users u ON u.id = r.reporter_id
        ORDER BY r.status = 'closed', r.severity = 'high' DESC, r.id DESC LIMIT 100`).all(),
      flags: db.prepare(`SELECT f.*, u.name user_name, u.phone user_phone, u.role user_role FROM flags f LEFT JOIN users u ON u.id = f.user_id
        ORDER BY f.status = 'resolved', f.severity = 'high' DESC, f.id DESC LIMIT 100`).all(),
    });
  });

  r.post('/sos/:id/resolve', (req, res) => {
    const note = str(req.body.note, { max: 300, required: true, field: 'नोट' });
    if (!db.prepare("UPDATE sos_alerts SET status = 'resolved', admin_note = ?, resolved_at = ? WHERE id = ?").run(note, new Date().toISOString(), Number(req.params.id)).changes) throw notFound();
    audit(req, 'sos_resolve', req.params.id, { note });
    res.json({ ok: true });
  });

  r.post('/reports/:id/status', (req, res) => {
    const status = oneOf(req.body.status, ['open', 'reviewing', 'closed'], 'स्टेटस');
    const note = str(req.body.note, { max: 500 });
    if (!db.prepare('UPDATE reports SET status = ?, admin_note = COALESCE(?, admin_note) WHERE id = ?').run(status, note, Number(req.params.id)).changes) throw notFound();
    audit(req, 'report_status', req.params.id, { status, note });
    res.json({ ok: true });
  });

  r.post('/flags/:id/resolve', (req, res) => {
    const note = str(req.body.note, { max: 300 });
    if (!db.prepare("UPDATE flags SET status = 'resolved', admin_note = ? WHERE id = ?").run(note, Number(req.params.id)).changes) throw notFound();
    audit(req, 'flag_resolve', req.params.id, { note });
    res.json({ ok: true });
  });

  // ---------- Feedback calls ----------
  r.get('/calls', (_req, res) => {
    const called = "NOT EXISTS (SELECT 1 FROM call_logs cl WHERE cl.booking_id = b.id)";
    res.json({
      lowRated: db.prepare(`SELECT b.id booking_id, r.from_role, r.rating, r.comment, c.name cname, c.phone cphone, d.name dname, d.phone dphone
        FROM ratings r JOIN bookings b ON b.id = r.booking_id JOIN users c ON c.id = b.customer_id JOIN users d ON d.id = b.driver_id
        WHERE r.rating <= 2 AND ${called} ORDER BY b.id DESC LIMIT 50`).all(),
      // Every 10th completed trip of the last 3 days gets a quality call.
      sample: db.prepare(`SELECT b.id booking_id, c.name cname, c.phone cphone, d.name dname, b.ended_at FROM bookings b
        JOIN users c ON c.id = b.customer_id JOIN users d ON d.id = b.driver_id
        WHERE b.status = 'completed' AND b.id % 10 = 0 AND b.ended_at >= ? AND ${called} ORDER BY b.id DESC LIMIT 30`)
        .all(new Date(Date.now() - 3 * 86400000).toISOString()),
      inactive: db.prepare(`SELECT u.id user_id, u.name, u.phone, MAX(b.created_at) last_booking, COUNT(*) trips FROM users u
        JOIN bookings b ON b.customer_id = u.id AND b.status = 'completed'
        WHERE u.role = 'customer' AND u.status = 'active'
          AND NOT EXISTS (SELECT 1 FROM call_logs cl WHERE cl.user_id = u.id AND cl.created_at > datetime('now','-20 days'))
        GROUP BY u.id HAVING MAX(b.created_at) < datetime('now','-20 days') ORDER BY last_booking LIMIT 50`).all(),
      recent: db.prepare(`SELECT cl.*, u.name admin_name FROM call_logs cl JOIN users u ON u.id = cl.admin_id ORDER BY cl.id DESC LIMIT 30`).all(),
    });
  });

  r.post('/calls', (req, res) => {
    const bookingId = req.body.bookingId ? Number(req.body.bookingId) : null;
    let userId = req.body.userId ? Number(req.body.userId) : null;
    if (bookingId) {
      const b = db.prepare('SELECT customer_id FROM bookings WHERE id = ?').get(bookingId);
      if (!b) throw notFound();
      userId = userId || b.customer_id;
    }
    if (!userId) throw bad('ग्राहक या बुकिंग चुनें');
    const outcome = str(req.body.outcome, { max: 500, required: true, field: 'कॉल का नतीजा' });
    const coupon = bool(req.body.sendCoupon) ? issueThankYouCoupon(db, userId) : null;
    db.prepare('INSERT INTO call_logs (booking_id, user_id, admin_id, outcome, coupon_code) VALUES (?,?,?,?,?)').run(bookingId, userId, req.user.id, outcome, coupon);
    res.json({ ok: true, coupon });
  });

  // ---------- Blacklist ----------
  r.get('/blacklist', (_req, res) => {
    res.json({ items: db.prepare('SELECT * FROM blacklist ORDER BY id DESC').all().map((b) => ({ ...b, value: b.kind === 'aadhaar' ? 'आधार (गुप्त)' : b.value })) });
  });

  r.post('/blacklist', (req, res) => {
    const kind = oneOf(req.body.kind, ['phone', 'device', 'aadhaar', 'vehicle'], 'प्रकार');
    let value;
    if (kind === 'phone') value = normalizePhone(req.body.value);
    else if (kind === 'vehicle') value = normalizeReg(req.body.value);
    else if (kind === 'aadhaar') { const a = normalizeAadhaar(req.body.value); value = a && hmac(cfg.secret, 'aadhaar:' + a); }
    else value = str(req.body.value, { max: 64 });
    if (!value) throw bad('वैल्यू सही नहीं है');
    const reason = str(req.body.reason, { max: 200, required: true, field: 'कारण' });
    db.prepare('INSERT OR IGNORE INTO blacklist (kind, value, reason) VALUES (?,?,?)').run(kind, value, reason);
    audit(req, 'blacklist_add', kind, { reason });
    res.json({ ok: true });
  });

  r.delete('/blacklist/:id', (req, res) => {
    if (!db.prepare('DELETE FROM blacklist WHERE id = ?').run(Number(req.params.id)).changes) throw notFound();
    audit(req, 'blacklist_remove', req.params.id);
    res.json({ ok: true });
  });

  // ---------- Coupons ----------
  r.get('/coupons', (_req, res) => {
    res.json({ coupons: db.prepare('SELECT * FROM coupons WHERE user_id IS NULL ORDER BY created_at DESC').all(),
      personalIssued: db.prepare('SELECT COUNT(*) n, SUM(used_count) used FROM coupons WHERE user_id IS NOT NULL').get() });
  });

  r.post('/coupons', (req, res) => {
    const code = String(req.body.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,20}$/.test(code)) throw bad('कूपन कोड 4-20 अक्षर/अंक का हो');
    const percent = int(req.body.percent ?? 0, { min: 0, max: 100, field: 'प्रतिशत' });
    const flat = int(req.body.flat ?? 0, { min: 0, max: 5000, field: 'फ़्लैट छूट' });
    if (!percent && !flat) throw bad('प्रतिशत या फ़्लैट छूट में से एक भरें');
    const maxDiscount = int(req.body.maxDiscount ?? 0, { min: 0, max: 5000, field: 'अधिकतम छूट' });
    const minAmount = int(req.body.minAmount ?? 0, { min: 0, max: 50000, field: 'न्यूनतम रकम' });
    const usageLimit = int(req.body.usageLimit, { min: 1, max: 1000000, field: 'कुल इस्तेमाल', required: false });
    const expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt).toISOString() : null;
    const description = str(req.body.description, { max: 120 });
    if (db.prepare('SELECT 1 FROM coupons WHERE code = ?').get(code)) throw conflict('यह कोड पहले से है');
    db.prepare(`INSERT INTO coupons (code, description, percent, flat, max_discount, min_amount, first_ride_only, usage_limit, expires_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(code, description, percent, flat, maxDiscount, minAmount, bool(req.body.firstRideOnly) ? 1 : 0, usageLimit, expiresAt);
    audit(req, 'coupon_create', code);
    res.json({ ok: true });
  });

  r.post('/coupons/:code/toggle', (req, res) => {
    if (!db.prepare('UPDATE coupons SET active = 1 - active WHERE code = ?').run(String(req.params.code)).changes) throw notFound();
    audit(req, 'coupon_toggle', req.params.code);
    res.json({ ok: true });
  });

  // ---------- Monthly placements ----------
  r.get('/placements', (_req, res) => {
    res.json({ placements: db.prepare(`SELECT p.*, u.name, u.phone FROM placement_requests p JOIN users u ON u.id = p.customer_id
      ORDER BY p.status = 'new' DESC, p.id DESC LIMIT 100`).all() });
  });

  r.post('/placements/:id/status', (req, res) => {
    const status = oneOf(req.body.status, ['new', 'contacted', 'placed', 'closed'], 'स्टेटस');
    const note = str(req.body.note, { max: 300 });
    if (!db.prepare('UPDATE placement_requests SET status = ?, admin_note = COALESCE(?, admin_note) WHERE id = ?').run(status, note, Number(req.params.id)).changes) throw notFound();
    audit(req, 'placement_status', req.params.id, { status });
    res.json({ ok: true });
  });

  // ---------- Driver settlements (weekly platform share for cash/UPI trips) ----------
  r.get('/settlements', (_req, res) => {
    const rows = db.prepare(`SELECT u.id, u.name, u.phone, dp.upi_id,
        COALESCE((SELECT SUM(total - driver_earning) FROM bookings b WHERE b.driver_id = u.id AND b.status = 'completed'),0) owed,
        COALESCE((SELECT SUM(CASE WHEN direction = 'driver_to_platform' THEN amount ELSE -amount END) FROM settlements s WHERE s.driver_id = u.id),0) settled,
        (SELECT COUNT(*) FROM bookings b WHERE b.driver_id = u.id AND b.status = 'completed') trips
      FROM users u JOIN driver_profiles dp ON dp.user_id = u.id WHERE dp.kyc_status = 'approved' ORDER BY owed - settled DESC`).all();
    res.json({ drivers: rows.map((r) => ({ ...r, due: r.owed - r.settled })),
      recent: db.prepare('SELECT s.*, u.name FROM settlements s JOIN users u ON u.id = s.driver_id ORDER BY s.id DESC LIMIT 30').all() });
  });

  r.post('/settlements', (req, res) => {
    const driverId = int(req.body.driverId, { min: 1, field: 'ड्राइवर' });
    const amount = int(req.body.amount, { min: 1, max: 1000000, field: 'रकम' });
    const direction = oneOf(req.body.direction || 'driver_to_platform', ['driver_to_platform', 'platform_to_driver'], 'दिशा');
    if (!db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'driver'").get(driverId)) throw notFound();
    db.prepare('INSERT INTO settlements (driver_id, amount, direction, note, admin_id) VALUES (?,?,?,?,?)')
      .run(driverId, amount, direction, str(req.body.note, { max: 200 }), req.user.id);
    audit(req, 'settlement', driverId, { amount, direction });
    res.json({ ok: true });
  });

  // ---------- Settings ----------
  r.get('/settings', (_req, res) => res.json({ pricing: getPricing(db), defaults: DEFAULT_PRICING }));

  r.put('/settings', (req, res) => {
    const p = req.body.pricing || {};
    const n = (v, min, max, field) => {
      const x = Number(v);
      if (!Number.isFinite(x) || x < min || x > max) throw bad(`${field} ${min}–${max} के बीच होना चाहिए`);
      return x;
    };
    const cur = getPricing(db);
    const next = {
      ...cur,
      commissionPct: n(p.commissionPct ?? cur.commissionPct, 0, 50, 'कमीशन %'),
      bookingFee: n(p.bookingFee ?? cur.bookingFee, 0, 500, 'बुकिंग फ़ीस'),
      protectionFee: n(p.protectionFee ?? cur.protectionFee, 0, 500, 'प्रोटेक्शन फ़ीस'),
      nightCharge: n(p.nightCharge ?? cur.nightCharge, 0, 1000, 'नाइट चार्ज'),
      luxuryMultiplier: n(p.luxuryMultiplier ?? cur.luxuryMultiplier, 1, 3, 'लग्ज़री गुणक'),
      extraHourRate: n(p.extraHourRate ?? cur.extraHourRate, 0, 1000, 'एक्स्ट्रा घंटा रेट'),
      placementFee: n(p.placementFee ?? cur.placementFee, 0, 50000, 'प्लेसमेंट फ़ीस'),
      requestTimeoutMinutes: n(p.requestTimeoutMinutes ?? cur.requestTimeoutMinutes, 2, 120, 'रिक्वेस्ट टाइमआउट'),
      hourly: {
        ...cur.hourly,
        base2h: n(p.hourly?.base2h ?? cur.hourly.base2h, 50, 5000, '2 घंटे की कीमत'),
        rate2to4: n(p.hourly?.rate2to4 ?? cur.hourly.rate2to4, 0, 2000, '2-4 घंटे रेट'),
        rate4to8: n(p.hourly?.rate4to8 ?? cur.hourly.rate4to8, 0, 2000, '4-8 घंटे रेट'),
        rate8plus: n(p.hourly?.rate8plus ?? cur.hourly.rate8plus, 0, 2000, '8+ घंटे रेट'),
      },
      outstation: {
        ...cur.outstation,
        perDay: n(p.outstation?.perDay ?? cur.outstation.perDay, 100, 20000, 'आउटस्टेशन प्रति दिन'),
        foodPerDay: n(p.outstation?.foodPerDay ?? cur.outstation.foodPerDay, 0, 5000, 'खाना प्रति दिन'),
      },
    };
    savePricing(db, next);
    audit(req, 'settings_update', 'pricing', next);
    res.json({ pricing: next });
  });

  r.get('/audit', (_req, res) => {
    res.json({ items: db.prepare('SELECT a.*, u.name admin_name FROM audit_log a JOIN users u ON u.id = a.admin_id ORDER BY a.id DESC LIMIT 100').all() });
  });

  // Approved drivers for manual assignment, with their current state.
  r.get('/available-drivers', (_req, res) => {
    const rows = db.prepare(`SELECT u.id, u.name, u.phone, u.gender, dp.level, dp.gear_skill, dp.online, dp.district, dp.town,
      (SELECT COUNT(*) FROM bookings b WHERE b.driver_id = u.id AND b.status IN ('assigned','arrived','started')) active
      FROM users u JOIN driver_profiles dp ON dp.user_id = u.id WHERE dp.kyc_status = 'approved' AND u.status = 'active'
      ORDER BY dp.online DESC, active, u.name`).all();
    res.json({ drivers: rows });
  });

  return r;
}
