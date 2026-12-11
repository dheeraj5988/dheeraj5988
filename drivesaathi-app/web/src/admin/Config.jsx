import { useEffect, useState } from 'react';
import { get, post, put, del } from '../api.js';
import { usePoll, useAction } from '../hooks.js';
import { ErrorBox, Field, Spinner, fmtDate, rupees } from '../components/ui.jsx';

const sqlDate = (s) => (s ? fmtDate(s.includes('T') ? s : s.replace(' ', 'T') + 'Z') : '');

export function Coupons() {
  const { data, reload } = usePoll(() => get('/admin/coupons'));
  const empty = { code: '', description: '', percent: '', flat: '', maxDiscount: '', minAmount: '', usageLimit: '', expiresAt: '', firstRideOnly: false };
  const [f, setF] = useState(empty);
  const { busy, error, run } = useAction();
  if (!data) return <Spinner />;
  const num = (v) => (v === '' ? undefined : Number(v));
  return (
    <>
      <h1>कूपन</h1>
      <div className="card">
        <h3>नया कूपन</h3>
        <div className="filters">
          <input className="input" placeholder="कोड (जैसे KHATU50)" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
          <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="विवरण (ग्राहक को दिखेगा)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </div>
        <div className="filters">
          <input className="input" type="number" placeholder="% छूट" value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} />
          <input className="input" type="number" placeholder="या ₹ फ़्लैट छूट" value={f.flat} onChange={(e) => setF({ ...f, flat: e.target.value })} />
          <input className="input" type="number" placeholder="अधिकतम छूट ₹" value={f.maxDiscount} onChange={(e) => setF({ ...f, maxDiscount: e.target.value })} />
          <input className="input" type="number" placeholder="न्यूनतम बुकिंग ₹" value={f.minAmount} onChange={(e) => setF({ ...f, minAmount: e.target.value })} />
          <input className="input" type="number" placeholder="कुल कितनी बार" value={f.usageLimit} onChange={(e) => setF({ ...f, usageLimit: e.target.value })} />
          <label className="small">आख़िरी तारीख़ <input className="input" type="date" value={f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} /></label>
          <label className="check small"><input type="checkbox" checked={f.firstRideOnly} onChange={(e) => setF({ ...f, firstRideOnly: e.target.checked })} />सिर्फ़ पहली बुकिंग</label>
        </div>
        <ErrorBox error={error} />
        <button className="btn sm" disabled={busy || !f.code} onClick={async () => {
          const body = { ...f, percent: num(f.percent), flat: num(f.flat), maxDiscount: num(f.maxDiscount), minAmount: num(f.minAmount), usageLimit: num(f.usageLimit),
            expiresAt: f.expiresAt ? new Date(f.expiresAt + 'T23:59:59+05:30').toISOString() : undefined };
          if (await run(() => post('/admin/coupons', body))) { setF(empty); reload(); }
        }}>कूपन बनाएँ</button>
        <p className="tiny muted">हर कूपन एक ग्राहक और एक फ़ोन पर सिर्फ़ एक बार चलता है (धोखाधड़ी से बचाव)।</p>
      </div>
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>कोड</th><th>छूट</th><th>शर्तें</th><th>इस्तेमाल</th><th>आख़िरी तारीख़</th><th></th></tr></thead>
          <tbody>
            {data.coupons.map((c) => (
              <tr key={c.code}>
                <td><b>{c.code}</b><div className="tiny muted">{c.description}</div></td>
                <td>{c.percent ? `${c.percent}%` : ''}{c.flat ? ` ${rupees(c.flat)}` : ''}{c.max_discount ? ` (अधिकतम ${rupees(c.max_discount)})` : ''}</td>
                <td className="small">{c.first_ride_only ? 'पहली बुकिंग · ' : ''}{c.min_amount ? `न्यूनतम ${rupees(c.min_amount)}` : ''}</td>
                <td>{c.used_count}{c.usage_limit ? ` / ${c.usage_limit}` : ''}</td>
                <td>{c.expires_at ? fmtDate(c.expires_at, false) : '—'}</td>
                <td><button className={`btn xs ${c.active ? 'light' : ''}`} onClick={() => post(`/admin/coupons/${c.code}/toggle`).then(reload)}>{c.active ? 'बंद करें' : 'चालू करें'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">ग्राहकों को अपने-आप दिए गए “धन्यवाद” कूपन: {data.personalIssued.n} (इस्तेमाल हुए: {data.personalIssued.used || 0})</p>
    </>
  );
}

export function Blacklist() {
  const { data, reload } = usePoll(() => get('/admin/blacklist'));
  const [kind, setKind] = useState('phone');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  const KIND = { phone: 'मोबाइल नंबर', device: 'डिवाइस ID', aadhaar: 'आधार नंबर', vehicle: 'गाड़ी नंबर' };
  if (!data) return <Spinner />;
  return (
    <>
      <h1>ब्लैकलिस्ट</h1>
      <p className="small muted">ब्लैकलिस्ट में डाला गया नंबर/फ़ोन/आधार/गाड़ी दोबारा रजिस्टर या बुक नहीं हो सकती। आधार का सिर्फ़ गुप्त हैश सेव होता है।</p>
      <div className="card">
        <div className="filters">
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input className="input" placeholder={KIND[kind]} value={value} onChange={(e) => setValue(e.target.value)} />
          <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="कारण" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className="btn sm danger" disabled={busy || !value || !reason} onClick={async () => { if (await run(() => post('/admin/blacklist', { kind, value, reason }))) { setValue(''); setReason(''); reload(); } }}>जोड़ें</button>
        </div>
        <ErrorBox error={error} />
      </div>
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>प्रकार</th><th>वैल्यू</th><th>कारण</th><th>कब</th><th></th></tr></thead>
          <tbody>
            {data.items.map((b) => (
              <tr key={b.id}><td>{KIND[b.kind]}</td><td>{b.value}</td><td>{b.reason}</td><td>{sqlDate(b.created_at)}</td>
                <td><button className="btn xs light" onClick={() => { if (confirm('ब्लैकलिस्ट से हटाएँ?')) del(`/admin/blacklist/${b.id}`).then(reload); }}>हटाएँ</button></td></tr>
            ))}
            {data.items.length === 0 && <tr><td colSpan={5} className="center muted">ख़ाली</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Settings() {
  const { data } = usePoll(() => get('/admin/settings'));
  const [p, setP] = useState(null);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => { if (data && !p) setP(data.pricing); }, [data, p]);
  if (!p) return <Spinner />;
  const n = (path) => ({
    value: path.reduce((o, k) => o[k], p),
    onChange: (e) => {
      const v = e.target.value === '' ? '' : Number(e.target.value);
      setP((cur) => {
        const next = structuredClone(cur);
        let o = next;
        path.slice(0, -1).forEach((k) => { o = o[k]; });
        o[path[path.length - 1]] = v;
        return next;
      });
      setSaved(false);
    },
    type: 'number', className: 'input',
  });
  const hourly = (h) => {
    const x = p.hourly;
    if (h <= 2) return x.base2h;
    if (h <= 4) return x.base2h + (h - 2) * x.rate2to4;
    if (h <= 8) return x.base2h + 2 * x.rate2to4 + (h - 4) * x.rate4to8;
    return x.base2h + 2 * x.rate2to4 + 4 * x.rate4to8 + (h - 8) * x.rate8plus;
  };
  return (
    <>
      <h1>कीमतें और सेटिंग</h1>
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h3>घंटे वाली बुकिंग</h3>
          <Field label="2 घंटे की कीमत ₹"><input {...n(['hourly', 'base2h'])} /></Field>
          <Field label="2 से 4 घंटे: हर घंटे ₹"><input {...n(['hourly', 'rate2to4'])} /></Field>
          <Field label="4 से 8 घंटे: हर घंटे ₹"><input {...n(['hourly', 'rate4to8'])} /></Field>
          <Field label="8 घंटे के बाद: हर घंटे ₹"><input {...n(['hourly', 'rate8plus'])} /></Field>
          <Field label="तय समय से ज़्यादा: हर घंटे ₹"><input {...n(['extraHourRate'])} /></Field>
          <p className="small muted">झलक: 2 घं {rupees(Math.round(hourly(2)))} · 4 घं {rupees(Math.round(hourly(4)))} · 8 घं {rupees(Math.round(hourly(8)))} · 12 घं {rupees(Math.round(hourly(12)))}</p>
        </div>
        <div className="card">
          <h3>बाक़ी चार्ज</h3>
          <Field label="कंपनी कमीशन %"><input {...n(['commissionPct'])} /></Field>
          <Field label="बुकिंग फ़ीस ₹"><input {...n(['bookingFee'])} /></Field>
          <Field label="रात का चार्ज ₹ (पूरा ड्राइवर को)"><input {...n(['nightCharge'])} /></Field>
          <Field label="ट्रिप प्रोटेक्शन ₹"><input {...n(['protectionFee'])} /></Field>
          <Field label="लग्ज़री गाड़ी गुणक (जैसे 1.2)"><input {...n(['luxuryMultiplier'])} step="0.05" /></Field>
          <Field label="आउटस्टेशन प्रति दिन ₹"><input {...n(['outstation', 'perDay'])} /></Field>
          <Field label="आउटस्टेशन खाना प्रति दिन ₹"><input {...n(['outstation', 'foodPerDay'])} /></Field>
          <Field label="मंथली प्लेसमेंट फ़ीस ₹"><input {...n(['placementFee'])} /></Field>
          <Field label="ड्राइवर न मिलने पर कितने मिनट बाद बुकिंग बंद"><input {...n(['requestTimeoutMinutes'])} /></Field>
        </div>
      </div>
      <ErrorBox error={error} />
      {saved && <div className="success">सेव हो गया। नई बुकिंग पर नई कीमतें लगेंगी।</div>}
      <button className="btn" disabled={busy} onClick={async () => { const r = await run(() => put('/admin/settings', { pricing: p })); if (r) { setP(r.pricing); setSaved(true); } }}>सेव करें</button>
    </>
  );
}

export function Audit() {
  const { data } = usePoll(() => get('/admin/audit'));
  if (!data) return <Spinner />;
  return (
    <>
      <h1>एक्टिविटी लॉग</h1>
      <p className="small muted">मैनेजमेंट टीम के हर ज़रूरी काम का रिकॉर्ड (कौन, कब, क्या)।</p>
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>कब</th><th>कौन</th><th>काम</th><th>किस पर</th><th>विवरण</th></tr></thead>
          <tbody>{data.items.map((a) => <tr key={a.id}><td>{sqlDate(a.created_at)}</td><td>{a.admin_name || a.admin_id}</td><td>{a.action}</td><td>{a.target}</td><td className="tiny">{a.details}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}
