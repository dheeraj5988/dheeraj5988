/**
 * Automatic safety / fraud flags shown to the management team under "अलर्ट".
 * dedupeKey makes sure the same issue is only raised once.
 */
export function raiseFlag(db, { kind, severity = 'normal', userId = null, bookingId = null, message, dedupeKey = null }) {
  db.prepare(`INSERT INTO flags (kind, severity, user_id, booking_id, message, dedupe_key)
              VALUES (?,?,?,?,?,?) ON CONFLICT(dedupe_key) DO NOTHING`)
    .run(kind, severity, userId, bookingId, message, dedupeKey);
}

export function isBlacklisted(db, kind, value) {
  if (!value) return false;
  return !!db.prepare('SELECT 1 FROM blacklist WHERE kind = ? AND value = ?').get(kind, value);
}

/** Recalculates a driver's level from trips and rating unless an admin locked it. */
export function recomputeDriverLevel(db, driverId) {
  const d = db.prepare(`SELECT dp.level_locked, dp.trips_completed, u.rating_sum, u.rating_count
                        FROM driver_profiles dp JOIN users u ON u.id = dp.user_id WHERE dp.user_id = ?`).get(driverId);
  if (!d || d.level_locked) return;
  const avg = d.rating_count ? d.rating_sum / d.rating_count : 0;
  const level = d.trips_completed >= 200 && avg >= 4.7 ? 'gold'
    : d.trips_completed >= 50 && avg >= 4.5 ? 'silver' : 'bronze';
  db.prepare('UPDATE driver_profiles SET level = ? WHERE user_id = ?').run(level, driverId);
}

/**
 * Rating rules from the plan: below 4.3 → warning, below 4.0 (after 10 ratings) → automatic suspension.
 */
export function checkDriverRating(db, driverId) {
  const u = db.prepare('SELECT rating_sum, rating_count, status, name FROM users WHERE id = ?').get(driverId);
  if (!u || u.rating_count < 5) return;
  const avg = u.rating_sum / u.rating_count;
  if (u.rating_count >= 10 && avg < 4.0 && u.status === 'active') {
    db.prepare("UPDATE users SET status = 'suspended', status_reason = ? WHERE id = ?")
      .run(`रेटिंग ${avg.toFixed(2)} (4.0 से कम) — अपने-आप रोका गया`, driverId);
    db.prepare('UPDATE driver_profiles SET online = 0 WHERE user_id = ?').run(driverId);
    raiseFlag(db, { kind: 'driver_suspended', severity: 'high', userId: driverId,
      message: `ड्राइवर ${u.name || driverId} की रेटिंग ${avg.toFixed(2)} है, अपने-आप सस्पेंड किया गया। दोबारा ट्रेनिंग के बाद ही चालू करें।`,
      dedupeKey: `suspend:${driverId}:${u.rating_count}` });
  } else if (avg < 4.3) {
    raiseFlag(db, { kind: 'driver_low_rating', userId: driverId,
      message: `ड्राइवर ${u.name || driverId} की रेटिंग ${avg.toFixed(2)} (4.3 से कम) — चेतावनी दें और दोबारा ट्रेनिंग कराएँ।`,
      dedupeKey: `lowrating:${driverId}:${Math.floor(u.rating_count / 5)}` });
  }
}
