import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { fetchImage } from '../api.js';

export const STATUS = {
  requested: ['ड्राइवर ढूँढ रहे हैं', 'warn'],
  assigned: ['ड्राइवर आ रहे हैं', 'brand'],
  arrived: ['ड्राइवर पहुँच गए', 'brand'],
  started: ['ट्रिप चल रही है', 'ok'],
  completed: ['पूरी हुई', 'ok'],
  cancelled: ['कैंसल', 'danger'],
  no_driver: ['ड्राइवर नहीं मिला', 'danger'],
  aborted_safety: ['सुरक्षा कारण से बंद', 'danger'],
};
export const TYPE = { hourly: 'घंटे वाली', day: 'पूरा दिन', outstation: 'आउटस्टेशन' };
export const GEAR = { manual: 'मैनुअल', automatic: 'ऑटोमैटिक', both: 'दोनों' };
export const CATEGORY = { hatchback: 'हैचबैक', sedan: 'सेडान', suv: 'SUV', luxury: 'लग्ज़री' };
export const LEVEL = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };
export const KYC = {
  incomplete: ['अधूरा', 'warn'], under_review: ['जाँच चल रही है', 'warn'], approved: ['अप्रूव्ड', 'ok'], rejected: ['रिजेक्ट', 'danger'],
};
export const REPORT_CATEGORY = {
  suspicious_goods: 'गाड़ी में संदिग्ध सामान', customer_behaviour: 'ग्राहक का बुरा बर्ताव', driver_behaviour: 'ड्राइवर का बुरा बर्ताव',
  rash_driving: 'तेज़/लापरवाह ड्राइविंग', forced_route: 'गलत रूट पर ज़बरदस्ती', vehicle_papers: 'गाड़ी के कागज़ात में गड़बड़',
  vehicle_damage: 'गाड़ी में नुक़सान', payment: 'पेमेंट की दिक़्क़त', suspicious_after_trip: 'ट्रिप के बाद संदिग्ध', other: 'अन्य',
};

export function StatusPill({ status }) {
  const [label, tone] = STATUS[status] || [status, ''];
  return <span className={`pill ${tone}`}>{label}</span>;
}

export const rupees = (n) => { const x = Number(n || 0); return (x < 0 ? '−₹' : '₹') + Math.abs(x).toLocaleString('en-IN'); };

export function fmtDate(iso, withTime = true) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('hi-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) });
}

export function durationText(b) {
  return b.type === 'outstation' ? `${b.days} दिन` : `${b.hours} घंटे`;
}

export function TopBar({ title, sub, right, back }) {
  return (
    <header className="topbar">
      {back && <button className="icon" onClick={back} aria-label="वापस">←</button>}
      <h1>{title}{sub && <span className="sub">{sub}</span>}</h1>
      {right}
    </header>
  );
}

export function TabBar({ items }) {
  return (
    <div className="tabbar">
      <nav>
        {items.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            <span className="ic" aria-hidden="true">{t.icon}</span>{t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function Spinner() { return <div className="spinner" role="status" aria-label="लोड हो रहा है" />; }

export function ErrorBox({ error }) {
  if (!error) return null;
  return <div className="error" role="alert">{typeof error === 'string' ? error : error.message}</div>;
}

export function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted tiny">{hint}</small>}
    </label>
  );
}

export function Seg({ value, onChange, options, wrap }) {
  return (
    <div className={`seg${wrap ? ' wrap' : ''}`} role="radiogroup">
      {options.map(([v, label]) => (
        <button type="button" key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row between"><h3>{title}</h3><button className="btn xs light" onClick={onClose}>बंद करें</button></div>
        {children}
      </div>
    </div>
  );
}

export function Toast({ msg, onDone }) {
  useEffect(() => {
    if (!msg) return undefined;
    const t = setTimeout(onDone, 3500);
    return () => clearTimeout(t);
  }, [msg, onDone]);
  if (!msg) return null;
  return <div className="toast" role="status">{msg}</div>;
}

export function Stars({ value, onChange }) {
  return (
    <div className="stars" role="radiogroup" aria-label="रेटिंग">
      {[1, 2, 3, 4, 5].map((n) => (
        <button type="button" key={n} className={n <= value ? 'on' : ''} aria-label={`${n} स्टार`} onClick={() => onChange(n)}>★</button>
      ))}
    </div>
  );
}

/** Image that needs the login token (KYC docs, trip photos, driver photo). */
export function AuthImage({ id, alt, className, onClick, fallback = null }) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url;
    let alive = true;
    if (!id) return undefined;
    fetchImage(id).then((u) => { url = u; if (alive) setSrc(u); }).catch(() => alive && setFailed(true));
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [id]);
  if (!id || failed) return fallback;
  if (!src) return <div className={className} style={{ background: 'var(--chip)' }} />;
  return <img src={src} alt={alt} className={className} onClick={() => onClick?.(src)} />;
}

export function Lightbox({ src, onClose }) {
  if (!src) return null;
  return <div className="lightbox" onClick={onClose}><img src={src} alt="" /></div>;
}

export function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('');
}

export function Empty({ icon = '📭', children }) {
  return <div className="center muted" style={{ padding: '30px 10px' }}><div style={{ fontSize: 38 }}>{icon}</div>{children}</div>;
}
