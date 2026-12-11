import crypto from 'node:crypto';
import { bad } from './validate.js';

/**
 * Checks a coupon for a customer and returns the discount on the base fare.
 * Anti-fraud: one use per customer AND one use per device, first-ride coupons only
 * for customers with no earlier bookings.
 */
export function evaluateCoupon(db, { code, userId, deviceId, base }) {
  if (!code) return { code: null, discount: 0 };
  const c = db.prepare('SELECT * FROM coupons WHERE code = ? COLLATE NOCASE').get(String(code).trim());
  if (!c || !c.active) throw bad('यह कूपन सही नहीं है');
  if (c.expires_at && new Date(c.expires_at).getTime() < Date.now()) throw bad('यह कूपन एक्सपायर हो गया है');
  if (c.user_id && c.user_id !== userId) throw bad('यह कूपन आपके अकाउंट के लिए नहीं है');
  if (c.usage_limit != null && c.used_count >= c.usage_limit) throw bad('यह कूपन पूरा इस्तेमाल हो चुका है');
  if (base < c.min_amount) throw bad(`यह कूपन ₹${c.min_amount} या उससे ज़्यादा की बुकिंग पर चलेगा`);
  const usedByUser = db.prepare(`SELECT 1 FROM coupon_redemptions r JOIN bookings b ON b.id = r.booking_id
    WHERE r.code = ? AND r.user_id = ? AND b.status NOT IN ('cancelled','no_driver')`).get(c.code, userId);
  if (usedByUser) throw bad('आप यह कूपन पहले इस्तेमाल कर चुके हैं');
  if (deviceId) {
    const usedOnDevice = db.prepare(`SELECT 1 FROM coupon_redemptions r JOIN bookings b ON b.id = r.booking_id
      WHERE r.code = ? AND r.device_id = ? AND b.status NOT IN ('cancelled','no_driver')`).get(c.code, deviceId);
    if (usedOnDevice) throw bad('यह कूपन इस फ़ोन पर पहले इस्तेमाल हो चुका है');
  }
  if (c.first_ride_only) {
    const prior = db.prepare(`SELECT 1 FROM bookings WHERE customer_id = ? AND status NOT IN ('cancelled','no_driver')`).get(userId);
    if (prior) throw bad('यह कूपन सिर्फ़ पहली बुकिंग के लिए है');
  }
  let discount = c.flat + Math.round((base * c.percent) / 100);
  if (c.max_discount) discount = Math.min(discount, c.max_discount);
  return { code: c.code, discount: Math.min(discount, base) };
}

/** Personal "thank you" coupon for good customers (one active at a time). */
export function issueThankYouCoupon(db, userId, { percent = 10, maxDiscount = 100, days = 30 } = {}) {
  const existing = db.prepare(`SELECT c.code FROM coupons c WHERE c.user_id = ? AND c.code LIKE 'THANKS%' AND c.active = 1
    AND (c.expires_at IS NULL OR c.expires_at > ?) AND c.used_count = 0`).get(userId, new Date().toISOString());
  if (existing) return existing.code;
  const code = 'THANKS' + crypto.randomBytes(3).toString('hex').toUpperCase();
  db.prepare(`INSERT INTO coupons (code, description, percent, max_discount, usage_limit, user_id, expires_at)
              VALUES (?,?,?,?,1,?,?)`)
    .run(code, `धन्यवाद! अगली बुकिंग पर ${percent}% छूट`, percent, maxDiscount, userId,
      new Date(Date.now() + days * 86400000).toISOString());
  return code;
}
