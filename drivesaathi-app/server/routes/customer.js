import crypto from 'node:crypto';
import { Router } from 'express';
import { tx } from '../db.js';
import { deviceIdOf } from '../lib/auth.js';
import { getPricing, quote, isNightTrip } from '../lib/pricing.js';
import { evaluateCoupon } from '../lib/coupons.js';
import { saveImage } from '../lib/files.js';
import { isBlacklisted, raiseFlag, checkDriverRating, recomputeDriverLevel } from '../lib/flags.js';
import { bookingView, sweep } from '../lib/bookings.js';
import { districtByKey } from '../lib/areas.js';
import { bad, forbidden, notFound, conflict, str, int, oneOf, bool, coord, normalizePhone, normalizeReg } from '../lib/validate.js';
import { publicUser } from './auth.js';

export default function customerRoutes({ db, cfg }) {
  const r = Router();

  const ownBooking = (req) => {
    const b = db.prepare('SELECT * FROM bookings WHERE id = ? AND customer_id = ?').get(Number(req.params.id), req.user.id);
    if (!b) throw notFound('बुकिंग नहीं मिली');
    return b;
  };

  // ---------- Profile ----------
  r.put('/profile', (req, res) => {
    const name = str(req.body.name, { max: 60, required: true, field: 'नाम' });
    const gender = req.body.gender ? oneOf(req.body.gender, ['male', 'female', 'other'], 'जेंडर') : null;
    const emergencyName = str(req.body.emergencyName, { max: 60 });
    let emergencyPhone = null;
    if (req.body.emergencyPhone) {
      emergencyPhone = normalizePhone(req.body.emergencyPhone);
      if (!emergencyPhone) throw bad('इमरजेंसी नंबर सही नहीं है');
      if (emergencyPhone === req.user.phone) throw bad('इमरजेंसी नंबर आपके अपने नंबर से अलग होना चाहिए');
    }
    db.prepare('UPDATE users SET name = ?, gender = ?, emergency_name = ?, emergency_phone = ? WHERE id = ?')
      .run(name, gender, emergencyName, emergencyPhone, req.user.id);
    res.json({ user: publicUser(db, db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  });

  // ID verification (needed for night and outstation trips)
  r.post('/id-verification', (req, res) => {
    const docType = oneOf(req.body.docType, ['aadhaar', 'dl', 'voter', 'pan', 'passport'], 'ID का प्रकार');
    if (req.user.id_status === 'approved') throw conflict('आपका ID पहले से वेरिफ़ाइड है');
    saveImage(db, cfg, { ownerId: req.user.id, kind: 'customer_id', data: req.body.image });
    db.prepare("UPDATE users SET id_status = 'pending', id_doc_type = ?, id_note = NULL WHERE id = ?").run(docType, req.user.id);
    res.json({ user: publicUser(db, db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  });

  // ---------- Vehicles ----------
  r.get('/vehicles', (req, res) => {
    res.json({ vehicles: db.prepare('SELECT id, reg_number reg, make_model model, gear, category, verified FROM vehicles WHERE customer_id = ? AND removed = 0 ORDER BY id').all(req.user.id) });
  });

  r.post('/vehicles', (req, res) => {
    const reg = normalizeReg(req.body.reg);
    if (!reg) throw bad('गाड़ी का नंबर सही नहीं है (जैसे RJ14CA1234)');
    if (isBlacklisted(db, 'vehicle', reg)) throw forbidden('यह गाड़ी हमारे प्लेटफ़ॉर्म पर रजिस्टर नहीं हो सकती। सपोर्ट से संपर्क करें।');
    const model = str(req.body.model, { max: 60, required: true, field: 'गाड़ी का मॉडल' });
    const gear = oneOf(req.body.gear, ['manual', 'automatic'], 'गियर');
    const category = oneOf(req.body.category, ['hatchback', 'sedan', 'suv', 'luxury'], 'कैटेगरी');
    if (db.prepare('SELECT 1 FROM vehicles WHERE customer_id = ? AND reg_number = ? AND removed = 0').get(req.user.id, reg)) {
      throw conflict('यह गाड़ी पहले से आपके अकाउंट में है');
    }
    const count = db.prepare('SELECT COUNT(*) n FROM vehicles WHERE customer_id = ? AND removed = 0').get(req.user.id).n;
    if (count >= 5) throw bad('एक अकाउंट में ज़्यादा से ज़्यादा 5 गाड़ियाँ जोड़ सकते हैं');
    const others = db.prepare('SELECT COUNT(DISTINCT customer_id) n FROM vehicles WHERE reg_number = ? AND removed = 0 AND customer_id != ?').get(reg, req.user.id).n;
    const id = db.prepare('INSERT INTO vehicles (customer_id, reg_number, make_model, gear, category) VALUES (?,?,?,?,?)')
      .run(req.user.id, reg, model, gear, category).lastInsertRowid;
    if (others > 0) {
      raiseFlag(db, { kind: 'vehicle_multi_owner', userId: req.user.id,
        message: `गाड़ी ${reg} ${others + 1} अलग अकाउंट में जोड़ी गई है — RC और मालिक की जाँच करें।`, dedupeKey: `vehmulti:${reg}:${others}` });
    }
    res.json({ id });
  });

  r.delete('/vehicles/:id', (req, res) => {
    const v = db.prepare('SELECT id FROM vehicles WHERE id = ? AND customer_id = ? AND removed = 0').get(Number(req.params.id), req.user.id);
    if (!v) throw notFound('गाड़ी नहीं मिली');
    const busy = db.prepare(`SELECT 1 FROM bookings WHERE vehicle_id = ? AND status IN ('requested','assigned','arrived','started')`).get(v.id);
    if (busy) throw conflict('इस गाड़ी की बुकिंग चल रही है, अभी हटा नहीं सकते');
    db.prepare('UPDATE vehicles SET removed = 1 WHERE id = ?').run(v.id);
    res.json({ ok: true });
  });

  // ---------- Booking ----------
  function readBookingInput(body) {
    const type = oneOf(body.type, ['hourly', 'day', 'outstation'], 'बुकिंग का प्रकार');
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ? AND customer_id = ? AND removed = 0').get(Number(body.vehicleId), body.__uid);
    if (!vehicle) throw bad('पहले अपनी गाड़ी चुनें');
    const hours = type === 'outstation' ? 12 : int(body.hours, { min: 2, max: 12, field: 'घंटे' });
    const days = type === 'outstation' ? int(body.days, { min: 1, max: 7, field: 'दिन' }) : 1;
    let startAt;
    const isNow = !body.startAt;
    if (isNow) startAt = new Date().toISOString();
    else {
      const t = new Date(body.startAt).getTime();
      if (!Number.isFinite(t)) throw bad('तारीख़/समय सही नहीं है');
      if (t < Date.now() - 5 * 60000) throw bad('बीता हुआ समय नहीं चुन सकते');
      if (t > Date.now() + 30 * 86400000) throw bad('ज़्यादा से ज़्यादा 30 दिन पहले तक बुक कर सकते हैं');
      startAt = new Date(t).toISOString();
    }
    const night = type !== 'outstation' && isNightTrip(startAt, hours);
    return { type, vehicle, hours, days, startAt, isNow, night, protection: bool(body.protection) };
  }

  r.post('/quote', (req, res) => {
    const p = getPricing(db);
    const i = readBookingInput({ ...req.body, __uid: req.user.id });
    const q0 = quote(p, { type: i.type, hours: i.hours, days: i.days, category: i.vehicle.category, night: i.night, protection: i.protection });
    let coupon = { code: null, discount: 0 }, couponError = null;
    if (req.body.coupon) {
      try { coupon = evaluateCoupon(db, { code: req.body.coupon, userId: req.user.id, deviceId: deviceIdOf(req), base: q0.base }); }
      catch (e) { couponError = e.message; }
    }
    const q = quote(p, { type: i.type, hours: i.hours, days: i.days, category: i.vehicle.category, night: i.night, protection: i.protection }, { discount: coupon.discount });
    const needsId = (i.type === 'outstation' || i.night) && req.user.id_status !== 'approved';
    res.json({ quote: q, isNight: i.night, couponCode: coupon.code, couponError, needsIdVerification: needsId });
  });

  r.post('/bookings', (req, res) => {
    const p = getPricing(db);
    const u = req.user;
    if (!u.name) throw bad('बुकिंग से पहले प्रोफ़ाइल में अपना नाम भरें');
    const i = readBookingInput({ ...req.body, __uid: u.id });
    if (isBlacklisted(db, 'vehicle', i.vehicle.reg_number)) throw forbidden('इस गाड़ी के लिए बुकिंग नहीं हो सकती। सपोर्ट से संपर्क करें।');
    // Safety rule from the plan: night and outstation trips need a verified customer ID.
    if ((i.type === 'outstation' || i.night) && u.id_status !== 'approved') {
      throw forbidden('रात और आउटस्टेशन ट्रिप के लिए पहले प्रोफ़ाइल में अपना ID वेरिफ़ाई कराएँ', 'id_required');
    }
    const district = districtByKey(req.body.district);
    if (!district) throw bad('अपना ज़िला चुनें');
    const town = oneOf(req.body.town, district.towns, 'शहर/क़स्बा');
    const pickupAddress = str(req.body.pickupAddress, { max: 200, required: true, field: 'पिकअप पता' });
    const destination = str(req.body.destination, { max: 200, required: i.type === 'outstation', field: 'कहाँ जाना है' });
    const [lat, lng] = coord(req.body.pickupLat, req.body.pickupLng);
    const paymentMethod = oneOf(req.body.paymentMethod || 'cash', ['cash', 'upi'], 'पेमेंट का तरीका');
    const femaleDriver = bool(req.body.femaleDriver);
    let preferredDriverId = null;
    if (req.body.preferredDriverId) {
      const fav = db.prepare('SELECT driver_id FROM favorites WHERE customer_id = ? AND driver_id = ?').get(u.id, Number(req.body.preferredDriverId));
      if (fav) preferredDriverId = fav.driver_id;
    }

    const result = tx(db, () => {
      const activeCount = db.prepare(`SELECT COUNT(*) n FROM bookings WHERE customer_id = ? AND status IN ('requested','assigned','arrived','started')`).get(u.id).n;
      if (activeCount >= 3) throw conflict('आपकी 3 बुकिंग पहले से चल रही हैं');
      const sameCar = db.prepare(`SELECT 1 FROM bookings WHERE vehicle_id = ? AND status IN ('requested','assigned','arrived','started')
        AND abs(julianday(start_at) - julianday(?)) * 24 < ?`).get(i.vehicle.id, i.startAt, Math.max(i.hours, 1));
      if (sameCar) throw conflict('इस गाड़ी के लिए इसी समय पर पहले से बुकिंग है');

      const base0 = quote(p, { type: i.type, hours: i.hours, days: i.days, category: i.vehicle.category, night: i.night, protection: i.protection });
      const coupon = evaluateCoupon(db, { code: req.body.coupon, userId: u.id, deviceId: deviceIdOf(req), base: base0.base });
      const q = quote(p, { type: i.type, hours: i.hours, days: i.days, category: i.vehicle.category, night: i.night, protection: i.protection }, { discount: coupon.discount });
      const otp = String(crypto.randomInt(1000, 10000));
      const id = db.prepare(`INSERT INTO bookings (customer_id, vehicle_id, preferred_driver_id, type, hours, days, start_at, is_now,
          district, town, pickup_address, pickup_lat, pickup_lng, destination, female_driver, is_night, protection, payment_method, coupon_code,
          price_base, booking_fee, night_charge, protection_fee, food_allowance, discount, total, driver_earning, commission_pct,
          start_otp, share_token)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        u.id, i.vehicle.id, preferredDriverId, i.type, q.hours, q.days, i.startAt, i.isNow ? 1 : 0,
        district.key, town, pickupAddress, lat, lng, destination, femaleDriver ? 1 : 0, i.night ? 1 : 0, i.protection ? 1 : 0, paymentMethod, coupon.code,
        q.base, q.bookingFee, q.nightCharge, q.protectionFee, q.food, q.discount, q.total, q.driverEarning, q.commissionPct,
        otp, crypto.randomBytes(12).toString('hex')).lastInsertRowid;
      if (coupon.code) {
        db.prepare('INSERT INTO coupon_redemptions (code, user_id, device_id, booking_id) VALUES (?,?,?,?)').run(coupon.code, u.id, deviceIdOf(req), id);
        db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?').run(coupon.code);
      }
      if (i.type === 'outstation' && i.night) {
        raiseFlag(db, { kind: 'night_outstation', userId: u.id, bookingId: id,
          message: `रात की आउटस्टेशन ट्रिप #${id} (${destination}) — ट्रिप पर नज़र रखें।`, dedupeKey: `nightout:${id}` });
      }
      return id;
    });
    const b = db.prepare('SELECT * FROM bookings WHERE id = ?').get(result);
    res.json({ booking: bookingView(db, b, 'customer') });
  });

  r.get('/bookings', (req, res) => {
    sweep(db);
    const rows = db.prepare('SELECT * FROM bookings WHERE customer_id = ? ORDER BY id DESC LIMIT 50').all(req.user.id);
    res.json({ bookings: rows.map((b) => bookingView(db, b, 'customer')) });
  });

  r.get('/bookings/:id', (req, res) => {
    sweep(db);
    res.json({ booking: bookingView(db, ownBooking(req), 'customer') });
  });

  r.post('/bookings/:id/cancel', (req, res) => {
    const b = ownBooking(req);
    if (!['requested', 'assigned', 'arrived'].includes(b.status)) throw conflict('यह बुकिंग अब कैंसल नहीं हो सकती');
    const reason = str(req.body.reason, { max: 200 }) || 'ग्राहक ने कैंसल किया';
    db.prepare("UPDATE bookings SET status = 'cancelled', cancelled_by = 'customer', cancel_reason = ? WHERE id = ?").run(reason, b.id);
    if (b.coupon_code) db.prepare('UPDATE coupons SET used_count = MAX(used_count - 1, 0) WHERE code = ?').run(b.coupon_code);
    res.json({ booking: bookingView(db, db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id), 'customer') });
  });

  r.post('/bookings/:id/rate', (req, res) => {
    const b = ownBooking(req);
    if (b.status !== 'completed' || !b.driver_id) throw conflict('ट्रिप पूरी होने के बाद ही रेटिंग दे सकते हैं');
    const rating = int(req.body.rating, { min: 1, max: 5, field: 'रेटिंग' });
    const allowedTags = ['समय पर आए', 'अच्छी ड्राइविंग', 'विनम्र', 'साफ़-सुथरे', 'देर से आए', 'तेज़ गाड़ी चलाई', 'फ़ोन पर बात', 'बदतमीज़ी'];
    const tags = Array.isArray(req.body.tags) ? req.body.tags.filter((t) => allowedTags.includes(t)).slice(0, 8) : [];
    const comment = str(req.body.comment, { max: 500 });
    tx(db, () => {
      if (db.prepare("SELECT 1 FROM ratings WHERE booking_id = ? AND from_role = 'customer'").get(b.id)) throw conflict('आप पहले ही रेटिंग दे चुके हैं');
      db.prepare('INSERT INTO ratings (booking_id, from_role, from_user, to_user, rating, tags, comment) VALUES (?,?,?,?,?,?,?)')
        .run(b.id, 'customer', req.user.id, b.driver_id, rating, JSON.stringify(tags), comment);
      db.prepare('UPDATE users SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE id = ?').run(rating, b.driver_id);
      if (bool(req.body.favorite)) db.prepare('INSERT OR IGNORE INTO favorites (customer_id, driver_id) VALUES (?,?)').run(req.user.id, b.driver_id);
      if (rating <= 2) {
        raiseFlag(db, { kind: 'low_trip_rating', userId: b.driver_id, bookingId: b.id,
          message: `ट्रिप #${b.id} को ग्राहक ने ${rating}⭐ दिए${comment ? `: "${comment.slice(0, 80)}"` : ''} — 24 घंटे में कॉल करें।`, dedupeKey: `lowtrip:c:${b.id}` });
      }
    });
    checkAfterRating(db, b.driver_id);
    res.json({ ok: true });
  });

  r.post('/favorites/:driverId', (req, res) => {
    const did = Number(req.params.driverId);
    const had = db.prepare("SELECT 1 FROM bookings WHERE customer_id = ? AND driver_id = ? AND status = 'completed'").get(req.user.id, did);
    if (!had) throw bad('सिर्फ़ उन ड्राइवर को फ़ेवरेट कर सकते हैं जिनके साथ ट्रिप पूरी हुई हो');
    if (bool(req.body.remove)) db.prepare('DELETE FROM favorites WHERE customer_id = ? AND driver_id = ?').run(req.user.id, did);
    else db.prepare('INSERT OR IGNORE INTO favorites (customer_id, driver_id) VALUES (?,?)').run(req.user.id, did);
    res.json({ ok: true });
  });

  r.get('/favorites', (req, res) => {
    const rows = db.prepare(`SELECT u.id, u.name, u.rating_sum, u.rating_count, dp.level, dp.trips_completed trips
      FROM favorites f JOIN users u ON u.id = f.driver_id JOIN driver_profiles dp ON dp.user_id = u.id
      WHERE f.customer_id = ? AND u.status = 'active'`).all(req.user.id);
    res.json({ favorites: rows.map((d) => ({ id: d.id, name: d.name, level: d.level, trips: d.trips,
      rating: d.rating_count ? Math.round((d.rating_sum / d.rating_count) * 10) / 10 : null })) });
  });

  // ---------- Coupons ----------
  r.get('/coupons', (req, res) => {
    const rows = db.prepare(`SELECT code, description, percent, flat, max_discount, min_amount, first_ride_only, expires_at FROM coupons
      WHERE active = 1 AND (user_id IS NULL OR user_id = ?) AND (expires_at IS NULL OR expires_at > ?)
        AND (usage_limit IS NULL OR used_count < usage_limit)
        AND code NOT IN (SELECT r.code FROM coupon_redemptions r JOIN bookings b ON b.id = r.booking_id
                         WHERE r.user_id = ? AND b.status NOT IN ('cancelled','no_driver'))
      ORDER BY user_id IS NULL, created_at DESC`).all(req.user.id, new Date().toISOString(), req.user.id);
    res.json({ coupons: rows });
  });

  // ---------- Monthly driver placement ----------
  r.post('/placements', (req, res) => {
    const d = districtByKey(req.body.district);
    if (!d) throw bad('अपना ज़िला चुनें');
    const area = `${d.name} — ${str(req.body.area, { max: 100, required: true, field: 'इलाका/क़स्बा' })}`;
    const hoursPerDay = int(req.body.hoursPerDay, { min: 2, max: 14, field: 'रोज़ के घंटे', required: false });
    const gear = req.body.gear ? oneOf(req.body.gear, ['manual', 'automatic', 'both'], 'गियर') : null;
    const salary = int(req.body.salaryBudget, { min: 0, max: 200000, field: 'सैलरी', required: false });
    const notes = str(req.body.notes, { max: 500 });
    const open = db.prepare("SELECT COUNT(*) n FROM placement_requests WHERE customer_id = ? AND status IN ('new','contacted')").get(req.user.id).n;
    if (open >= 2) throw conflict('आपकी रिक्वेस्ट पहले से हमारे पास है, टीम जल्द कॉल करेगी');
    db.prepare('INSERT INTO placement_requests (customer_id, area, hours_per_day, gear, salary_budget, notes) VALUES (?,?,?,?,?,?)')
      .run(req.user.id, area, hoursPerDay, gear, salary, notes);
    res.json({ ok: true, fee: getPricing(db).placementFee });
  });

  r.get('/placements', (req, res) => {
    res.json({ placements: db.prepare('SELECT * FROM placement_requests WHERE customer_id = ? ORDER BY id DESC').all(req.user.id) });
  });

  return r;
}

function checkAfterRating(db, driverId) {
  checkDriverRating(db, driverId);
  recomputeDriverLevel(db, driverId);
}
