import { Router } from 'express';
import { hmac } from '../config.js';
import { tx } from '../db.js';
import { getPricing, overtime } from '../lib/pricing.js';
import { saveImage } from '../lib/files.js';
import { isBlacklisted, raiseFlag, recomputeDriverLevel } from '../lib/flags.js';
import { issueThankYouCoupon } from '../lib/coupons.js';
import { ACTIVE, REQUIRED_PHOTOS, PHOTO_KINDS, bookingView, openRequestsFor, ineligibleReason, driverBusy, sweep } from '../lib/bookings.js';
import { bad, forbidden, notFound, conflict, str, int, oneOf, bool, coord, normalizeAadhaar, normalizeDl, normalizePhone, istDayStart, istWeekStart } from '../lib/validate.js';
import { publicUser } from './auth.js';
import { districtByKey, DISTRICT_KEYS } from '../lib/areas.js';

export const KYC_DOCS = ['kyc_dl_front', 'kyc_dl_back', 'kyc_aadhaar', 'kyc_selfie', 'kyc_pcc'];

export default function driverRoutes({ db, cfg }) {
  const r = Router();
  const profileOf = (id) => db.prepare('SELECT * FROM driver_profiles WHERE user_id = ?').get(id);
  const freshUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

  function requireApproved(req) {
    const p = profileOf(req.user.id);
    if (p.kyc_status !== 'approved') throw forbidden('पहले आपका KYC अप्रूव होना ज़रूरी है', 'kyc_pending');
    if (req.user.status !== 'active') throw forbidden(`आपका अकाउंट अभी रोका गया है: ${req.user.status_reason || 'सपोर्ट से संपर्क करें'}`, 'suspended');
    return p;
  }

  const myTrip = (req) => {
    const b = db.prepare('SELECT * FROM bookings WHERE id = ? AND driver_id = ?').get(Number(req.params.id), req.user.id);
    if (!b) throw notFound('ट्रिप नहीं मिली');
    return b;
  };
  const tripView = (id) => bookingView(db, db.prepare('SELECT * FROM bookings WHERE id = ?').get(id), 'driver');

  // ---------- Profile & KYC ----------
  r.get('/me', (req, res) => {
    const p = profileOf(req.user.id);
    const docs = db.prepare(`SELECT kind, MAX(created_at) at, MAX(CASE WHEN path IS NULL THEN 1 ELSE 0 END) purged FROM files
      WHERE owner_id = ? AND kind LIKE 'kyc_%' GROUP BY kind`).all(req.user.id);
    res.json({
      user: publicUser(db, req.user),
      profile: {
        dlNumber: p.dl_number, dlExpiry: p.dl_expiry, aadhaarLast4: p.aadhaar_last4, experienceYears: p.experience_years,
        gearSkill: p.gear_skill, languages: p.languages, outstationOk: !!p.outstation_ok, district: p.district, town: p.town,
        extraDistricts: JSON.parse(p.extra_districts || '[]'), upiId: p.upi_id,
        kycStatus: p.kyc_status, kycNote: p.kyc_note, level: p.level, online: !!p.online, tripsCompleted: p.trips_completed,
      },
      docs: Object.fromEntries(docs.map((d) => [d.kind, { uploadedAt: d.at }])),
      requiredDocs: KYC_DOCS,
    });
  });

  r.put('/profile', (req, res) => {
    const p = profileOf(req.user.id);
    const locked = p.kyc_status === 'under_review' || p.kyc_status === 'approved';
    const b = req.body;
    const name = str(b.name, { max: 60, required: true, field: 'नाम' });
    const gender = oneOf(b.gender, ['male', 'female', 'other'], 'जेंडर');
    const experienceYears = int(b.experienceYears, { min: 0, max: 50, field: 'अनुभव (साल)' });
    const gearSkill = oneOf(b.gearSkill, ['manual', 'automatic', 'both'], 'गियर स्किल');
    const languages = str(b.languages, { max: 100 });
    const district = districtByKey(b.district);
    if (!district) throw bad('अपना ज़िला चुनें');
    const town = oneOf(b.town, district.towns, 'शहर/क़स्बा');
    const extra = (Array.isArray(b.extraDistricts) ? b.extraDistricts : []).filter((k) => DISTRICT_KEYS.includes(k) && k !== district.key);
    const upiId = str(b.upiId, { max: 60 });
    if (upiId && !/^[\w.-]{2,}@[A-Za-z]{2,}$/.test(upiId)) throw bad('UPI ID सही नहीं है (जैसे name@okbank)');
    const emergencyName = str(b.emergencyName, { max: 60 });
    const emergencyPhone = b.emergencyPhone ? normalizePhone(b.emergencyPhone) : null;
    if (b.emergencyPhone && !emergencyPhone) throw bad('इमरजेंसी नंबर सही नहीं है');

    tx(db, () => {
      db.prepare('UPDATE users SET name = ?, gender = ?, emergency_name = ?, emergency_phone = ? WHERE id = ?')
        .run(name, gender, emergencyName, emergencyPhone, req.user.id);
      db.prepare('UPDATE driver_profiles SET experience_years = ?, gear_skill = ?, languages = ?, outstation_ok = ?, district = ?, town = ?, extra_districts = ?, upi_id = ? WHERE user_id = ?')
        .run(experienceYears, gearSkill, languages, bool(b.outstationOk) ? 1 : 0, district.key, town, JSON.stringify(extra), upiId, req.user.id);
      if (!locked) {
        // Identity fields can only change before KYC is submitted.
        const dl = normalizeDl(b.dlNumber);
        if (!dl) throw bad('ड्राइविंग लाइसेंस नंबर सही नहीं है (जैसे RJ1420110012345)');
        const expiry = new Date(b.dlExpiry);
        if (!b.dlExpiry || !Number.isFinite(expiry.getTime())) throw bad('लाइसेंस की वैलिडिटी की तारीख़ डालें');
        if (expiry.getTime() < Date.now() + 30 * 86400000) throw bad('लाइसेंस एक्सपायर है या 30 दिन में एक्सपायर हो रहा है — पहले रिन्यू कराएँ');
        const dupDl = db.prepare('SELECT user_id FROM driver_profiles WHERE dl_number = ? AND user_id != ?').get(dl, req.user.id);
        if (dupDl) throw conflict('यह लाइसेंस नंबर पहले से किसी दूसरे ड्राइवर अकाउंट में रजिस्टर है');
        db.prepare('UPDATE driver_profiles SET dl_number = ?, dl_expiry = ? WHERE user_id = ?').run(dl, expiry.toISOString().slice(0, 10), req.user.id);
        // Aadhaar may be left empty on later saves if it was already given.
        if (b.aadhaarNumber || !p.aadhaar_hash) {
          const aadhaar = normalizeAadhaar(b.aadhaarNumber);
          if (!aadhaar) throw bad('आधार नंबर सही नहीं है — 12 अंक दोबारा जाँचें');
          const aHash = hmac(cfg.secret, 'aadhaar:' + aadhaar);
          if (isBlacklisted(db, 'aadhaar', aHash)) throw forbidden('इस आधार से रजिस्ट्रेशन की अनुमति नहीं है', 'blacklisted');
          const dup = db.prepare('SELECT user_id FROM driver_profiles WHERE aadhaar_hash = ? AND user_id != ?').get(aHash, req.user.id);
          if (dup) throw conflict('यह आधार नंबर पहले से किसी दूसरे ड्राइवर अकाउंट में रजिस्टर है');
          // Only the last 4 digits and a keyed hash of Aadhaar are stored (privacy / DPDP).
          db.prepare('UPDATE driver_profiles SET aadhaar_last4 = ?, aadhaar_hash = ? WHERE user_id = ?').run(aadhaar.slice(-4), aHash, req.user.id);
        }
      }
    });
    res.json({ ok: true });
  });

  r.post('/documents', (req, res) => {
    const kind = oneOf(req.body.kind, KYC_DOCS, 'डॉक्यूमेंट');
    const p = profileOf(req.user.id);
    if (p.kyc_status === 'under_review' || p.kyc_status === 'approved') throw conflict('KYC जमा हो चुका है, अब डॉक्यूमेंट नहीं बदल सकते');
    const id = saveImage(db, cfg, { ownerId: req.user.id, kind, data: req.body.image });
    res.json({ id });
  });

  r.post('/kyc/submit', (req, res) => {
    const p = profileOf(req.user.id);
    const u = freshUser(req.user.id);
    if (p.kyc_status === 'under_review' || p.kyc_status === 'approved') throw conflict('KYC पहले से जमा है');
    if (!u.name || !u.gender || !p.dl_number || !p.aadhaar_hash || !p.gear_skill || !p.district) throw bad('पहले प्रोफ़ाइल पूरी भरें');
    for (const k of KYC_DOCS) {
      if (!db.prepare('SELECT 1 FROM files WHERE owner_id = ? AND kind = ? AND path IS NOT NULL').get(req.user.id, k)) {
        throw bad('सभी डॉक्यूमेंट की फ़ोटो अपलोड करें');
      }
    }
    db.prepare("UPDATE driver_profiles SET kyc_status = 'under_review', kyc_note = NULL WHERE user_id = ?").run(req.user.id);
    res.json({ ok: true });
  });

  // ---------- Availability ----------
  r.post('/online', (req, res) => {
    const online = bool(req.body.online);
    if (online) requireApproved(req);
    const [lat, lng] = coord(req.body.lat, req.body.lng);
    db.prepare(`UPDATE driver_profiles SET online = ?, last_lat = COALESCE(?, last_lat), last_lng = COALESCE(?, last_lng),
      last_loc_at = CASE WHEN ? IS NULL THEN last_loc_at ELSE ? END WHERE user_id = ?`)
      .run(online ? 1 : 0, lat, lng, lat, new Date().toISOString(), req.user.id);
    res.json({ online });
  });

  r.post('/location', (req, res) => {
    const [lat, lng] = coord(req.body.lat, req.body.lng);
    if (lat == null) throw bad('लोकेशन सही नहीं है');
    db.prepare('UPDATE driver_profiles SET last_lat = ?, last_lng = ?, last_loc_at = ? WHERE user_id = ?')
      .run(lat, lng, new Date().toISOString(), req.user.id);
    const active = db.prepare("SELECT id FROM bookings WHERE driver_id = ? AND status IN ('assigned','arrived','started')").all(req.user.id);
    for (const b of active) db.prepare('INSERT INTO trip_locations (booking_id, lat, lng) VALUES (?,?,?)').run(b.id, lat, lng);
    res.json({ ok: true });
  });

  // ---------- Requests ----------
  r.get('/requests', (req, res) => {
    const p = profileOf(req.user.id);
    if (p.kyc_status !== 'approved' || !p.online || req.user.status !== 'active') return res.json({ requests: [] });
    const list = openRequestsFor(db, req.user).map((b) => ({
      id: b.id, type: b.type, hours: b.hours, days: b.days, startAt: b.start_at, isNow: !!b.is_now,
      district: b.district, town: b.town, pickupAddress: b.pickup_address, destination: b.destination, distanceKm: b.distanceKm == null ? null : Math.round(b.distanceKm * 10) / 10,
      vehicle: { model: b.make_model, gear: b.gear, category: b.category }, isNight: !!b.is_night,
      earning: b.driver_earning, paymentMethod: b.payment_method, preferred: b.preferred_driver_id === req.user.id,
    }));
    res.json({ requests: list });
  });

  r.post('/requests/:id/accept', (req, res) => {
    const p = requireApproved(req);
    const id = Number(req.params.id);
    tx(db, () => {
      sweep(db);
      const b = db.prepare('SELECT b.*, v.gear, v.category FROM bookings b JOIN vehicles v ON v.id = b.vehicle_id WHERE b.id = ?').get(id);
      if (!b || b.status !== 'requested' || b.driver_id) throw conflict('यह बुकिंग अब उपलब्ध नहीं है (किसी और ड्राइवर ने ले ली या कैंसल हो गई)', 'taken');
      const why = ineligibleReason(db, req.user, p, b, b, getPricing(db));
      if (why) throw forbidden('आप यह बुकिंग नहीं ले सकते', 'ineligible_' + why);
      if (db.prepare('SELECT 1 FROM booking_declines WHERE booking_id = ? AND driver_id = ?').get(id, req.user.id)) throw conflict('आपने यह बुकिंग पहले मना/कैंसल की थी');
      if (driverBusy(db, req.user.id, b)) throw conflict('इसी समय आपकी दूसरी ट्रिप पहले से है');
      const changed = db.prepare("UPDATE bookings SET driver_id = ?, status = 'assigned', accepted_at = ? WHERE id = ? AND status = 'requested' AND driver_id IS NULL")
        .run(req.user.id, new Date().toISOString(), id).changes;
      if (!changed) throw conflict('यह बुकिंग अब उपलब्ध नहीं है', 'taken');
    });
    res.json({ booking: tripView(id) });
  });

  r.post('/requests/:id/decline', (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM bookings WHERE id = ?').get(id)) throw notFound();
    db.prepare('INSERT OR IGNORE INTO booking_declines (booking_id, driver_id, reason) VALUES (?,?,?)').run(id, req.user.id, str(req.body.reason, { max: 100 }));
    res.json({ ok: true });
  });

  // ---------- Trips ----------
  r.get('/trips', (req, res) => {
    sweep(db);
    const rows = db.prepare('SELECT * FROM bookings WHERE driver_id = ? ORDER BY id DESC LIMIT 50').all(req.user.id);
    res.json({ trips: rows.map((b) => bookingView(db, b, 'driver')) });
  });

  r.get('/trips/:id', (req, res) => res.json({ booking: bookingView(db, myTrip(req), 'driver') }));

  r.post('/trips/:id/arrived', (req, res) => {
    const b = myTrip(req);
    if (b.status !== 'assigned') throw conflict('ट्रिप इस स्टेप पर नहीं है');
    db.prepare("UPDATE bookings SET status = 'arrived', arrived_at = ? WHERE id = ?").run(new Date().toISOString(), b.id);
    res.json({ booking: tripView(b.id) });
  });

  r.post('/trips/:id/photos', (req, res) => {
    const b = myTrip(req);
    const phase = oneOf(req.body.phase, ['start', 'end'], 'फ़ेज़');
    const kind = oneOf(req.body.kind, PHOTO_KINDS, 'फ़ोटो का प्रकार');
    if (phase === 'start' && b.status !== 'arrived') throw conflict('गाड़ी के पास पहुँचने के बाद ही शुरुआत की फ़ोटो लें');
    if (phase === 'end' && b.status !== 'started') throw conflict('ट्रिप चलने के दौरान ही आख़िरी फ़ोटो लें');
    const id = saveImage(db, cfg, { ownerId: req.user.id, kind: `trip_${phase}_${kind}`, bookingId: b.id, data: req.body.image });
    res.json({ id, booking: tripView(b.id) });
  });

  const missingPhotos = (b, phase) => REQUIRED_PHOTOS.filter((k) =>
    !db.prepare('SELECT 1 FROM files WHERE booking_id = ? AND kind = ? AND path IS NOT NULL').get(b.id, `trip_${phase}_${k}`));

  r.post('/trips/:id/start', (req, res) => {
    const b = myTrip(req);
    if (b.status !== 'arrived') throw conflict('पहले “पहुँच गया” दबाएँ');
    const missing = missingPhotos(b, 'start');
    if (missing.length) throw bad('गाड़ी की सभी फ़ोटो लें (आगे, पीछे, दोनों साइड, ओडोमीटर)', 'photos_missing');
    if (b.otp_attempts >= 5) throw forbidden('बहुत बार गलत OTP — सपोर्ट से संपर्क करें', 'otp_locked');
    if (!req.body.selfie) throw bad('ट्रिप शुरू करने से पहले अपनी लाइव सेल्फ़ी लें', 'selfie_missing');
    if (String(req.body.otp || '').trim() !== b.start_otp) {
      db.prepare('UPDATE bookings SET otp_attempts = otp_attempts + 1 WHERE id = ?').run(b.id);
      if (b.otp_attempts + 1 >= 5) {
        raiseFlag(db, { kind: 'otp_failures', severity: 'high', userId: req.user.id, bookingId: b.id,
          message: `ट्रिप #${b.id}: ड्राइवर ने 5 बार गलत OTP डाला — ग्राहक को तुरंत कॉल करें।`, dedupeKey: `otpfail:${b.id}` });
      }
      throw bad('OTP गलत है — ग्राहक से दोबारा पूछें', 'otp_wrong');
    }
    saveImage(db, cfg, { ownerId: req.user.id, kind: 'trip_selfie', bookingId: b.id, data: req.body.selfie });
    db.prepare("UPDATE bookings SET status = 'started', started_at = ? WHERE id = ? AND status = 'arrived'").run(new Date().toISOString(), b.id);
    res.json({ booking: tripView(b.id) });
  });

  r.post('/trips/:id/end', (req, res) => {
    const b = myTrip(req);
    if (b.status !== 'started') throw conflict('ट्रिप अभी चल नहीं रही');
    if (missingPhotos(b, 'end').length) throw bad('ट्रिप ख़त्म करने से पहले गाड़ी की सभी फ़ोटो लें', 'photos_missing');
    const p = getPricing(db);
    const v = db.prepare('SELECT category FROM vehicles WHERE id = ?').get(b.vehicle_id);
    const now = Date.now();
    const ot = overtime(p, { ...b, category: v.category }, now);
    tx(db, () => {
      db.prepare(`UPDATE bookings SET status = 'completed', ended_at = ?, extra_charge = ?, total = total + ?, driver_earning = driver_earning + ?,
        payment_received = ? WHERE id = ?`).run(new Date(now).toISOString(), ot.extraCharge, ot.extraCharge, ot.extraDriver, bool(req.body.paymentReceived) ? 1 : 0, b.id);
      db.prepare('UPDATE driver_profiles SET trips_completed = trips_completed + 1 WHERE user_id = ?').run(req.user.id);
    });
    recomputeDriverLevel(db, req.user.id);
    res.json({ booking: tripView(b.id), extraHours: ot.extraHours });
  });

  r.post('/trips/:id/cancel', (req, res) => {
    const b = myTrip(req);
    if (!['assigned', 'arrived'].includes(b.status)) throw conflict('ट्रिप शुरू होने के बाद कैंसल नहीं कर सकते। सुरक्षा कारण हो तो “ट्रिप छोड़ें (सुरक्षा)” दबाएँ।');
    const reason = str(req.body.reason, { max: 200, required: true, field: 'कारण' });
    tx(db, () => {
      // The booking goes back to other drivers so the customer is not left stranded.
      db.prepare("UPDATE bookings SET status = 'requested', driver_id = NULL, accepted_at = NULL, arrived_at = NULL, created_at = datetime('now'), is_now = 1, start_at = CASE WHEN start_at < ? THEN ? ELSE start_at END WHERE id = ?")
        .run(new Date().toISOString(), new Date().toISOString(), b.id);
      db.prepare('INSERT OR IGNORE INTO booking_declines (booking_id, driver_id, reason) VALUES (?,?,?)').run(b.id, req.user.id, 'cancelled: ' + reason);
      db.prepare('INSERT INTO driver_cancellations (driver_id, booking_id, reason) VALUES (?,?,?)').run(req.user.id, b.id, reason);
      const n = db.prepare("SELECT COUNT(*) n FROM driver_cancellations WHERE driver_id = ? AND created_at > datetime('now','-7 days')").get(req.user.id).n;
      if (n >= 3) {
        raiseFlag(db, { kind: 'driver_cancellations', userId: req.user.id,
          message: `ड्राइवर ${req.user.name || req.user.id} ने 7 दिन में ${n} ट्रिप Accept करके कैंसल कीं — चेतावनी/पेनल्टी पर विचार करें।`,
          dedupeKey: `drvcancel:${req.user.id}:${n}` });
      }
    });
    res.json({ ok: true });
  });

  // Driver may refuse/leave a trip for safety reasons (suspicious goods etc.) without any penalty.
  r.post('/trips/:id/abort-safety', (req, res) => {
    const b = myTrip(req);
    if (!ACTIVE.includes(b.status)) throw conflict('यह ट्रिप चालू नहीं है');
    const category = oneOf(req.body.category, ['suspicious_goods', 'customer_behaviour', 'forced_route', 'vehicle_papers', 'other'], 'कारण');
    const description = str(req.body.description, { max: 1000 });
    const [lat, lng] = coord(req.body.lat, req.body.lng);
    tx(db, () => {
      const photoId = req.body.photo ? saveImage(db, cfg, { ownerId: req.user.id, kind: 'report_photo', bookingId: b.id, data: req.body.photo }) : null;
      db.prepare(`INSERT INTO reports (booking_id, reporter_id, reporter_role, category, description, photo_id, lat, lng, severity)
                  VALUES (?,?,?,?,?,?,?,?, 'high')`).run(b.id, req.user.id, 'driver', category, description, photoId, lat, lng);
      db.prepare("UPDATE bookings SET status = 'aborted_safety', ended_at = ?, cancelled_by = 'driver_safety', cancel_reason = ? WHERE id = ?")
        .run(new Date().toISOString(), category, b.id);
    });
    res.json({ ok: true });
  });

  r.post('/trips/:id/rate', (req, res) => {
    const b = myTrip(req);
    if (b.status !== 'completed') throw conflict('ट्रिप पूरी होने के बाद ही फ़ीडबैक दे सकते हैं');
    const rating = int(req.body.rating, { min: 1, max: 5, field: 'रेटिंग' });
    const details = {
      behaviour: oneOf(req.body.behaviour || 'good', ['good', 'ok', 'bad'], 'बर्ताव'),
      paymentOnTime: bool(req.body.paymentOnTime),
      carCondition: oneOf(req.body.carCondition || 'ok', ['ok', 'issue'], 'गाड़ी की हालत'),
      breakGiven: bool(req.body.breakGiven),
      suspicious: bool(req.body.suspicious),
    };
    const comment = str(req.body.comment, { max: 500 });
    let coupon = null;
    tx(db, () => {
      if (db.prepare("SELECT 1 FROM ratings WHERE booking_id = ? AND from_role = 'driver'").get(b.id)) throw conflict('आप पहले ही फ़ीडबैक दे चुके हैं');
      db.prepare('INSERT INTO ratings (booking_id, from_role, from_user, to_user, rating, details, comment) VALUES (?,?,?,?,?,?,?)')
        .run(b.id, 'driver', req.user.id, b.customer_id, rating, JSON.stringify(details), comment);
      db.prepare('UPDATE users SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE id = ?').run(rating, b.customer_id);
      if (details.suspicious) {
        db.prepare(`INSERT INTO reports (booking_id, reporter_id, reporter_role, category, description, severity)
                    VALUES (?,?, 'driver', 'suspicious_after_trip', ?, 'high')`).run(b.id, req.user.id, comment || 'ड्राइवर ने ट्रिप के बाद संदिग्ध गतिविधि बताई');
      }
      if (rating <= 2 || details.behaviour === 'bad') {
        raiseFlag(db, { kind: 'bad_customer', userId: b.customer_id, bookingId: b.id,
          message: `ट्रिप #${b.id}: ड्राइवर ने ग्राहक को ${rating}⭐ दिए${comment ? `: "${comment.slice(0, 80)}"` : ''} — ग्राहक से बात करें।`, dedupeKey: `lowtrip:d:${b.id}` });
      }
      // Good customers get a personal discount to come back (from the plan's feedback loop).
      const c = db.prepare('SELECT rating_sum, rating_count FROM users WHERE id = ?').get(b.customer_id);
      if (rating >= 4 && c.rating_sum / c.rating_count >= 4.5) coupon = issueThankYouCoupon(db, b.customer_id);
    });
    res.json({ ok: true, customerRewarded: !!coupon });
  });

  // ---------- Earnings ----------
  r.get('/earnings', (req, res) => {
    const q = (where, ...args) => db.prepare(`SELECT COUNT(*) trips, COALESCE(SUM(driver_earning),0) earning, COALESCE(SUM(total),0) total,
      COALESCE(SUM(CASE WHEN payment_method IN ('cash','upi') THEN total - driver_earning ELSE 0 END),0) platformDue
      FROM bookings WHERE driver_id = ? AND status = 'completed' ${where}`).get(req.user.id, ...args);
    const startOfDay = istDayStart();
    const startOfWeek = istWeekStart();
    const all = q('');
    const settled = db.prepare(`SELECT COALESCE(SUM(CASE WHEN direction = 'driver_to_platform' THEN amount ELSE -amount END),0) s
      FROM settlements WHERE driver_id = ?`).get(req.user.id).s;
    res.json({
      today: q('AND ended_at >= ?', startOfDay.toISOString()),
      week: q('AND ended_at >= ?', startOfWeek.toISOString()),
      all,
      // In the MVP customers pay the driver directly (cash/UPI); the driver settles the platform share weekly.
      duesToPlatform: all.platformDue - settled,
      settlements: db.prepare('SELECT amount, direction, note, created_at FROM settlements WHERE driver_id = ? ORDER BY id DESC LIMIT 20').all(req.user.id),
    });
  });

  return r;
}
