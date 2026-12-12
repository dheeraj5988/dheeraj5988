/**
 * Seeds launch data. Usage:
 *   npm run seed            → launch coupon WELCOME (first ride)
 *   npm run seed -- --demo  → also 3 demo drivers (already approved) + a demo customer, for trying the app
 */
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { seed } from './seedData.js';

const cfg = loadConfig();
const db = openDb(cfg.dbPath);
seed(db, cfg, { demo: process.argv.includes('--demo') });
db.close();
