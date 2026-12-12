// In-memory file store (uploaded photos) for the browser build. boot.js persists it to IndexedDB.
import { Buffer } from 'buffer';

export const files = new Map();
export const fsEvents = { onWrite: null, onDelete: null };

function existsSync(p) { return files.has(p); }
function mkdirSync() {}
function writeFileSync(p, data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  files.set(p, bytes);
  fsEvents.onWrite?.(p, bytes);
}
function readFileSync(p, encoding) {
  if (!files.has(p)) { const e = new Error(`ENOENT: ${p}`); e.code = 'ENOENT'; throw e; }
  const b = Buffer.from(files.get(p));
  return encoding ? b.toString(encoding) : b;
}
function unlinkSync(p) {
  if (!files.delete(p)) { const e = new Error(`ENOENT: ${p}`); e.code = 'ENOENT'; throw e; }
  fsEvents.onDelete?.(p);
}

const fs = { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync };
export { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync };
export default fs;
