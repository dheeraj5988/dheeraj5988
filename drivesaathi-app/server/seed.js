/**
 * Seeds launch data. Usage:
 *   npm run seed            → launch coupon WELCOME (first ride)
 *   npm run seed -- --demo  → also 3 demo drivers (already approved) + a demo customer, for trying the app
 */
import { loadConfig, hmac } from './config.js';
import { openDb } from './db.js';

const cfg = loadConfig();
const db = openDb(cfg.dbPath);
const demo = process.argv.includes('--demo');

db.prepare(`INSERT OR IGNORE INTO coupons (code, description, percent, max_discount, first_ride_only, expires_at)
  VALUES ('WELCOME', 'पहली बुकिंग पर 50% छूट (₹150 तक)', 50, 150, 1, NULL)`).run();
console.log('✓ कूपन WELCOME (पहली बुकिंग पर 50%, अधिकतम ₹150)');

if (demo) {
  const drivers = [
    { phone: '7000000001', name: 'रमेश यादव', gender: 'male', gear: 'both', level: 'gold', exp: 9, aadhaar: 'demo1', town: 'सीकर शहर', extra: ['jhunjhunu', 'churu'] },
    { phone: '7000000002', name: 'पूजा मीणा', gender: 'female', gear: 'both', level: 'silver', exp: 5, aadhaar: 'demo2', town: 'सीकर शहर', extra: [] },
    { phone: '7000000003', name: 'सुनील कुमार', gender: 'male', gear: 'manual', level: 'bronze', exp: 3, aadhaar: 'demo3', town: 'फतेहपुर', extra: ['churu'] },
  ];
  for (const d of drivers) {
    let u = db.prepare("SELECT id FROM users WHERE phone = ? AND role = 'driver'").get(d.phone);
    if (!u) {
      const id = db.prepare("INSERT INTO users (phone, role, name, gender) VALUES (?, 'driver', ?, ?)").run(d.phone, d.name, d.gender).lastInsertRowid;
      db.prepare(`INSERT INTO driver_profiles (user_id, dl_number, dl_expiry, aadhaar_last4, aadhaar_hash, experience_years, gear_skill,
        languages, outstation_ok, district, town, extra_districts, kyc_status, level, level_locked) VALUES (?,?,?,?,?,?,?,?,1,'sikar',?,?, 'approved', ?, 1)`)
        .run(id, `DEMO${d.phone}`, '2035-01-01', '0000', hmac(cfg.secret, d.aadhaar), d.exp, d.gear, 'हिंदी, शेखावाटी', d.town, JSON.stringify(d.extra), d.level);
      u = { id };
    }
    console.log(`✓ डेमो ड्राइवर ${d.name} — लॉगिन नंबर ${d.phone}`);
  }
  const c = db.prepare("SELECT id FROM users WHERE phone = '8000000001' AND role = 'customer'").get();
  if (!c) {
    const id = db.prepare("INSERT INTO users (phone, role, name, id_status) VALUES ('8000000001', 'customer', 'राहुल', 'approved')").run().lastInsertRowid;
    db.prepare("INSERT INTO vehicles (customer_id, reg_number, make_model, gear, category, verified) VALUES (?, 'RJ23CA1234', 'Maruti Baleno', 'manual', 'hatchback', 1)").run(id);
  }
  console.log('✓ डेमो ग्राहक राहुल — लॉगिन नंबर 8000000001');
}
db.close();
