import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { verhoeffValid, normalizeAadhaar, normalizeReg, normalizeDl, normalizePhone } from '../server/lib/validate.js';
import { DEFAULT_PRICING, quote, isNightTrip, overtime } from '../server/lib/pricing.js';

// A tiny valid JPEG (1x1) for upload tests.
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

let server, base, dir, app;
const ADMIN = '9999999999';

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-test-'));
  const cfg = loadConfig({ dbPath: path.join(dir, 'test.db'), uploadDir: path.join(dir, 'up'), adminPhones: [ADMIN], webDist: path.join(dir, 'none') });
  app = createApp(cfg);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  app.locals.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function call(method, url, { token, body, device = 'device-test-0001' } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', 'x-device-id': device, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function login(phone, role, device) {
  const r1 = await call('POST', '/api/auth/otp/request', { body: { phone, role }, device });
  assert.equal(r1.status, 200, JSON.stringify(r1.data));
  const r2 = await call('POST', '/api/auth/otp/verify', { body: { phone, role, code: r1.data.devOtp }, device });
  assert.equal(r2.status, 200, JSON.stringify(r2.data));
  return r2.data.token;
}

// Generates a checksum-valid Aadhaar-format number for tests.
function fakeAadhaar(seed) {
  for (let i = 0; i < 10; i++) {
    const n = `${seed}${i}`;
    if (verhoeffValid(n)) return n;
  }
  throw new Error('no checksum');
}

async function approvedDriver(phone, admin, { gender = 'male', gear = 'both', aadhaarSeed, district = 'sikar', town = 'सीकर शहर', extraDistricts = [] }) {
  const t = await login(phone, 'driver', 'dev-' + phone);
  let r = await call('PUT', '/api/driver/profile', { token: t, body: {
    name: 'ड्राइवर ' + phone.slice(-2), gender, experienceYears: 5, gearSkill: gear, languages: 'हिंदी', district, town, extraDistricts,
    outstationOk: true, dlNumber: 'RJ14 2011001' + phone.slice(-4), dlExpiry: '2032-01-01', aadhaarNumber: fakeAadhaar(aadhaarSeed),
  } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  for (const kind of ['kyc_dl_front', 'kyc_dl_back', 'kyc_aadhaar', 'kyc_selfie', 'kyc_pcc']) {
    r = await call('POST', '/api/driver/documents', { token: t, body: { kind, image: JPEG } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  r = await call('POST', '/api/driver/kyc/submit', { token: t });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const me = await call('GET', '/api/auth/me', { token: t });
  r = await call('POST', `/api/admin/drivers/${me.data.user.id}/kyc`, { token: admin, body: { decision: 'approve' } });
  assert.equal(r.status, 200);
  r = await call('POST', '/api/driver/online', { token: t, body: { online: true } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { token: t, id: me.data.user.id };
}

test('validators', () => {
  assert.equal(normalizePhone('+91 98290 12345'), '9829012345');
  assert.equal(normalizePhone('12345'), null);
  assert.equal(normalizeReg('rj 14 ca 1234'), 'RJ14CA1234');
  assert.equal(normalizeReg('22 BH 1234 AA'), '22BH1234AA');
  assert.equal(normalizeReg('hello'), null);
  assert.equal(normalizeDl('RJ14 20110012345'), 'RJ1420110012345');
  const a = fakeAadhaar('23456789012');
  assert.equal(normalizeAadhaar(a), a);
  // Changing one digit breaks the checksum.
  const wrong = a.slice(0, 11) + String((Number(a[11]) + 1) % 10);
  assert.equal(normalizeAadhaar(wrong), null);
});

test('pricing matches the plan', () => {
  const p = DEFAULT_PRICING;
  assert.equal(quote(p, { type: 'hourly', hours: 2, category: 'sedan' }).base, 249);
  const q4 = quote(p, { type: 'hourly', hours: 4, category: 'sedan', protection: true });
  assert.equal(q4.base, 449);
  assert.equal(q4.total, 449 + 29 + 19);
  assert.equal(q4.driverEarning, 359);
  assert.equal(quote(p, { type: 'day', hours: 8, category: 'sedan' }).base, 799);
  assert.equal(quote(p, { type: 'day', hours: 12, category: 'sedan' }).base, 1099);
  const out = quote(p, { type: 'outstation', days: 2, category: 'suv' });
  assert.equal(out.base, 2398);
  assert.equal(out.food, 600);
  assert.equal(quote(p, { type: 'hourly', hours: 4, category: 'luxury' }).base, Math.round(449 * 1.2));
  // 10:00 IST is day time; 21:00 IST for 2 hours crosses 22:00.
  assert.equal(isNightTrip('2026-12-11T04:30:00Z', 4), false);
  assert.equal(isNightTrip('2026-12-11T15:30:00Z', 2), true);
  assert.equal(isNightTrip('2026-12-11T12:30:00Z', 4), false); // 18:00–22:00 ends exactly at 22:00
  const started = new Date('2026-12-11T05:00:00Z');
  const ot = overtime(p, { type: 'hourly', hours: 4, started_at: started.toISOString(), commission_pct: 20, category: 'sedan' }, started.getTime() + (4 * 60 + 40) * 60000);
  assert.equal(ot.extraHours, 1);
  assert.equal(ot.extraCharge, 99);
  const none = overtime(p, { type: 'hourly', hours: 4, started_at: started.toISOString(), commission_pct: 20, category: 'sedan' }, started.getTime() + (4 * 60 + 10) * 60000);
  assert.equal(none.extraCharge, 0);
});

test('OTP login rules', async () => {
  let r = await call('POST', '/api/auth/otp/request', { body: { phone: '12345', role: 'customer' } });
  assert.equal(r.status, 400);
  r = await call('POST', '/api/auth/otp/request', { body: { phone: '8888888888', role: 'customer' } });
  assert.equal(r.status, 400, 'repeated-digit fake numbers are rejected');
  r = await call('POST', '/api/auth/otp/request', { body: { phone: '9829000001', role: 'admin' } });
  assert.equal(r.status, 403, 'only configured phones can be admin');
  r = await call('POST', '/api/auth/otp/request', { body: { phone: '9829000001', role: 'customer' } });
  assert.equal(r.status, 200);
  const wrong = r.data.devOtp === '111111' ? '222222' : '111111';
  r = await call('POST', '/api/auth/otp/verify', { body: { phone: '9829000001', role: 'customer', code: wrong } });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'otp_wrong');
  r = await call('GET', '/api/customer/vehicles');
  assert.equal(r.status, 401);
});

test('full trip: booking → accept → photos → OTP → end → ratings → coupon', async () => {
  const admin = await login(ADMIN, 'admin');
  const cust = await login('9829011111', 'customer', 'cust-device-0001');
  const drv = await approvedDriver('9829022222', admin, { aadhaarSeed: '23456789011' });
  const other = await approvedDriver('9829033333', admin, { aadhaarSeed: '34567890122' });
  const jhunjhunu = await approvedDriver('9829034343', admin, { aadhaarSeed: '34567890133', district: 'jhunjhunu', town: 'नवलगढ़' });
  const jhunjhunuAlsoSikar = await approvedDriver('9829035353', admin, { aadhaarSeed: '34567890144', district: 'jhunjhunu', town: 'नवलगढ़', extraDistricts: ['sikar'] });

  // Roles are separated
  assert.equal((await call('GET', '/api/admin/dashboard', { token: cust })).status, 403);
  assert.equal((await call('GET', '/api/driver/me', { token: cust })).status, 403);

  let r = await call('PUT', '/api/customer/profile', { token: cust, body: { name: 'राहुल', emergencyName: 'माँ', emergencyPhone: '9829099999' } });
  assert.equal(r.status, 200);
  r = await call('POST', '/api/customer/vehicles', { token: cust, body: { reg: 'RJ14 CA 4321', model: 'Baleno', gear: 'manual', category: 'hatchback' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const vehicleId = r.data.id;

  // Coupon + quote. A daytime start makes sure there is no night charge.
  const start = new Date(Date.now() + 86400000);
  start.setUTCHours(5, 0, 0, 0);
  const startAt = start.toISOString();
  await call('POST', '/api/admin/coupons', { token: admin, body: { code: 'WELCOME', percent: 50, maxDiscount: 150, firstRideOnly: true } });
  r = await call('POST', '/api/customer/quote', { token: cust, body: { type: 'hourly', hours: 4, vehicleId, protection: true, coupon: 'welcome', startAt } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.quote.discount, 150);
  assert.equal(r.data.quote.total, 449 + 29 + 19 - 150);

  // Night / outstation need a verified ID
  r = await call('POST', '/api/customer/bookings', { token: cust, body: { type: 'outstation', days: 1, vehicleId, district: 'sikar', town: 'सीकर शहर', pickupAddress: 'घर', destination: 'सालासर' } });
  assert.equal(r.status, 403);
  assert.equal(r.data.code, 'id_required');

  r = await call('POST', '/api/customer/bookings', { token: cust, body: { type: 'hourly', hours: 4, vehicleId, district: 'sikar', town: 'सीकर शहर', pickupAddress: 'पिपराली रोड', protection: true, coupon: 'WELCOME', startAt, paymentMethod: 'upi' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const bookingId = r.data.booking.id;
  assert.equal(r.data.booking.fare.total, 347);
  assert.equal(r.data.booking.otp, null, 'no OTP before a driver is assigned');

  // Same coupon cannot be used twice
  r = await call('POST', '/api/customer/quote', { token: cust, body: { type: 'hourly', hours: 2, vehicleId, coupon: 'WELCOME', startAt } });
  assert.ok(r.data.couponError);

  // Both drivers see the request; the first to accept wins
  // District matching: a Jhunjhunu driver does not see a Sikar booking unless they opted to serve Sikar
  r = await call('GET', '/api/driver/requests', { token: jhunjhunu.token });
  assert.ok(!r.data.requests.some((x) => x.id === bookingId));
  assert.equal((await call('POST', `/api/driver/requests/${bookingId}/accept`, { token: jhunjhunu.token })).status, 403);
  r = await call('GET', '/api/driver/requests', { token: jhunjhunuAlsoSikar.token });
  assert.ok(r.data.requests.some((x) => x.id === bookingId));
  // Unknown district / town is rejected
  r = await call('POST', '/api/customer/bookings', { token: cust, body: { type: 'hourly', hours: 2, vehicleId, district: 'kota', town: 'x', pickupAddress: 'a', startAt } });
  assert.equal(r.status, 400);

  r = await call('GET', '/api/driver/requests', { token: drv.token });
  assert.ok(r.data.requests.some((x) => x.id === bookingId));
  assert.equal(r.data.requests.find((x) => x.id === bookingId).earning, 359);
  r = await call('POST', `/api/driver/requests/${bookingId}/accept`, { token: drv.token });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call('POST', `/api/driver/requests/${bookingId}/accept`, { token: other.token });
  assert.equal(r.status, 409);

  // Customer now sees the driver + OTP; another customer cannot see this booking
  r = await call('GET', `/api/customer/bookings/${bookingId}`, { token: cust });
  const otp = r.data.booking.otp;
  assert.match(otp, /^\d{4}$/);
  assert.equal(r.data.booking.driver.id, drv.id);
  const stranger = await login('9829044444', 'customer', 'stranger-dev-01');
  assert.equal((await call('GET', `/api/customer/bookings/${bookingId}`, { token: stranger })).status, 404);

  // Trip steps are enforced in order
  r = await call('POST', `/api/driver/trips/${bookingId}/start`, { token: drv.token, body: { otp, selfie: JPEG } });
  assert.equal(r.status, 409);
  r = await call('POST', `/api/driver/trips/${bookingId}/arrived`, { token: drv.token });
  assert.equal(r.status, 200);
  r = await call('POST', `/api/driver/trips/${bookingId}/start`, { token: drv.token, body: { otp, selfie: JPEG } });
  assert.equal(r.data.code, 'photos_missing');
  for (const kind of ['front', 'back', 'left', 'right', 'odometer']) {
    r = await call('POST', `/api/driver/trips/${bookingId}/photos`, { token: drv.token, body: { phase: 'start', kind, image: JPEG } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  r = await call('POST', `/api/driver/trips/${bookingId}/start`, { token: drv.token, body: { otp: otp === '0000' ? '1111' : '0000', selfie: JPEG } });
  assert.equal(r.data.code, 'otp_wrong');
  r = await call('POST', `/api/driver/trips/${bookingId}/start`, { token: drv.token, body: { otp, selfie: JPEG } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.booking.status, 'started');

  // Live location + public share link
  r = await call('POST', '/api/driver/location', { token: drv.token, body: { lat: 26.85, lng: 75.8 } });
  assert.equal(r.status, 200);
  const share = (await call('GET', `/api/customer/bookings/${bookingId}`, { token: cust })).data.booking.shareToken;
  r = await call('GET', `/api/public/track/${share}`);
  assert.equal(r.data.status, 'started');
  assert.equal(r.data.location.lat, 26.85);
  assert.ok(!JSON.stringify(r.data).includes('9829'), 'public link must not expose phone numbers');

  // SOS reaches the admin
  r = await call('POST', `/api/trip/bookings/${bookingId}/sos`, { token: cust, body: { lat: 26.85, lng: 75.8 } });
  assert.equal(r.status, 200);
  assert.equal(r.data.emergencyContact.phone, '9829099999');
  r = await call('GET', '/api/admin/alerts', { token: admin });
  assert.ok(r.data.sos.some((s) => s.booking_id === bookingId && s.status === 'open'));

  // End trip
  for (const kind of ['front', 'back', 'left', 'right', 'odometer']) {
    await call('POST', `/api/driver/trips/${bookingId}/photos`, { token: drv.token, body: { phase: 'end', kind, image: JPEG } });
  }
  r = await call('POST', `/api/driver/trips/${bookingId}/end`, { token: drv.token, body: { paymentReceived: true } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.booking.status, 'completed');

  // Customer can see car photos of their trip (damage disputes); a stranger cannot
  const photoId = r.data.booking.photos[0].id;
  assert.equal((await fetch(`${base}/api/files/${photoId}`, { headers: { authorization: `Bearer ${cust}` } })).status, 200);
  assert.equal((await fetch(`${base}/api/files/${photoId}`, { headers: { authorization: `Bearer ${stranger}` } })).status, 403);

  // Ratings both ways → thank-you coupon for a good customer
  r = await call('POST', `/api/customer/bookings/${bookingId}/rate`, { token: cust, body: { rating: 5, tags: ['समय पर आए', 'hacker-tag'], favorite: true } });
  assert.equal(r.status, 200);
  r = await call('POST', `/api/customer/bookings/${bookingId}/rate`, { token: cust, body: { rating: 1 } });
  assert.equal(r.status, 409, 'rating only once');
  r = await call('POST', `/api/driver/trips/${bookingId}/rate`, { token: drv.token, body: { rating: 5, behaviour: 'good', paymentOnTime: true } });
  assert.equal(r.status, 200);
  assert.equal(r.data.customerRewarded, true);
  r = await call('GET', '/api/customer/coupons', { token: cust });
  assert.ok(r.data.coupons.some((c) => c.code.startsWith('THANKS')));
  r = await call('GET', '/api/customer/favorites', { token: cust });
  assert.equal(r.data.favorites[0].id, drv.id);

  // Driver earnings and platform dues
  r = await call('GET', '/api/driver/earnings', { token: drv.token });
  assert.equal(r.data.all.trips, 1);
  assert.equal(r.data.all.earning, 359);
  assert.equal(r.data.duesToPlatform, 347 - 359);
});

test('driver safety abort, suspicious report and blocking', async () => {
  const admin = await login(ADMIN, 'admin');
  const cust = await login('9829055555', 'customer', 'cust-device-0005');
  await call('PUT', '/api/customer/profile', { token: cust, body: { name: 'टेस्ट' } });
  const v = await call('POST', '/api/customer/vehicles', { token: cust, body: { reg: 'RJ14CB5555', model: 'Creta', gear: 'automatic', category: 'suv' } });
  const drv = await approvedDriver('9829066666', admin, { aadhaarSeed: '45678901233', gear: 'automatic' });
  const manualOnly = await approvedDriver('9829077777', admin, { aadhaarSeed: '56789012344', gear: 'manual' });

  let r = await call('POST', '/api/customer/bookings', { token: cust, body: { type: 'hourly', hours: 3, vehicleId: v.data.id, district: 'sikar', town: 'सीकर शहर', pickupAddress: 'स्टेशन रोड', startAt: new Date(Date.now() + 2 * 86400000 + 0).toISOString().slice(0, 11) + '06:00:00.000Z' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const id = r.data.booking.id;

  // A manual-only driver must not get an automatic car
  r = await call('GET', '/api/driver/requests', { token: manualOnly.token });
  assert.ok(!r.data.requests.some((x) => x.id === id));
  r = await call('POST', `/api/driver/requests/${id}/accept`, { token: manualOnly.token });
  assert.equal(r.status, 403);

  r = await call('POST', `/api/driver/requests/${id}/accept`, { token: drv.token });
  assert.equal(r.status, 200);
  r = await call('POST', `/api/driver/trips/${id}/abort-safety`, { token: drv.token, body: { category: 'suspicious_goods', description: 'डिक्की में संदिग्ध पैकेट', photo: JPEG } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await call('GET', '/api/admin/alerts', { token: admin });
  const rep = r.data.reports.find((x) => x.booking_id === id);
  assert.equal(rep.severity, 'high');
  assert.equal(rep.category, 'suspicious_goods');
  r = await call('GET', `/api/admin/bookings/${id}`, { token: admin });
  assert.equal(r.data.booking.status, 'aborted_safety');

  // Block + blacklist the customer: their session dies and they cannot sign up again from that phone/number
  const me = await call('GET', '/api/auth/me', { token: cust });
  r = await call('POST', `/api/admin/users/${me.data.user.id}/status`, { token: admin, body: { status: 'blocked', reason: 'स्मगलिंग की रिपोर्ट', blacklist: true } });
  assert.equal(r.status, 200);
  assert.equal((await call('GET', '/api/customer/vehicles', { token: cust })).status, 401);
  r = await call('POST', '/api/auth/otp/request', { body: { phone: '9829055555', role: 'customer' } });
  assert.equal(r.status, 403);
  r = await call('POST', '/api/auth/otp/request', { body: { phone: '9829055556', role: 'customer' }, device: 'cust-device-0005' });
  assert.equal(r.status, 403, 'same handset is blocked too');
  // Blacklisted vehicle cannot be re-added by someone else
  await call('POST', '/api/admin/blacklist', { token: admin, body: { kind: 'vehicle', value: 'RJ14CB5555', reason: 'जाँच' } });
  const c2 = await login('9829088888', 'customer', 'cust-device-0008');
  r = await call('POST', '/api/customer/vehicles', { token: c2, body: { reg: 'RJ 14 CB 5555', model: 'Creta', gear: 'automatic', category: 'suv' } });
  assert.equal(r.status, 403);
});

test('duplicate Aadhaar and invalid documents are rejected', async () => {
  const t1 = await login('9829012121', 'driver', 'drv-dup-0001');
  const aadhaar = fakeAadhaar('67890123455');
  const profile = { name: 'A', gender: 'male', experienceYears: 2, gearSkill: 'manual', district: 'sikar', town: 'फतेहपुर', dlNumber: 'RJ1420150012121', dlExpiry: '2031-01-01', aadhaarNumber: aadhaar };
  assert.equal((await call('PUT', '/api/driver/profile', { token: t1, body: profile })).status, 200);
  const t2 = await login('9829013131', 'driver', 'drv-dup-0002');
  const r = await call('PUT', '/api/driver/profile', { token: t2, body: { ...profile, dlNumber: 'RJ1420150013131' } });
  assert.equal(r.status, 409);
  // Expired licence
  const r2 = await call('PUT', '/api/driver/profile', { token: t2, body: { ...profile, dlNumber: 'RJ1420150013131', aadhaarNumber: fakeAadhaar('78901234566'), dlExpiry: '2020-01-01' } });
  assert.equal(r2.status, 400);
  // A text file pretending to be a photo
  const fake = 'data:image/jpeg;base64,' + Buffer.from('<script>alert(1)</script>'.repeat(10)).toString('base64');
  const r3 = await call('POST', '/api/driver/documents', { token: t1, body: { kind: 'kyc_pcc', image: fake } });
  assert.equal(r3.status, 400);
  // KYC cannot be submitted without all documents
  assert.equal((await call('POST', '/api/driver/kyc/submit', { token: t1 })).status, 400);
  // Not approved → cannot go online
  assert.equal((await call('POST', '/api/driver/online', { token: t1, body: { online: true } })).status, 403);
});
