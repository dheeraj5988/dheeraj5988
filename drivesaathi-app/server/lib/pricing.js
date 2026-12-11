import { bad } from './validate.js';

/** Default business settings (editable from the admin panel → सेटिंग). */
export const DEFAULT_PRICING = {
  commissionPct: 20,
  bookingFee: 29,
  protectionFee: 19,
  nightCharge: 150,
  luxuryMultiplier: 1.2,
  hourly: { minHours: 2, maxHours: 12, base2h: 249, rate2to4: 100, rate4to8: 87.5, rate8plus: 75 },
  extraHourRate: 99,
  graceMinutes: 15,
  outstation: { perDay: 1199, foodPerDay: 300, maxDays: 7 },
  placementFee: 2999,
  requestTimeoutMinutes: 15,
  preferredDriverMinutes: 3,
};

export function getPricing(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'pricing'").get();
  if (!row) return structuredClone(DEFAULT_PRICING);
  const saved = JSON.parse(row.value);
  return { ...DEFAULT_PRICING, ...saved, hourly: { ...DEFAULT_PRICING.hourly, ...saved.hourly }, outstation: { ...DEFAULT_PRICING.outstation, ...saved.outstation } };
}

export function savePricing(db, pricing) {
  db.prepare("INSERT INTO settings(key, value) VALUES ('pricing', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(JSON.stringify(pricing));
}

/** Package price for an hourly booking (the same curve shown in the plan). */
export function hourlyPrice(p, hours) {
  const h = p.hourly;
  let price;
  if (hours <= 2) price = h.base2h;
  else if (hours <= 4) price = h.base2h + (hours - 2) * h.rate2to4;
  else if (hours <= 8) price = h.base2h + 2 * h.rate2to4 + (hours - 4) * h.rate4to8;
  else price = h.base2h + 2 * h.rate2to4 + 4 * h.rate4to8 + (hours - 8) * h.rate8plus;
  return Math.round(price);
}

/**
 * True when any part of the trip falls between 22:00 and 06:00 (Indian time).
 * Computed on the server so nobody can skip the night charge.
 */
export function isNightTrip(startIso, hours) {
  const start = new Date(startIso).getTime();
  const IST = 5.5 * 3600 * 1000;
  for (let t = start; t < start + hours * 3600 * 1000; t += 15 * 60 * 1000) {
    const hr = new Date(t + IST).getUTCHours();
    if (hr >= 22 || hr < 6) return true;
  }
  return false;
}

/**
 * Builds the full fare breakdown.
 * @param {object} p pricing settings
 * @param {{type:'hourly'|'day'|'outstation', hours:number, days:number, category:string, night:boolean, protection:boolean}} o
 * @param {{discount?:number}} [extra]
 */
export function quote(p, o, extra = {}) {
  let base, food = 0, hours = o.hours, days = 1;
  if (o.type === 'hourly') {
    if (!(hours >= p.hourly.minHours && hours <= p.hourly.maxHours)) throw bad(`घंटे ${p.hourly.minHours} से ${p.hourly.maxHours} के बीच होने चाहिए`);
    base = hourlyPrice(p, hours);
  } else if (o.type === 'day') {
    if (![8, 12].includes(hours)) throw bad('पूरे दिन की बुकिंग 8 या 12 घंटे की होती है');
    base = hourlyPrice(p, hours);
  } else if (o.type === 'outstation') {
    days = o.days;
    if (!(days >= 1 && days <= p.outstation.maxDays)) throw bad(`आउटस्टेशन 1 से ${p.outstation.maxDays} दिन तक बुक हो सकता है`);
    base = p.outstation.perDay * days;
    food = p.outstation.foodPerDay * days;
    hours = 12 * days;
  } else {
    throw bad('बुकिंग का प्रकार सही नहीं है');
  }
  if (o.category === 'luxury') base = Math.round(base * p.luxuryMultiplier);

  const bookingFee = p.bookingFee;
  const nightCharge = o.night ? p.nightCharge : 0;
  const protectionFee = o.protection ? p.protectionFee : 0;
  const discount = Math.min(extra.discount || 0, base);
  const total = base + bookingFee + nightCharge + protectionFee + food - discount;
  // Driver share is calculated before the discount: coupons are paid for by the platform.
  const driverEarning = Math.round(base * (1 - p.commissionPct / 100)) + nightCharge + food;
  return { base, bookingFee, nightCharge, protectionFee, food, discount, total, driverEarning, hours, days, commissionPct: p.commissionPct };
}

/** Extra charge when a trip runs past the booked hours (after a grace period). */
export function overtime(p, booking, endedAtMs) {
  if (booking.type === 'outstation' || !booking.started_at) return { extraHours: 0, extraCharge: 0, extraDriver: 0 };
  const usedMin = (endedAtMs - new Date(booking.started_at).getTime()) / 60000;
  const overMin = usedMin - booking.hours * 60 - p.graceMinutes;
  if (overMin <= 0) return { extraHours: 0, extraCharge: 0, extraDriver: 0 };
  const extraHours = Math.ceil((overMin + p.graceMinutes) / 60);
  let extraCharge = extraHours * p.extraHourRate;
  if (booking.category === 'luxury') extraCharge = Math.round(extraCharge * p.luxuryMultiplier);
  return { extraHours, extraCharge, extraDriver: Math.round(extraCharge * (1 - booking.commission_pct / 100)) };
}
