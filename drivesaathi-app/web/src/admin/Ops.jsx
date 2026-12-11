import { useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../api.js';
import { usePoll, useAction } from '../hooks.js';
import { AuthImage, ErrorBox, Lightbox, REPORT_CATEGORY, Spinner, fmtDate, rupees } from '../components/ui.jsx';

const sqlDate = (s) => (s ? fmtDate(s.includes('T') ? s : s.replace(' ', 'T') + 'Z') : '');
const mapLink = (lat, lng) => (lat != null ? <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noopener">📍 नक्शे पर देखें</a> : <span className="muted">लोकेशन नहीं</span>);

function ResolveRow({ onSubmit, label = 'बंद करें', needNote = true }) {
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  return (
    <div className="filters" style={{ marginTop: 6, marginBottom: 0 }}>
      <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="क्या कार्रवाई की? (नोट)" value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn xs" disabled={busy || (needNote && !note)} onClick={() => run(() => onSubmit(note))}>{label}</button>
      {error && <span className="error tiny">{error}</span>}
    </div>
  );
}

export function Alerts({ onChange }) {
  const { data, reload } = usePoll(() => get('/admin/alerts'), 10000);
  const [lightbox, setLightbox] = useState(null);
  const done = () => { reload(); onChange?.(); };
  if (!data) return <Spinner />;
  const openSos = data.sos.filter((s) => s.status === 'open');
  return (
    <>
      <h1>अलर्ट</h1>
      <h3>🆘 SOS ({openSos.length} खुले)</h3>
      {data.sos.length === 0 && <p className="small muted">कोई SOS नहीं।</p>}
      {data.sos.map((s) => (
        <div key={s.id} className={`card ${s.status === 'open' ? 'danger' : ''}`}>
          <div className="row between wrap">
            <b>{s.role === 'driver' ? 'ड्राइवर' : 'ग्राहक'}: {s.name} · <a href={`tel:${s.phone}`}>{s.phone}</a></b>
            <span className="small">{sqlDate(s.created_at)} · {s.booking_id && <Link to={`/admin/bookings/${s.booking_id}`}>बुकिंग #{s.booking_id}</Link>}</span>
          </div>
          <div className="small">{mapLink(s.lat, s.lng)} {s.emergency_phone && <> · इमरजेंसी: {s.emergency_name} <a href={`tel:${s.emergency_phone}`}>{s.emergency_phone}</a></>}</div>
          {s.status === 'open'
            ? <ResolveRow onSubmit={(note) => post(`/admin/sos/${s.id}/resolve`, { note }).then(done)} label="हल हुआ" />
            : <div className="tiny muted">हल: {s.admin_note}</div>}
        </div>
      ))}

      <h3 style={{ marginTop: 24 }}>🚩 रिपोर्ट / शिकायतें</h3>
      {data.reports.length === 0 && <p className="small muted">कोई रिपोर्ट नहीं।</p>}
      {data.reports.map((r) => (
        <div key={r.id} className={`card ${r.status !== 'closed' && r.severity === 'high' ? 'danger' : r.status !== 'closed' ? 'warn' : ''}`}>
          <div className="row between wrap">
            <b>{REPORT_CATEGORY[r.category] || r.category} {r.severity === 'high' && <span className="pill danger">गंभीर</span>}</b>
            <span className="small">{sqlDate(r.created_at)} · {r.booking_id && <Link to={`/admin/bookings/${r.booking_id}`}>बुकिंग #{r.booking_id}</Link>} · {r.status}</span>
          </div>
          <div className="small">{r.reporter_role === 'driver' ? 'ड्राइवर' : 'ग्राहक'} {r.reporter_name} (<a href={`tel:${r.reporter_phone}`}>{r.reporter_phone}</a>): {r.description || '—'}</div>
          <div className="small">{mapLink(r.lat, r.lng)}</div>
          {r.photo_id && <div style={{ width: 120, marginTop: 6 }} className="doc-grid"><AuthImage id={r.photo_id} alt="" onClick={setLightbox} /></div>}
          {r.category === 'suspicious_goods' && r.status !== 'closed' && (
            <div className="notice small">संदिग्ध सामान: ग्राहक का अकाउंट तुरंत रोकें, ड्राइवर से बात करें और ज़रूरत हो तो नज़दीकी थाने/112 को सूचना दें।</div>
          )}
          {r.admin_note && <div className="tiny muted">नोट: {r.admin_note}</div>}
          {r.status !== 'closed' && (
            <div className="row wrap" style={{ marginTop: 6 }}>
              {r.status === 'open' && <button className="btn xs light" onClick={() => post(`/admin/reports/${r.id}/status`, { status: 'reviewing' }).then(done)}>जाँच शुरू</button>}
              <div className="grow"><ResolveRow onSubmit={(note) => post(`/admin/reports/${r.id}/status`, { status: 'closed', note }).then(done)} /></div>
            </div>
          )}
        </div>
      ))}

      <h3 style={{ marginTop: 24 }}>⚙️ अपने-आप पकड़े गए मामले</h3>
      {data.flags.length === 0 && <p className="small muted">कोई नहीं।</p>}
      {data.flags.map((f) => (
        <div key={f.id} className={`card ${f.status === 'open' ? (f.severity === 'high' ? 'danger' : 'warn') : ''}`}>
          <div className="small">{f.message}</div>
          <div className="tiny muted">
            {sqlDate(f.created_at)} {f.booking_id && <>· <Link to={`/admin/bookings/${f.booking_id}`}>बुकिंग #{f.booking_id}</Link></>}
            {f.user_id && <> · <Link to={`/admin/${f.user_role === 'driver' ? 'drivers' : 'customers'}/${f.user_id}`}>{f.user_name || f.user_phone}</Link></>}
          </div>
          {f.status === 'open' ? <ResolveRow onSubmit={(note) => post(`/admin/flags/${f.id}/resolve`, { note }).then(done)} needNote={false} label="देख लिया" /> : f.admin_note && <div className="tiny muted">नोट: {f.admin_note}</div>}
        </div>
      ))}
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
    </>
  );
}

function CallForm({ bookingId, userId, onDone }) {
  const [outcome, setOutcome] = useState('');
  const [sendCoupon, setSendCoupon] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <div className="filters" style={{ marginBottom: 0, marginTop: 6 }}>
      <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="कॉल का नतीजा" value={outcome} onChange={(e) => setOutcome(e.target.value)} />
      <label className="check small"><input type="checkbox" checked={sendCoupon} onChange={(e) => setSendCoupon(e.target.checked)} />10% कूपन दें</label>
      <button className="btn xs" disabled={busy || !outcome} onClick={async () => { if (await run(() => post('/admin/calls', { bookingId, userId, outcome, sendCoupon }))) onDone(); }}>सेव</button>
      {error && <span className="error tiny">{error}</span>}
    </div>
  );
}

export function Calls() {
  const { data, reload } = usePoll(() => get('/admin/calls'));
  if (!data) return <Spinner />;
  return (
    <>
      <h1>फ़ीडबैक कॉल</h1>
      <p className="small muted">ख़राब रेटिंग वाली हर ट्रिप पर 24 घंटे में कॉल करें, हर 10वीं ट्रिप पर क्वालिटी कॉल, और 20 दिन से बुकिंग न करने वाले ग्राहकों को ऑफ़र के साथ कॉल।</p>
      <h3>⚠️ ख़राब रेटिंग ({data.lowRated.length})</h3>
      {data.lowRated.map((r) => (
        <div key={`${r.booking_id}-${r.from_role}`} className="card warn">
          <div className="small"><Link to={`/admin/bookings/${r.booking_id}`}>#{r.booking_id}</Link> · {r.from_role === 'customer' ? 'ग्राहक ने ड्राइवर को' : 'ड्राइवर ने ग्राहक को'} {r.rating}⭐ {r.comment && `— "${r.comment}"`}</div>
          <div className="small">ग्राहक {r.cname} <a href={`tel:${r.cphone}`}>{r.cphone}</a> · ड्राइवर {r.dname} <a href={`tel:${r.dphone}`}>{r.dphone}</a></div>
          <CallForm bookingId={r.booking_id} onDone={reload} />
        </div>
      ))}
      <h3>📞 क्वालिटी कॉल ({data.sample.length})</h3>
      {data.sample.map((r) => (
        <div key={r.booking_id} className="card">
          <div className="small"><Link to={`/admin/bookings/${r.booking_id}`}>#{r.booking_id}</Link> · ग्राहक {r.cname} <a href={`tel:${r.cphone}`}>{r.cphone}</a> · ड्राइवर {r.dname}</div>
          <CallForm bookingId={r.booking_id} onDone={reload} />
        </div>
      ))}
      <h3>💤 20 दिन से इनएक्टिव ग्राहक ({data.inactive.length})</h3>
      {data.inactive.map((u) => (
        <div key={u.user_id} className="card">
          <div className="small"><Link to={`/admin/customers/${u.user_id}`}>{u.name}</Link> <a href={`tel:${u.phone}`}>{u.phone}</a> · {u.trips} ट्रिप · आख़िरी {sqlDate(u.last_booking)}</div>
          <CallForm userId={u.user_id} onDone={reload} />
        </div>
      ))}
      <h3>हाल की कॉल</h3>
      {data.recent.map((c) => <div key={c.id} className="small">{sqlDate(c.created_at)} · {c.admin_name || 'एडमिन'} · {c.booking_id ? `#${c.booking_id}` : `ग्राहक ${c.user_id}`} · {c.outcome}{c.coupon_code ? ` · कूपन ${c.coupon_code}` : ''}</div>)}
    </>
  );
}

export function Placements({ onChange }) {
  const { data, reload } = usePoll(() => get('/admin/placements'));
  if (!data) return <Spinner />;
  const ST = { new: 'नई', contacted: 'बात हुई', placed: 'ड्राइवर लगा', closed: 'बंद' };
  return (
    <>
      <h1>मंथली / परमानेंट ड्राइवर रिक्वेस्ट</h1>
      {data.placements.length === 0 && <p className="muted">अभी कोई रिक्वेस्ट नहीं।</p>}
      {data.placements.map((p) => (
        <div key={p.id} className={`card ${p.status === 'new' ? 'warn' : ''}`}>
          <div className="row between wrap"><b>{p.name} · <a href={`tel:${p.phone}`}>{p.phone}</a></b><span className="pill">{ST[p.status]}</span></div>
          <div className="small">{p.area} · रोज़ {p.hours_per_day || '—'} घंटे · {p.gear || '—'} · बजट {p.salary_budget ? rupees(p.salary_budget) : '—'}</div>
          {p.notes && <div className="small muted">{p.notes}</div>}
          {p.admin_note && <div className="tiny muted">नोट: {p.admin_note}</div>}
          <div className="row wrap" style={{ marginTop: 6 }}>
            {Object.entries(ST).filter(([k]) => k !== p.status).map(([k, l]) => (
              <button key={k} className="btn xs light" onClick={() => { const note = prompt('नोट (वैकल्पिक)') || undefined; post(`/admin/placements/${p.id}/status`, { status: k, note }).then(() => { reload(); onChange?.(); }); }}>{l}</button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function Settlements() {
  const { data, reload } = usePoll(() => get('/admin/settlements'));
  const [form, setForm] = useState({ driverId: '', amount: '', direction: 'driver_to_platform', note: '' });
  const { busy, error, run } = useAction();
  if (!data) return <Spinner />;
  return (
    <>
      <h1>ड्राइवर हिसाब</h1>
      <p className="small muted">अभी ग्राहक पूरा पैसा ड्राइवर को देते हैं। “बाक़ी” = कंपनी का कमीशन + फ़ीस जो ड्राइवर को जमा करना है (कूपन वाली ट्रिप में यह माइनस हो सकता है — तब कंपनी ड्राइवर को देगी)।</p>
      <div className="table-wrap" style={{ marginBottom: 16 }}>
        <table className="t">
          <thead><tr><th>ड्राइवर</th><th>फ़ोन</th><th>UPI</th><th>ट्रिप</th><th>कुल कंपनी हिस्सा</th><th>जमा हुआ</th><th>बाक़ी</th></tr></thead>
          <tbody>
            {data.drivers.map((d) => (
              <tr key={d.id}><td>{d.name}</td><td>{d.phone}</td><td>{d.upi_id || '—'}</td><td>{d.trips}</td><td>{rupees(d.owed)}</td><td>{rupees(d.settled)}</td>
                <td>{d.due > 0 ? <span className="pill warn">{rupees(d.due)}</span> : d.due < 0 ? <span className="pill ok">कंपनी देगी {rupees(-d.due)}</span> : '—'}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h3>भुगतान दर्ज करें</h3>
        <div className="filters">
          <select className="input" value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
            <option value="">ड्राइवर चुनें</option>{data.drivers.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.phone})</option>)}
          </select>
          <select className="input" value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}>
            <option value="driver_to_platform">ड्राइवर ने कंपनी को दिया</option><option value="platform_to_driver">कंपनी ने ड्राइवर को दिया</option>
          </select>
          <input className="input" type="number" placeholder="रकम ₹" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <input className="input" placeholder="नोट (UPI ref)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <button className="btn sm" disabled={busy || !form.driverId || !form.amount} onClick={async () => {
            if (await run(() => post('/admin/settlements', { ...form, driverId: Number(form.driverId), amount: Number(form.amount) }))) { setForm({ ...form, amount: '', note: '' }); reload(); }
          }}>दर्ज करें</button>
        </div>
        <ErrorBox error={error} />
      </div>
      <h3>हाल के भुगतान</h3>
      {data.recent.map((s) => <div key={s.id} className="small">{sqlDate(s.created_at)} · {s.name} · {s.direction === 'driver_to_platform' ? 'ड्राइवर → कंपनी' : 'कंपनी → ड्राइवर'} · {rupees(s.amount)} {s.note && `· ${s.note}`}</div>)}
    </>
  );
}
