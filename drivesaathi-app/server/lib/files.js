import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { bad } from './validate.js';

const MAX_BYTES = 4 * 1024 * 1024;

function sniffMime(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

/**
 * Stores a base64 / data-URL image. The real file type is checked from its bytes,
 * so a renamed script or PDF cannot be uploaded as a "photo".
 */
export function saveImage(db, cfg, { ownerId, kind, bookingId = null, data }) {
  if (typeof data !== 'string' || !data) throw bad('फ़ोटो नहीं मिली');
  const b64 = data.includes(',') ? data.slice(data.indexOf(',') + 1) : data;
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 100) throw bad('फ़ोटो सही नहीं है');
  if (buf.length > MAX_BYTES) throw bad('फ़ोटो बहुत बड़ी है (4 MB से कम रखें)');
  const mime = sniffMime(buf);
  if (!mime) throw bad('सिर्फ़ JPG, PNG या WEBP फ़ोटो चलेगी');
  const id = crypto.randomBytes(16).toString('hex');
  const dir = path.join(cfg.uploadDir, id.slice(0, 2));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, id);
  fs.writeFileSync(file, buf);
  db.prepare('INSERT INTO files (id, owner_id, kind, booking_id, path, mime, size) VALUES (?,?,?,?,?,?,?)')
    .run(id, ownerId, kind, bookingId, path.relative(cfg.uploadDir, file), mime, buf.length);
  return id;
}

/** Deletes the stored bytes but keeps the record (used for Aadhaar images after approval). */
export function purgeFile(db, cfg, id) {
  const f = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!f || !f.path) return;
  try { fs.unlinkSync(path.join(cfg.uploadDir, f.path)); } catch { /* already gone */ }
  db.prepare("UPDATE files SET path = NULL, deleted_at = datetime('now') WHERE id = ?").run(id);
}

export function filePath(cfg, f) {
  return f.path ? path.join(cfg.uploadDir, f.path) : null;
}

/** Latest non-deleted file of a kind for a user. */
export function latestFile(db, ownerId, kind, bookingId = null) {
  return bookingId == null
    ? db.prepare('SELECT * FROM files WHERE owner_id = ? AND kind = ? AND booking_id IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 1').get(ownerId, kind)
    : db.prepare('SELECT * FROM files WHERE owner_id = ? AND kind = ? AND booking_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(ownerId, kind, bookingId);
}
