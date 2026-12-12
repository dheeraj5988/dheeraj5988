import { getPricing } from './pricing.js';
import { raiseFlag } from './flags.js';
import { haversineKm } from './validate.js';
import { districtName } from './areas.js';

export const ACTIVE = ['assigned', 'arrived', 'started'];
export const PHOTO_KINDS = ['front', 'back', 'left', 'right', 'odometer', 'fuel'];
export const REQUIRED_PHOTOS = ['front', 'back', 'left', 'right', 'odometer'];

/** SQLite datetime('now') values are UTC without a zone marker; make them ISO. */
export const parseUtc = (s) => (s && !s.endsWith('Z') && !s.includes('T') ? s.replace(' ', 'T') + 'Z' : s);

/**
 * Housekeeping that runs every minute (and before matching):
 *  - unanswered requests become "no_driver"
 *  - trips running far beyond the booked time raise an alert for the management team
 */
export function sweep(db) {
  const p = getPricing(db);
  const cutoff = Date.now() - p.requestTimeoutMinutes * 60000;
  const stale = db.prepare("SELECT id, start_at, is_now, created_at FROM bookings WHERE status = 'requested'").all();
  for (const b of stale) {
    const ref = b.is_now ? new Date(parseUtc(b.created_at)).getTime() : new Date(b.start_at).getTime();
    if (ref < cutoff) {
      db.prepare("UPDATE bookings SET status = 'no_driver' WHERE id = ? AND status = 'requested'").run(b.id);
    }
  }
  const running = db.prepare("SELECT id, hours, started_at, driver_id FROM bookings WHERE status = 'started'").all();
  for (const b of running) {
    const overH = (Date.now() - new Date(b.started_at).getTime()) / 3600000 - b.hours;
    if (overH > 3) {
      raiseFlag(db, { kind: 'trip_overdue', severity: 'high', userId: b.driver_id, bookingId: b.id,
        message: `ट्रिप #${b.id} बुक किए गए समय से ${Math.floor(overH)} घंटे ज़्यादा चल रही है — ड्राइवर और ग्राहक को कॉल करें।`,
        dedupeKey: `overdue:${b.id}` });
    }
  }
}


/** Can this driver take this booking? Returns null if yes, or a reason. */
export function ineligibleReason(db, driver, profile, booking, vehicle, p) {
  if (profile.kyc_status !== 'approved') return 'kyc';
  if (driver.status !== 'active') return 'status';
  if (vehicle.gear === 'manual' && profile.gear_skill === 'automatic') return 'gear';
  if (vehicle.gear === 'automatic' && profile.gear_skill === 'manual') return 'gear';
  if (vehicle.category === 'luxury' && profile.level === 'bronze') return 'level';
  if (booking.female_driver && driver.gender !== 'female') return 'gender';
  if (booking.type === 'outstation' && !profile.outstation_ok) return 'outstation';
  if (booking.preferred_driver_id && booking.preferred_driver_id !== driver.id) {
    const age = Date.now() - new Date(parseUtc(booking.created_at)).getTime();
    if (age < p.preferredDriverMinutes * 60000) return 'preferred';
  }
  if (booking.customer_id === driver.id) return 'self';
  // Drivers only see bookings in their own district or the extra districts they chose.
  const serves = [profile.district, ...JSON.parse(profile.extra_districts || '[]')];
  if (!serves.includes(booking.district)) return 'district';
  return null;
}

/** Bookings waiting for a driver that this driver is allowed to see, nearest first. */
export function openRequestsFor(db, driver) {
  sweep(db);
  const p = getPricing(db);
  const profile = db.prepare('SELECT * FROM driver_profiles WHERE user_id = ?').get(driver.id);
  if (!profile) return [];
  const rows = db.prepare(`SELECT b.*, v.gear, v.category, v.make_model FROM bookings b
    JOIN vehicles v ON v.id = b.vehicle_id
    WHERE b.status = 'requested' AND b.driver_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM booking_declines d WHERE d.booking_id = b.id AND d.driver_id = ?)
    ORDER BY b.start_at`).all(driver.id);
  const out = [];
  for (const b of rows) {
    if (ineligibleReason(db, driver, profile, b, b, p)) continue;
    let distanceKm = null;
    if (b.pickup_lat != null && profile.last_lat != null) {
      distanceKm = haversineKm(b.pickup_lat, b.pickup_lng, profile.last_lat, profile.last_lng);
    }
    out.push({ ...b, distanceKm });
  }
  // Same town first, then nearest by GPS, then earliest start.
  return out.sort((a, b) => (b.town === profile.town) - (a.town === profile.town) || (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
}

/** Returns true if the driver already has an active trip whose time overlaps. */
export function driverBusy(db, driverId, booking) {
  const others = db.prepare(`SELECT start_at, hours FROM bookings WHERE driver_id = ? AND status IN ('assigned','arrived','started') AND id != ?`)
    .all(driverId, booking.id);
  const s1 = new Date(booking.start_at).getTime(), e1 = s1 + booking.hours * 3600000;
  return others.some((o) => {
    const s2 = new Date(o.start_at).getTime(), e2 = s2 + (o.hours + 1) * 3600000;
    return s1 < e2 && s2 < e1 + 3600000;
  });
}

function avg(u) {
  return u && u.rating_count ? Math.round((u.rating_sum / u.rating_count) * 10) / 10 : null;
}

/** Shapes a booking for the customer, driver or admin view (each sees only what they should). */
/** Set by the offline demo build only: lets one person play customer and driver on the same phone. */
export const demoFlags = { showOtpToDriver: false };

export function bookingView(db, b, viewer) {
  const vehicle = db.prepare('SELECT id, reg_number, make_model, gear, category, verified FROM vehicles WHERE id = ?').get(b.vehicle_id);
  const active = ACTIVE.includes(b.status);
  const view = {
    id: b.id, status: b.status, type: b.type, hours: b.hours, days: b.days, startAt: b.start_at, isNow: !!b.is_now,
    district: b.district, districtName: districtName(b.district), town: b.town,
    pickupAddress: b.pickup_address, pickupLat: b.pickup_lat, pickupLng: b.pickup_lng, destination: b.destination,
    femaleDriver: !!b.female_driver, isNight: !!b.is_night, protection: !!b.protection,
    paymentMethod: b.payment_method, paymentReceived: !!b.payment_received, couponCode: b.coupon_code,
    fare: { base: b.price_base, bookingFee: b.booking_fee, nightCharge: b.night_charge, protectionFee: b.protection_fee,
      food: b.food_allowance, discount: b.discount, extra: b.extra_charge, total: b.total },
    createdAt: parseUtc(b.created_at), acceptedAt: b.accepted_at, arrivedAt: b.arrived_at, startedAt: b.started_at, endedAt: b.ended_at,
    cancelledBy: b.cancelled_by, cancelReason: b.cancel_reason,
    vehicle: vehicle && { id: vehicle.id, reg: vehicle.reg_number, model: vehicle.make_model, gear: vehicle.gear, category: vehicle.category, verified: !!vehicle.verified },
    photos: db.prepare("SELECT id, kind FROM files WHERE booking_id = ? AND kind <> 'trip_selfie' AND kind LIKE 'trip_%' AND path IS NOT NULL ORDER BY created_at").all(b.id)
      .map((f) => ({ id: f.id, phase: f.kind.split('_')[1], kind: f.kind.split('_')[2] })),
  };
  const ratings = db.prepare('SELECT from_role, rating, tags, details, comment FROM ratings WHERE booking_id = ?').all(b.id);
  const loc = active || b.status === 'completed'
    ? db.prepare('SELECT lat, lng, at FROM trip_locations WHERE booking_id = ? ORDER BY id DESC LIMIT 1').get(b.id) : null;

  if (b.driver_id) {
    const d = db.prepare('SELECT id, name, phone, gender, rating_sum, rating_count FROM users WHERE id = ?').get(b.driver_id);
    const dp = db.prepare('SELECT experience_years, level, trips_completed, gear_skill, languages, last_lat, last_lng, last_loc_at FROM driver_profiles WHERE user_id = ?').get(b.driver_id);
    const selfie = db.prepare("SELECT id FROM files WHERE owner_id = ? AND kind = 'kyc_selfie' AND path IS NOT NULL ORDER BY created_at DESC LIMIT 1").get(b.driver_id);
    view.driver = { id: d.id, name: d.name, gender: d.gender, rating: avg(d), ratingCount: d.rating_count,
      experienceYears: dp?.experience_years, level: dp?.level, trips: dp?.trips_completed, gearSkill: dp?.gear_skill,
      languages: dp?.languages, photoId: selfie?.id || null,
      phone: active || viewer === 'admin' ? d.phone : null };
    if (active) {
      view.driverLocation = loc ? { lat: loc.lat, lng: loc.lng, at: parseUtc(loc.at) }
        : dp?.last_lat != null ? { lat: dp.last_lat, lng: dp.last_lng, at: dp.last_loc_at } : null;
    }
  }

  if (viewer === 'customer') {
    view.otp = ['assigned', 'arrived'].includes(b.status) ? b.start_otp : null;
    view.shareToken = active ? b.share_token : null;
    view.myRating = ratings.find((r) => r.from_role === 'customer') || null;
    view.isFavorite = b.driver_id ? !!db.prepare('SELECT 1 FROM favorites WHERE customer_id = ? AND driver_id = ?').get(b.customer_id, b.driver_id) : false;
  } else {
    const c = db.prepare('SELECT id, name, phone, rating_sum, rating_count, id_status FROM users WHERE id = ?').get(b.customer_id);
    view.customer = { id: c.id, name: c.name, score: avg(c), ratingCount: c.rating_count, idVerified: c.id_status === 'approved',
      phone: active || viewer === 'admin' ? c.phone : null };
    view.driverEarning = b.driver_earning;
    if (viewer === 'driver') view.myRating = ratings.find((r) => r.from_role === 'driver') || null;
    if (viewer === 'driver' && demoFlags.showOtpToDriver && ['assigned', 'arrived'].includes(b.status)) view.demoOtp = b.start_otp;
  }

  if (viewer === 'admin') {
    view.otpAttempts = b.otp_attempts;
    view.ratings = ratings.map((r) => ({ ...r, tags: r.tags ? JSON.parse(r.tags) : [], details: r.details ? JSON.parse(r.details) : null }));
    view.selfies = db.prepare("SELECT id FROM files WHERE booking_id = ? AND kind = 'trip_selfie' AND path IS NOT NULL").all(b.id).map((f) => f.id);
    view.trail = db.prepare('SELECT lat, lng, at FROM trip_locations WHERE booking_id = ? ORDER BY id DESC LIMIT 200').all(b.id).reverse();
    view.reports = db.prepare('SELECT * FROM reports WHERE booking_id = ? ORDER BY id DESC').all(b.id);
    view.sos = db.prepare('SELECT * FROM sos_alerts WHERE booking_id = ? ORDER BY id DESC').all(b.id);
    view.declines = db.prepare('SELECT d.driver_id, u.name, d.reason FROM booking_declines d JOIN users u ON u.id = d.driver_id WHERE d.booking_id = ?').all(b.id);
    view.platformShare = b.total - b.driver_earning;
  }
  return view;
}
