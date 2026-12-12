// Offline demo: runs the real DriveSaathi API (server/ folder) inside the browser with SQLite-in-WebAssembly.
// Data stays on this phone only (IndexedDB). Used by `npm run build:demo` → one shareable HTML file.
import './shims/globals.js';
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import wasmBase64 from 'virtual:sqljs-wasm';
import { dispatch } from './shims/express.js';
import { files, fsEvents } from './shims/fs.js';
import { loadConfig } from '../../../server/config.js';
import { createApp } from '../../../server/app.js';
import { seed } from '../../../server/seedData.js';
import { demoFlags } from '../../../server/lib/bookings.js';

const IDB_NAME = 'drivesaathi-demo';
const STORE = 'kv';

function idbOpen() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbCall(db, mode, fn) {
  if (!db) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r?.result ?? null);
      t.onerror = () => resolve(null);
      t.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadSaved(idb) {
  const dbBytes = await idbCall(idb, 'readonly', (s) => s.get('db'));
  const keys = (await idbCall(idb, 'readonly', (s) => s.getAllKeys())) || [];
  for (const k of keys) {
    if (typeof k === 'string' && k.startsWith('f:')) {
      const v = await idbCall(idb, 'readonly', (s) => s.get(k));
      if (v) files.set(k.slice(2), new Uint8Array(v));
    }
  }
  return dbBytes ? new Uint8Array(dbBytes) : null;
}

export async function startDemo() {
  const wasmBinary = Uint8Array.from(atob(wasmBase64), (c) => c.charCodeAt(0));
  const SQL = await initSqlJs({ wasmBinary });
  const idb = await idbOpen();
  const saved = await loadSaved(idb);

  globalThis.__SQLJS = SQL;
  globalThis.__DEMO_DB_BYTES = saved;
  fsEvents.onWrite = (p, bytes) => { idbCall(idb, 'readwrite', (s) => s.put(bytes, 'f:' + p)); };
  fsEvents.onDelete = (p) => { idbCall(idb, 'readwrite', (s) => s.delete('f:' + p)); };

  const cfg = loadConfig({
    demoMode: true,
    isProd: false,
    dbPath: ':memory:',
    uploadDir: '/uploads',
    secret: 'drivesaathi-offline-demo',
    adminPhones: ['9999999999'],
    smsProvider: 'dev',
  });
  const app = createApp(cfg);
  demoFlags.showOtpToDriver = true;
  if (!saved) seed(app.locals.db, cfg, { demo: true, log: () => {} });

  // Save the database shortly after every request (the sweep can change data on reads too).
  let timer = null;
  const persist = () => {
    clearTimeout(timer);
    timer = null;
    idbCall(idb, 'readwrite', (s) => s.put(globalThis.__DEMO_DB.exportBytes(), 'db'));
  };
  const schedule = () => { if (!timer) timer = setTimeout(persist, 800); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) persist(); });
  if (!saved) persist();

  window.__DEMO_FETCH__ = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const r = await dispatch(app, { method: init.method || 'GET', url, headers: init.headers || {}, body: init.body });
    schedule();
    return new Response(r.body ?? null, { status: r.status, headers: r.headers });
  };

  window.__DEMO_RESET__ = async () => {
    clearTimeout(timer);
    timer = null;
    await idbCall(idb, 'readwrite', (s) => s.clear());
    try { localStorage.removeItem('ds_token'); } catch { /* ignore */ }
    location.hash = '#/';
    location.reload();
  };
  window.__DEMO_PERSISTENT__ = !!idb;
}
