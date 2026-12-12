import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAction } from '../hooks.js';
import { ErrorBox, Field, TopBar } from '../components/ui.jsx';
import { DEMO, DEMO_ACCOUNTS, demoLogin } from '../demo/DemoUI.jsx';

const TITLES = { customer: 'ग्राहक लॉगिन', driver: 'ड्राइवर लॉगिन / रजिस्ट्रेशन', admin: 'मैनेजमेंट लॉगिन' };
const HOME = { customer: '/c', driver: '/d', admin: '/admin' };

export default function Login() {
  const [params] = useSearchParams();
  const role = ['customer', 'driver', 'admin'].includes(params.get('role')) ? params.get('role') : 'customer';
  const { user, signIn, notice, setNotice } = useAuth();
  const nav = useNavigate();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [devOtp, setDevOtp] = useState(null);
  const [agree, setAgree] = useState(false);
  const { busy, error, run } = useAction();

  if (user) return <Navigate to={HOME[user.role]} replace />;

  async function requestOtp(e) {
    e.preventDefault();
    setNotice(null);
    if (DEMO) {
      const r = await run(() => demoLogin(phone, role));
      if (r) { signIn(r.token, r.user); nav(HOME[role], { replace: true }); }
      return;
    }
    const r = await run(() => post('/auth/otp/request', { phone, role }));
    if (r) { setSent(true); setDevOtp(r.devOtp || null); setCode(''); }
  }
  async function verify(e) {
    e.preventDefault();
    const r = await run(() => post('/auth/otp/verify', { phone, role, code }));
    if (r) { signIn(r.token, r.user); nav(HOME[role], { replace: true }); }
  }

  return (
    <div className="shell">
      <TopBar title={TITLES[role]} back={() => nav('/')} />
      <main className="content">
        {notice && <div className="notice">{notice}</div>}
        {!sent ? (
          <form onSubmit={requestOtp} className="card">
            <h2>अपना मोबाइल नंबर डालें</h2>
            {DEMO ? (
              <div className="notice small">
                डेमो मोड: OTP नहीं लगेगा। कोई भी नंबर डालें, या ये तैयार नंबर:{' '}
                {DEMO_ACCOUNTS.filter((a) => a.role === role).map((a, i) => (
                  <span key={a.phone}>{i > 0 && ', '}<button type="button" className="linkish" onClick={() => setPhone(a.phone)}>{a.phone}</button></span>
                ))}
              </div>
            ) : <p className="small muted">इस नंबर पर OTP आएगा।</p>}
            <Field label="मोबाइल नंबर">
              <div className="row">
                <span className="pill" style={{ padding: '10px 10px', borderRadius: 10 }}>+91</span>
                <input className="input" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} placeholder="98XXXXXXXX" autoFocus />
              </div>
            </Field>
            {role !== 'admin' && (
              <label className="check small">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>
                  मैं नियम व शर्तें मानता/मानती हूँ। {role === 'customer'
                    ? 'गाड़ी में रखे सामान की ज़िम्मेदारी मेरी है; ग़ैर-क़ानूनी सामान मिलने पर ड्राइवर ट्रिप छोड़ सकता है और कंपनी पुलिस का पूरा सहयोग करेगी।'
                    : 'मैं ग़लत जानकारी नहीं दूँगा/दूँगी; संदिग्ध गतिविधि दिखने पर रिपोर्ट करूँगा/करूँगी।'}
                </span>
              </label>
            )}
            <ErrorBox error={error} />
            <button className="btn block" disabled={busy || phone.length !== 10 || (role !== 'admin' && !agree)}>{busy ? (DEMO ? 'लॉगिन हो रहा है…' : 'भेज रहे हैं…') : (DEMO ? 'लॉगिन करें' : 'OTP भेजें')}</button>
          </form>
        ) : (
          <form onSubmit={verify} className="card">
            <h2>OTP डालें</h2>
            <p className="small muted">+91 {phone} पर भेजा गया 6 अंकों का OTP। <button type="button" className="btn xs light" onClick={() => setSent(false)}>नंबर बदलें</button></p>
            {devOtp && <div className="notice">टेस्ट मोड: आपका OTP <b>{devOtp}</b> है (असली लॉन्च में यह SMS से आएगा)</div>}
            <Field label="OTP">
              <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} style={{ fontSize: 22, letterSpacing: 6, textAlign: 'center' }} autoFocus />
            </Field>
            <ErrorBox error={error} />
            <button className="btn block" disabled={busy || code.length !== 6}>{busy ? 'जाँच रहे हैं…' : 'लॉगिन करें'}</button>
            <button type="button" className="btn ghost block" style={{ marginTop: 8 }} disabled={busy} onClick={requestOtp}>OTP दोबारा भेजें</button>
          </form>
        )}
        <p className="center small">
          {role !== 'customer' && <Link to="/login?role=customer">ग्राहक लॉगिन</Link>}
          {role !== 'customer' && role !== 'driver' && ' · '}
          {role !== 'driver' && <Link to="/login?role=driver">ड्राइवर लॉगिन</Link>}
        </p>
      </main>
    </div>
  );
}
