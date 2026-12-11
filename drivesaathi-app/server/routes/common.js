import fs from 'node:fs';
import { Router } from 'express';
import { HttpError, notFound, forbidden, oneOf, str, coord, conflict } from '../lib/validate.js';
import { saveImage, filePath } from '../lib/files.js';
import { getPricing, hourlyPrice } from '../lib/pricing.js';
import { ACTIVE, parseUtc } from '../lib/bookings.js';
import { DISTRICTS, POPULAR_TRIPS } from '../lib/areas.js';

/** Routes used by both customers and drivers on a trip: SOS + reporting. */
export function safetyRoutes({ db, cfg }) {
  const r = Router();
  r.use((req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'कृपया लॉगिन करें', 'unauthenticated'));
    if (!['customer', 'driver'].includes(req.user.role)) return next(forbidden());
    next();
  });

  const participantBooking = (req) => {
    const id = Number(req.params.id);
    const b = db.prepare('SELECT * FROM bookings WHERE id = ? AND (customer_id = ? OR driver_id = ?)').get(id, req.user.id, req.user.id);
    if (!b) throw notFound('बुकिंग नहीं मिली');
    return b;
  };

  r.post('/bookings/:id/sos', (req, res) => {
    const b = participantBooking(req);
    const [lat, lng] = coord(req.body.lat, req.body.lng);
    const recent = db.prepare("SELECT id FROM sos_alerts WHERE booking_id = ? AND user_id = ? AND status = 'open'").get(b.id, req.user.id);
    if (!recent) {
      db.prepare('INSERT INTO sos_alerts (booking_id, user_id, role, lat, lng) VALUES (?,?,?,?,?)').run(b.id, req.user.id, req.user.role, lat, lng);
    }
    if (lat != null && ACTIVE.includes(b.status)) db.prepare('INSERT INTO trip_locations (booking_id, lat, lng) VALUES (?,?,?)').run(b.id, lat, lng);
    res.json({ ok: true, emergencyNumber: '112', supportPhone: cfg.supportPhone || null,
      emergencyContact: req.user.emergency_phone ? { name: req.user.emergency_name, phone: req.user.emergency_phone } : null });
  });

  r.post('/bookings/:id/report', (req, res) => {
    const b = participantBooking(req);
    const category = oneOf(req.body.category, ['suspicious_goods', 'customer_behaviour', 'driver_behaviour', 'rash_driving', 'forced_route',
      'vehicle_papers', 'vehicle_damage', 'payment', 'other'], 'शिकायत का प्रकार');
    const description = str(req.body.description, { max: 1000, required: true, field: 'विवरण' });
    const [lat, lng] = coord(req.body.lat, req.body.lng);
    const open = db.prepare("SELECT COUNT(*) n FROM reports WHERE reporter_id = ? AND created_at > datetime('now','-1 day')").get(req.user.id).n;
    if (open >= 10) throw conflict('आज बहुत रिपोर्ट भेजी गई हैं, सपोर्ट से सीधे संपर्क करें');
    const photoId = req.body.photo ? saveImage(db, cfg, { ownerId: req.user.id, kind: 'report_photo', bookingId: b.id, data: req.body.photo }) : null;
    const severity = ['suspicious_goods', 'forced_route', 'rash_driving'].includes(category) ? 'high' : 'normal';
    db.prepare('INSERT INTO reports (booking_id, reporter_id, reporter_role, category, description, photo_id, lat, lng, severity) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(b.id, req.user.id, req.user.role, category, description, photoId, lat, lng, severity);
    res.json({ ok: true });
  });

  return r;
}

/** Serves uploaded photos only to people allowed to see them. */
export function fileRoutes({ db, cfg }) {
  const r = Router();
  r.get('/:id', (req, res) => {
    if (!req.user) throw new HttpError(401, 'कृपया लॉगिन करें', 'unauthenticated');
    const f = db.prepare('SELECT * FROM files WHERE id = ?').get(String(req.params.id));
    if (!f || !f.path) throw notFound('फ़ाइल नहीं मिली');
    const u = req.user;
    let allowed = u.role === 'admin' || f.owner_id === u.id;
    if (!allowed && f.booking_id) {
      // Both people on a trip can see that trip's car photos (useful in damage disputes).
      allowed = !!db.prepare('SELECT 1 FROM bookings WHERE id = ? AND (customer_id = ? OR driver_id = ?)').get(f.booking_id, u.id, u.id)
        && f.kind.startsWith('trip_') && f.kind !== 'trip_selfie';
    }
    if (!allowed && f.kind === 'kyc_selfie' && u.role === 'customer') {
      // Customers see the photo of a driver assigned to their booking, to recognise them at the door.
      allowed = !!db.prepare('SELECT 1 FROM bookings WHERE customer_id = ? AND driver_id = ?').get(u.id, f.owner_id);
    }
    if (!allowed) throw forbidden();
    const p = filePath(cfg, f);
    if (!p || !fs.existsSync(p)) throw notFound('फ़ाइल नहीं मिली');
    res.set('Content-Type', f.mime);
    res.set('Cache-Control', 'private, max-age=3600');
    res.set('Content-Disposition', 'inline');
    fs.createReadStream(p).pipe(res);
  });
  return r;
}

/** Public pages: app config and the trip-sharing link (no login). */
export function publicRoutes({ db, cfg }) {
  const r = Router();
  r.get('/config', (_req, res) => {
    const p = getPricing(db);
    res.json({
      cityName: cfg.cityName, districts: DISTRICTS, popularTrips: POPULAR_TRIPS, supportPhone: cfg.supportPhone || null, devOtp: cfg.devOtp,
      pricing: {
        hourly: Array.from({ length: p.hourly.maxHours - p.hourly.minHours + 1 }, (_, i) => {
          const h = p.hourly.minHours + i; return { hours: h, price: hourlyPrice(p, h) };
        }),
        bookingFee: p.bookingFee, protectionFee: p.protectionFee, nightCharge: p.nightCharge, extraHourRate: p.extraHourRate,
        outstationPerDay: p.outstation.perDay, outstationFoodPerDay: p.outstation.foodPerDay, luxuryMultiplier: p.luxuryMultiplier,
        placementFee: p.placementFee, commissionPct: p.commissionPct,
      },
    });
  });

  // Family members can follow a live trip with this link — limited details only.
  r.get('/track/:token', (req, res) => {
    const b = db.prepare('SELECT * FROM bookings WHERE share_token = ?').get(String(req.params.token));
    if (!b) throw notFound('लिंक सही नहीं है');
    const endedLongAgo = b.ended_at && Date.now() - new Date(b.ended_at).getTime() > 2 * 3600000;
    if (!ACTIVE.includes(b.status) && (b.status !== 'completed' || endedLongAgo)) {
      return res.json({ status: b.status, expired: true });
    }
    const d = b.driver_id ? db.prepare('SELECT name FROM users WHERE id = ?').get(b.driver_id) : null;
    const v = db.prepare('SELECT make_model, reg_number FROM vehicles WHERE id = ?').get(b.vehicle_id);
    const loc = db.prepare('SELECT lat, lng, at FROM trip_locations WHERE booking_id = ? ORDER BY id DESC LIMIT 1').get(b.id);
    res.json({
      status: b.status, startedAt: b.started_at, hours: b.hours, pickupAddress: b.pickup_address, destination: b.destination,
      driverFirstName: d?.name ? d.name.split(' ')[0] : null,
      vehicle: { model: v.make_model, reg: v.reg_number.slice(0, 4) + '••' + v.reg_number.slice(-4) },
      location: loc ? { lat: loc.lat, lng: loc.lng, at: parseUtc(loc.at) } : null,
    });
  });
  return r;
}
