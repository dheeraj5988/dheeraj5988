/** Error carrying an HTTP status and a Hindi message safe to show to the user. */
export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const bad = (msg, code) => new HttpError(400, msg, code);
export const forbidden = (msg = 'आपको यह करने की अनुमति नहीं है', code) => new HttpError(403, msg, code);
export const notFound = (msg = 'नहीं मिला') => new HttpError(404, msg);
export const conflict = (msg, code) => new HttpError(409, msg, code);

/** Indian mobile numbers: 10 digits starting with 6-9. Accepts +91 / 0 prefixes. */
export function normalizePhone(input) {
  const digits = String(input ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2)
    : digits.length === 11 && digits.startsWith('0') ? digits.slice(1)
    : digits;
  if (!/^[6-9]\d{9}$/.test(ten)) return null;
  // Reject obviously fake numbers such as 9999999999 patterns are allowed for admin config only.
  return ten;
}

export function isObviouslyFakePhone(phone) {
  return /^(\d)\1{9}$/.test(phone) || phone === '9876543210' || phone === '1234567890';
}

// Verhoeff checksum tables — every real Aadhaar number passes this check.
const D = [
  [0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],
  [4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],
  [8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0],
];
const P = [
  [0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],
  [9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8],
];

export function verhoeffValid(num) {
  let c = 0;
  const digits = String(num).split('').reverse().map(Number);
  for (let i = 0; i < digits.length; i++) c = D[c][P[i % 8][digits[i]]];
  return c === 0;
}

export function normalizeAadhaar(input) {
  const n = String(input ?? '').replace(/\s|-/g, '');
  if (!/^[2-9]\d{11}$/.test(n) || !verhoeffValid(n)) return null;
  return n;
}

/** Indian driving licence numbers, e.g. "RJ14 20110012345" → "RJ1420110012345". */
export function normalizeDl(input) {
  const n = String(input ?? '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]{2}\d{2}[0-9A-Z]{9,12}$/.test(n)) return null;
  return n;
}

/** Vehicle registration, e.g. "RJ 14 CA 1234" or Bharat series "22 BH 1234 AA". */
export function normalizeReg(input) {
  const n = String(input ?? '').toUpperCase().replace(/[\s-]/g, '');
  if (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(n) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(n)) return n;
  return null;
}

export function str(v, { max = 200, required = false, field = 'जानकारी' } = {}) {
  const s = String(v ?? '').trim();
  if (required && !s) throw bad(`${field} भरना ज़रूरी है`);
  if (s.length > max) throw bad(`${field} बहुत लंबी है (अधिकतम ${max} अक्षर)`);
  return s || null;
}

export function int(v, { min, max, field = 'संख्या', required = true } = {}) {
  if ((v === undefined || v === null || v === '') && !required) return null;
  const n = Number(v);
  if (!Number.isInteger(n)) throw bad(`${field} सही नहीं है`);
  if (min !== undefined && n < min) throw bad(`${field} कम से कम ${min} होना चाहिए`);
  if (max !== undefined && n > max) throw bad(`${field} ज़्यादा से ज़्यादा ${max} हो सकता है`);
  return n;
}

export function oneOf(v, list, field = 'विकल्प') {
  if (!list.includes(v)) throw bad(`${field} सही नहीं है`);
  return v;
}

export function coord(lat, lng) {
  const a = Number(lat), b = Number(lng);
  if (lat == null || lng == null || lat === '' || lng === '') return [null, null];
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return [null, null];
  return [a, b];
}

export const bool = (v) => v === true || v === 1 || v === '1' || v === 'true';

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371, toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const nowIso = () => new Date().toISOString();

const IST_MS = 5.5 * 3600 * 1000;
/** Midnight of the current day in India (the business runs on IST, the server may not). */
export function istDayStart(d = new Date()) {
  const t = new Date(d.getTime() + IST_MS);
  t.setUTCHours(0, 0, 0, 0);
  return new Date(t.getTime() - IST_MS);
}
/** Monday 00:00 IST of the current week. */
export function istWeekStart(d = new Date()) {
  const day = istDayStart(d);
  const weekday = new Date(day.getTime() + IST_MS).getUTCDay();
  return new Date(day.getTime() - ((weekday + 6) % 7) * 86400000);
}
