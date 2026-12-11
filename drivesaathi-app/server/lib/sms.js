/**
 * Sends OTP SMS. In "dev" mode nothing is sent: the OTP is logged and returned to the
 * screen so the app can be tried without an SMS account. In production configure MSG91
 * (DLT-approved template with an ##OTP## variable) or add another provider here.
 */
export async function sendOtpSms(cfg, phone, code) {
  if (cfg.smsProvider === 'dev') {
    console.log(`[dev-otp] ${phone}: ${code}`);
    return;
  }
  if (cfg.smsProvider === 'msg91') {
    const res = await fetch('https://control.msg91.com/api/v5/otp?' + new URLSearchParams({
      template_id: cfg.msg91TemplateId, mobile: '91' + phone, otp: code,
    }), { method: 'POST', headers: { authkey: cfg.msg91AuthKey } });
    if (!res.ok) throw new Error(`MSG91 error ${res.status}`);
    return;
  }
  throw new Error(`Unknown SMS_PROVIDER: ${cfg.smsProvider}`);
}
