import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Sheet } from '../components/ui.jsx';

/** True only in the single-file offline demo (npm run build:demo). */
// eslint-disable-next-line no-undef
export const DEMO = typeof __DEMO__ !== 'undefined' && __DEMO__ === true;

export const HOME = { customer: '/c', driver: '/d', admin: '/admin' };

export const DEMO_ACCOUNTS = [
  { role: 'customer', phone: '8000000001', label: 'ग्राहक — राहुल', note: 'Baleno RJ23CA1234, ID वेरिफ़ाइड', icon: '🙋' },
  { role: 'driver', phone: '7000000001', label: 'ड्राइवर — रमेश यादव', note: 'Gold, सीकर शहर', icon: '🧑‍✈️' },
  { role: 'driver', phone: '7000000002', label: 'ड्राइवर — पूजा मीणा', note: 'महिला ड्राइवर, Silver', icon: '👩‍✈️' },
  { role: 'driver', phone: '7000000003', label: 'ड्राइवर — सुनील कुमार', note: 'मैनुअल, फतेहपुर', icon: '🧑‍✈️' },
  { role: 'admin', phone: '9999999999', label: 'मैनेजमेंट टीम', note: 'KYC, अलर्ट, बुकिंग, कीमतें', icon: '🛠️' },
];

/** Demo login without an OTP screen: the in-browser server's test mode hands back the code, which is used at once. */
export async function demoLogin(phone, role) {
  const r = await post('/auth/otp/request', { phone, role });
  return post('/auth/otp/verify', { phone, role, code: r.devOtp });
}

/** A sample "photo" so trips can be tried without a camera. */
export function demoPhoto(label) {
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 360;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 480, 360);
  grad.addColorStop(0, '#0f766e');
  grad.addColorStop(1, '#f59e0b');
  g.fillStyle = grad;
  g.fillRect(0, 0, 480, 360);
  g.fillStyle = '#fff';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.fillText('डेमो फ़ोटो', 240, 160);
  g.font = '26px sans-serif';
  g.fillText(label, 240, 210);
  g.fillText(new Date().toLocaleTimeString('hi-IN'), 240, 250);
  return c.toDataURL('image/jpeg', 0.7);
}

function useSwitch() {
  const { signIn, signOut, user } = useAuth();
  const nav = useNavigate();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  async function go(a) {
    setBusy(a.phone + a.role);
    setError(null);
    try {
      if (user) await signOut();
      const r = await demoLogin(a.phone, a.role);
      signIn(r.token, r.user);
      nav(HOME[a.role], { replace: true });
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(null);
    }
  }
  return { go, busy, error };
}

function AccountButtons({ onDone }) {
  const { user } = useAuth();
  const { go, busy, error } = useSwitch();
  return (
    <>
      {DEMO_ACCOUNTS.map((a) => {
        const current = user && user.phone === a.phone && user.role === a.role;
        return (
          <button key={a.phone + a.role} type="button" className={`card role-card demo-acc${current ? ' current' : ''}`} disabled={!!busy}
            onClick={async () => { if (await go(a)) onDone?.(); }}>
            <div className="ic">{a.icon}</div>
            <div className="grow" style={{ textAlign: 'left' }}>
              <b>{a.label}</b>{current && <span className="pill ok" style={{ marginLeft: 6 }}>अभी यही</span>}
              <div className="tiny muted">{a.phone} · {a.note}</div>
            </div>
            <span aria-hidden="true">{busy === a.phone + a.role ? '⏳' : '›'}</span>
          </button>
        );
      })}
      {error && <div className="error small">{error}</div>}
    </>
  );
}

export function DemoSteps() {
  return (
    <ol className="small" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
      <li><b>ग्राहक राहुल</b> बनकर बुकिंग करें (पता भरें → “ड्राइवर बुक करें”)।</li>
      <li>नीचे दाएँ <b>🧪 डेमो</b> बटन से <b>ड्राइवर रमेश</b> पर जाएँ → ऊपर “ऑनलाइन” करें → रिक्वेस्ट “स्वीकार करें”।</li>
      <li>“मैं पहुँच गया” → गाड़ी की फ़ोटो (कैमरा से या “डेमो फ़ोटो” बटन) → सेल्फ़ी → OTP डालें → ट्रिप शुरू।</li>
      <li>ट्रिप ख़त्म करें → फिर <b>ग्राहक</b> पर जाकर ड्राइवर को रेटिंग दें।</li>
      <li><b>मैनेजमेंट</b> में डैशबोर्ड, बुकिंग, फ़ोटो, अलर्ट, कूपन और कीमतें देखें।</li>
    </ol>
  );
}

/** Shown on the home page of the demo file. */
export function DemoGuide() {
  return (
    <div className="card demo-card">
      <h3 style={{ marginTop: 0 }}>🧪 डेमो / टेस्ट मोड</h3>
      <p className="small" style={{ marginTop: 0 }}>
        यह ऐप का डेमो है — कोई OTP नहीं, कोई असली पैसा या SMS नहीं। सारा डेटा सिर्फ़ इसी फ़ोन में रहता है।
        नीचे किसी भी अकाउंट पर टैप करके सीधे लॉगिन करें:
      </p>
      <AccountButtons />
      <h3>पूरी ट्रिप ऐसे चलाकर देखें</h3>
      <DemoSteps />
      <p className="tiny muted" style={{ marginBottom: 0 }}>पहली बुकिंग पर कूपन <b>WELCOME</b> (50%, ₹150 तक) लगाकर देखें। नक्शे के लिए इंटरनेट चालू रखें।</p>
    </div>
  );
}

/** Floating button on every screen: switch role, read the steps, or start over. */
export function DemoSwitcher() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="demo-fab" onClick={() => setOpen(true)} aria-label="डेमो मेन्यू">🧪 डेमो</button>
      {open && (
        <Sheet title="डेमो — अकाउंट बदलें" onClose={() => setOpen(false)}>
          <AccountButtons onDone={() => setOpen(false)} />
          <details style={{ margin: '10px 0' }}>
            <summary className="small"><b>ट्रिप कैसे चलाएँ?</b></summary>
            <DemoSteps />
          </details>
          {!window.__DEMO_PERSISTENT__ && <p className="tiny muted">इस ब्राउज़र में सेव करने की अनुमति नहीं है — पेज बंद करने पर डेमो डेटा मिट जाएगा।</p>}
          <button type="button" className="btn light block" onClick={() => {
            if (confirm('सारा डेमो डेटा (बुकिंग, फ़ोटो, बदलाव) मिटाकर शुरू से करें?')) window.__DEMO_RESET__?.();
          }}>↺ डेमो शुरू से करें</button>
        </Sheet>
      )}
    </>
  );
}
