import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer','driver','admin')),
  name TEXT,
  gender TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','blocked')),
  status_reason TEXT,
  emergency_name TEXT,
  emergency_phone TEXT,
  -- customer identity verification (needed for night / outstation trips)
  id_status TEXT NOT NULL DEFAULT 'none' CHECK (id_status IN ('none','pending','approved','rejected')),
  id_doc_type TEXT,
  id_note TEXT,
  rating_sum INTEGER NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  last_device_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (phone, role)
);

CREATE TABLE IF NOT EXISTS user_devices (
  user_id INTEGER NOT NULL REFERENCES users(id),
  device_id TEXT NOT NULL,
  first_seen TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, device_id)
);

CREATE TABLE IF NOT EXISTS otp_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  role TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_otp_phone ON otp_codes(phone, role);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  device_id TEXT,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS driver_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  dl_number TEXT,
  dl_expiry TEXT,
  aadhaar_last4 TEXT,
  aadhaar_hash TEXT UNIQUE,
  experience_years INTEGER,
  gear_skill TEXT CHECK (gear_skill IN ('manual','automatic','both')),
  languages TEXT,
  outstation_ok INTEGER NOT NULL DEFAULT 0,
  district TEXT,           -- home district key (see lib/areas.js)
  town TEXT,
  extra_districts TEXT,    -- JSON array of other districts the driver is willing to serve
  upi_id TEXT,
  kyc_status TEXT NOT NULL DEFAULT 'incomplete' CHECK (kyc_status IN ('incomplete','under_review','approved','rejected')),
  kyc_note TEXT,
  kyc_reviewed_at TEXT,
  level TEXT NOT NULL DEFAULT 'bronze' CHECK (level IN ('bronze','silver','gold')),
  level_locked INTEGER NOT NULL DEFAULT 0,
  online INTEGER NOT NULL DEFAULT 0,
  last_lat REAL,
  last_lng REAL,
  last_loc_at TEXT,
  trips_completed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  booking_id INTEGER,
  path TEXT,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_files_owner ON files(owner_id, kind);
CREATE INDEX IF NOT EXISTS idx_files_booking ON files(booking_id);

CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  reg_number TEXT NOT NULL,
  make_model TEXT NOT NULL,
  gear TEXT NOT NULL CHECK (gear IN ('manual','automatic')),
  category TEXT NOT NULL CHECK (category IN ('hatchback','sedan','suv','luxury')),
  verified INTEGER NOT NULL DEFAULT 0,
  removed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_vehicles_reg ON vehicles(reg_number);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id),
  driver_id INTEGER REFERENCES users(id),
  preferred_driver_id INTEGER REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('hourly','day','outstation')),
  hours INTEGER NOT NULL,
  days INTEGER NOT NULL DEFAULT 1,
  start_at TEXT NOT NULL,
  is_now INTEGER NOT NULL DEFAULT 1,
  district TEXT NOT NULL,
  town TEXT NOT NULL,
  pickup_address TEXT NOT NULL,
  pickup_lat REAL,
  pickup_lng REAL,
  destination TEXT,
  female_driver INTEGER NOT NULL DEFAULT 0,
  is_night INTEGER NOT NULL DEFAULT 0,
  protection INTEGER NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash','upi')),
  coupon_code TEXT,
  price_base INTEGER NOT NULL,
  booking_fee INTEGER NOT NULL,
  night_charge INTEGER NOT NULL,
  protection_fee INTEGER NOT NULL,
  food_allowance INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  extra_charge INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  driver_earning INTEGER NOT NULL,
  commission_pct REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN
    ('requested','assigned','arrived','started','completed','cancelled','no_driver','aborted_safety')),
  start_otp TEXT NOT NULL,
  otp_attempts INTEGER NOT NULL DEFAULT 0,
  share_token TEXT NOT NULL UNIQUE,
  accepted_at TEXT,
  arrived_at TEXT,
  started_at TEXT,
  ended_at TEXT,
  cancelled_by TEXT,
  cancel_reason TEXT,
  payment_received INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_driver ON bookings(driver_id);

CREATE TABLE IF NOT EXISTS booking_declines (
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  driver_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (booking_id, driver_id)
);

CREATE TABLE IF NOT EXISTS driver_cancellations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id INTEGER NOT NULL REFERENCES users(id),
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trip_locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_trip_loc ON trip_locations(booking_id, id);

CREATE TABLE IF NOT EXISTS ratings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  from_role TEXT NOT NULL CHECK (from_role IN ('customer','driver')),
  from_user INTEGER NOT NULL REFERENCES users(id),
  to_user INTEGER NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  tags TEXT,
  details TEXT,
  comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (booking_id, from_role)
);

CREATE TABLE IF NOT EXISTS favorites (
  customer_id INTEGER NOT NULL REFERENCES users(id),
  driver_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (customer_id, driver_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER REFERENCES bookings(id),
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  reporter_role TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  photo_id TEXT,
  lat REAL,
  lng REAL,
  severity TEXT NOT NULL DEFAULT 'normal' CHECK (severity IN ('normal','high')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','closed')),
  admin_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sos_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER REFERENCES bookings(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL,
  lat REAL,
  lng REAL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  admin_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS flags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'normal',
  user_id INTEGER REFERENCES users(id),
  booking_id INTEGER REFERENCES bookings(id),
  dedupe_key TEXT UNIQUE,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  admin_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS blacklist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('phone','device','aadhaar','vehicle')),
  value TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (kind, value)
);

CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY,
  description TEXT,
  percent INTEGER NOT NULL DEFAULT 0,
  flat INTEGER NOT NULL DEFAULT 0,
  max_discount INTEGER NOT NULL DEFAULT 0,
  min_amount INTEGER NOT NULL DEFAULT 0,
  first_ride_only INTEGER NOT NULL DEFAULT 0,
  usage_limit INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER REFERENCES users(id),
  expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL REFERENCES coupons(code),
  user_id INTEGER NOT NULL REFERENCES users(id),
  device_id TEXT,
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS placement_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  area TEXT NOT NULL,
  hours_per_day INTEGER,
  gear TEXT,
  salary_budget INTEGER,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','placed','closed')),
  admin_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS call_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER REFERENCES bookings(id),
  user_id INTEGER REFERENCES users(id),
  admin_id INTEGER NOT NULL REFERENCES users(id),
  outcome TEXT,
  coupon_code TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('driver_to_platform','platform_to_driver')),
  note TEXT,
  admin_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  target TEXT,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/** Opens (and creates if needed) the SQLite database with the full schema. */
export function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}

/** Runs fn inside a transaction; rolls back on error. */
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
