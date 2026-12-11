import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

// Load .env from the project root if present (simple KEY=VALUE lines).
const envFile = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const cfg = loadConfig();
const app = createApp(cfg);
app.listen(cfg.port, () => {
  console.log(`DriveSaathi चल रहा है: http://localhost:${cfg.port}`);
  if (cfg.devOtp) console.log('⚠️  SMS_PROVIDER=dev — OTP स्क्रीन पर दिखेगा (सिर्फ़ टेस्टिंग के लिए)');
  console.log(`एडमिन लॉगिन नंबर: ${cfg.adminPhones.join(', ')}`);
});
