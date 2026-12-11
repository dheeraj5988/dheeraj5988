import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

/**
 * Reads configuration from environment variables (see .env.example).
 * Everything has a safe development default so `npm start` works out of the box.
 */
export function loadConfig(overrides = {}) {
  const env = process.env;
  const isProd = env.NODE_ENV === 'production';
  const cfg = {
    root,
    isProd,
    port: Number(env.PORT || 3000),
    dbPath: env.DB_PATH || path.join(root, 'data', 'drivesaathi.db'),
    uploadDir: env.UPLOAD_DIR || path.join(root, 'data', 'uploads'),
    webDist: path.join(root, 'web', 'dist'),
    // Secret used to hash OTPs, session tokens and Aadhaar numbers. MUST be set in production.
    secret: env.APP_SECRET || (isProd ? '' : 'dev-only-secret-change-me'),
    adminPhones: (env.ADMIN_PHONES || '9999999999').split(',').map((s) => s.trim()).filter(Boolean),
    cityName: env.CITY_NAME || 'सीकर, झुंझुनूं, चूरू और आसपास',
    supportPhone: env.SUPPORT_PHONE || '',
    // SMS provider for OTP: "dev" (OTP shown on screen + server log) or "msg91".
    smsProvider: env.SMS_PROVIDER || 'dev',
    msg91AuthKey: env.MSG91_AUTH_KEY || '',
    msg91TemplateId: env.MSG91_TEMPLATE_ID || '',
    allowDevOtpInProd: env.ALLOW_DEV_OTP === '1',
    ...overrides,
  };
  if (!cfg.secret) {
    throw new Error('APP_SECRET is required in production. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  }
  if (cfg.isProd && !env.ADMIN_PHONES && !overrides.adminPhones) {
    throw new Error('ADMIN_PHONES is required in production (comma-separated mobile numbers of the management team).');
  }
  if (cfg.isProd && cfg.smsProvider === 'dev' && !cfg.allowDevOtpInProd) {
    throw new Error('SMS_PROVIDER=dev shows OTPs on screen and is not allowed in production. Configure msg91, or set ALLOW_DEV_OTP=1 for a closed demo only.');
  }
  cfg.devOtp = cfg.smsProvider === 'dev';
  return cfg;
}

export function hmac(secret, value) {
  return crypto.createHmac('sha256', secret).update(String(value)).digest('hex');
}
