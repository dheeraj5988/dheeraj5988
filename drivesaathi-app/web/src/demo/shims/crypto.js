// Browser stand-in for the few node:crypto calls the server uses (all synchronous).
import { Buffer } from 'buffer';
import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha2';

const enc = new TextEncoder();
const toHex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');

function randomBytes(n) {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return Buffer.from(a);
}

function randomInt(min, max) {
  const range = max - min;
  const a = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / range) * range;
  do globalThis.crypto.getRandomValues(a); while (a[0] >= limit);
  return min + (a[0] % range);
}

function createHmac(alg, key) {
  if (alg !== 'sha256') throw new Error('only sha256');
  const parts = [];
  return {
    update(v) { parts.push(String(v)); return this; },
    digest(encoding) {
      const out = hmac(sha256, enc.encode(String(key)), enc.encode(parts.join('')));
      return encoding === 'hex' ? toHex(out) : Buffer.from(out);
    },
  };
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length');
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export { randomBytes, randomInt, createHmac, timingSafeEqual };
export default { randomBytes, randomInt, createHmac, timingSafeEqual };
