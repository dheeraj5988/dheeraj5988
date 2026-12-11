import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { get, post } from '../api.js';
import { useConfig } from '../auth.jsx';
import { usePoll, useAction } from '../hooks.js';
import { AuthImage, CATEGORY, ErrorBox, Field, GEAR, KYC, LEVEL, Lightbox, Spinner, StatusPill, fmtDate, rupees } from '../components/ui.jsx';
import { DOC_LABEL } from '../driver/Onboarding.jsx';

const districtName = (cfg, k) => cfg?.districts?.find((d) => d.key === k)?.name || k || '—';
const sqlDate = (s) => (s ? fmtDate(s.includes('T') ? s : s.replace(' ', 'T') + 'Z') : '');

export function Drivers() {
  const cfg = useConfig();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const district = params.get('district') || '';
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const qs = new URLSearchParams({ ...(status && { status }), ...(district && { district }), ...(q && { q }) }).toString();
  const { data, loading } = usePoll(() => get(`/admin/drivers?${qs}`), 0, [qs]);
  const setParam = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n); };
  return (
    <>
      <h1>ड्राइवर</h1>
      <div className="filters">
        <select className="input" value={status} onChange={(e) => setParam('status', e.target.value)}>
          <option value="">सभी KYC</option>{Object.entries(KYC).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="input" value={district} onChange={(e) => setParam('district', e.target.value)}>
          <option value="">सभी ज़िले</option>{cfg?.districts?.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
        </select>
        <input className="input" placeholder="नाम/फ़ोन खोजें" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {loading && !data ? <Spinner /> : (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>नाम</th><th>फ़ोन</th><th>ज़िला / क़स्बा</th><th>KYC</th><th>स्टेटस</th><th>लेवल</th><th>ट्रिप</th><th>रेटिंग</th><th>गियर</th></tr></thead>
            <tbody>
              {data?.drivers.map((d) => {
                const [kl, kt] = KYC[d.kycStatus] || [d.kycStatus, ''];
                return (
                  <tr key={d.id} className="click" onClick={() => nav(`/admin/drivers/${d.id}`)}>
                    <td>{d.name || '—'} {d.online && <span className="pill ok">ऑनलाइन</span>}</td><td>{d.phone}</td>
                    <td>{districtName(cfg, d.district)}{d.town ? ` / ${d.town}` : ''}</td>
                    <td><span className={`pill ${kt}`}>{kl}</span></td>
                    <td>{d.status === 'active' ? 'चालू' : <span className="pill danger">{d.status}</span>}</td>
                    <td>{LEVEL[d.level]}</td><td>{d.trips}</td><td>{d.rating ? `⭐ ${d.rating} (${d.ratingCount})` : '—'}</td><td>{GEAR[d.gearSkill] || '—'}</td>
                  </tr>
                );
              })}
              {data?.drivers.length === 0 && <tr><td colSpan={9} className="muted center">कोई ड्राइवर नहीं</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function StatusControl({ user, onDone }) {
  const [status, setStatus] = useState(user.status);
  const [reason, setReason] = useState('');
  const [blacklist, setBlacklist] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <div className="card">
      <h3>अकाउंट स्टेटस</h3>
      <div className="filters">
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="active">चालू</option><option value="suspended">रोका गया (सस्पेंड)</option><option value="blocked">ब्लॉक</option>
        </select>
        <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="कारण" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      {status === 'blocked' && <label className="check small"><input type="checkbox" checked={blacklist} onChange={(e) => setBlacklist(e.target.checked)} />फ़ोन नंबर, सभी डिवाइस और आधार को ब्लैकलिस्ट करें (दोबारा रजिस्ट्रेशन नहीं होगा)</label>}
      <ErrorBox error={error} />
      <button className="btn sm" disabled={busy} onClick={async () => { if (await run(() => post(`/admin/users/${user.id}/status`, { status, reason, blacklist }))) onDone(); }}>स्टेटस बदलें</button>
      {user.statusReason && <p className="tiny muted">पिछला कारण: {user.statusReason}</p>}
    </div>
  );
}

export function DriverDetail({ onChange }) {
  const { id } = useParams();
  const cfg = useConfig();
  const { data, reload } = usePoll(() => get(`/admin/drivers/${id}`), 0, [id]);
  const [note, setNote] = useState('');
  const [level, setLevel] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const { busy, error, run } = useAction();
  if (!data) return <Spinner />;
  const { user: u, profile: p, docs } = data;
  const [kl, kt] = KYC[p.kyc_status] || [p.kyc_status, ''];
  async function decide(decision) {
    if (await run(() => post(`/admin/drivers/${id}/kyc`, { decision, note }))) { setNote(''); reload(); onChange?.(); }
  }
  return (
    <>
      <p><Link to="/admin/drivers">← सभी ड्राइवर</Link></p>
      <h1>{u.name || 'ड्राइवर'} <span className={`pill ${kt}`}>{kl}</span></h1>
      <div className="card">
        <div className="grid2 small">
          <div>📞 <a href={`tel:${u.phone}`}>{u.phone}</a></div><div>जेंडर: {u.gender || '—'}</div>
          <div>ज़िला: {districtName(cfg, p.district)} / {p.town || '—'}</div>
          <div>और ज़िले: {JSON.parse(p.extra_districts || '[]').map((k) => districtName(cfg, k)).join(', ') || '—'}</div>
          <div>DL: <b>{p.dl_number || '—'}</b> (वैध {p.dl_expiry || '—'})</div><div>आधार: XXXX XXXX {p.aadhaar_last4 || '—'}</div>
          <div>अनुभव: {p.experience_years ?? '—'} साल · {GEAR[p.gear_skill] || '—'}</div><div>भाषा: {p.languages || '—'}</div>
          <div>आउटस्टेशन: {p.outstation_ok ? 'हाँ' : 'नहीं'}</div><div>UPI: {p.upi_id || '—'}</div>
          <div>ट्रिप: {p.trips_completed} · रेटिंग: {u.rating ? `⭐ ${u.rating} (${u.ratingCount})` : '—'}</div>
          <div>इमरजेंसी: {u.emergencyName || '—'} {u.emergencyPhone || ''}</div>
        </div>
      </div>

      <div className="card">
        <h3>डॉक्यूमेंट</h3>
        <div className="doc-grid">
          {data.requiredDocs.map((k) => (
            <figure key={k}>
              {docs[k]?.available ? <AuthImage id={docs[k].id} alt={DOC_LABEL[k]} onClick={setLightbox} />
                : <div className="photo-slot" style={{ height: 160 }}>{docs[k] ? '🗑 वेरिफ़िकेशन के बाद डिलीट' : '❌ अपलोड नहीं'}</div>}
              <figcaption>{DOC_LABEL[k]}</figcaption>
            </figure>
          ))}
        </div>
        <p className="tiny muted">जाँचें: DL और आधार पर नाम/फ़ोटो एक जैसे हों, सेल्फ़ी उसी व्यक्ति की हो, DL की कैटेगरी में LMV हो, PCC असली हो (QR/नंबर से मिलाएँ)। मंज़ूरी से पहले ड्राइविंग टेस्ट और ट्रेनिंग ज़रूर कराएँ।</p>
        {p.kyc_status !== 'approved' && (
          <>
            <Field label="नोट (रिजेक्ट/जानकारी माँगने पर ज़रूरी — ड्राइवर को दिखेगा)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <ErrorBox error={error} />
            <div className="row wrap">
              <button className="btn sm" disabled={busy} onClick={() => decide('approve')}>✔ टेस्ट पास — अप्रूव करें</button>
              <button className="btn sm light" disabled={busy || !note} onClick={() => decide('needs_info')}>जानकारी/दोबारा फ़ोटो माँगें</button>
              <button className="btn sm danger" disabled={busy || !note} onClick={() => decide('reject')}>✖ रिजेक्ट</button>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h3>लेवल</h3>
        <div className="filters">
          <select className="input" value={level || p.level} onChange={(e) => setLevel(e.target.value)}>
            {Object.entries(LEVEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="btn sm" onClick={async () => { if (await run(() => post(`/admin/drivers/${id}/level`, { level: level || p.level }))) reload(); }}>सेट करें (मैन्युअल)</button>
        </div>
        <p className="tiny muted">{p.level_locked ? 'लेवल मैन्युअली तय है।' : 'लेवल ट्रिप और रेटिंग से अपने-आप बदलता है।'} Bronze ड्राइवर को लग्ज़री गाड़ी की बुकिंग नहीं मिलती।</p>
      </div>

      <StatusControl user={u} onDone={() => { reload(); onChange?.(); }} />

      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h3>हाल की रेटिंग</h3>
          {data.ratings.length === 0 && <p className="small muted">कोई नहीं</p>}
          {data.ratings.map((r) => <div key={r.booking_id} className="small" style={{ padding: '4px 0', borderBottom: '1px dashed var(--line)' }}>
            <Link to={`/admin/bookings/${r.booking_id}`}>#{r.booking_id}</Link> · {'⭐'.repeat(r.rating)} {r.tags && JSON.parse(r.tags).join(', ')} {r.comment && `— ${r.comment}`}</div>)}
        </div>
        <div className="card">
          <h3>कैंसलेशन और रिपोर्ट</h3>
          {data.cancellations.map((c) => <div key={c.booking_id + c.created_at} className="small"><Link to={`/admin/bookings/${c.booking_id}`}>#{c.booking_id}</Link> कैंसल · {c.reason} · {sqlDate(c.created_at)}</div>)}
          {data.reports.map((r) => <div key={r.id} className="small">🚩 <Link to={`/admin/bookings/${r.booking_id}`}>#{r.booking_id}</Link> · {r.reporter_role} · {r.description}</div>)}
          {data.cancellations.length + data.reports.length === 0 && <p className="small muted">कोई नहीं</p>}
          <h3 style={{ marginTop: 12 }}>डिवाइस</h3>
          {data.devices.map((d) => <div key={d.device_id} className="tiny muted">{d.device_id}</div>)}
        </div>
      </div>
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
    </>
  );
}

export function Customers() {
  const [params, setParams] = useSearchParams();
  const idStatus = params.get('idStatus') || '';
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const qs = new URLSearchParams({ ...(idStatus && { idStatus }), ...(q && { q }) }).toString();
  const { data, loading } = usePoll(() => get(`/admin/customers?${qs}`), 0, [qs]);
  return (
    <>
      <h1>ग्राहक</h1>
      <div className="filters">
        <select className="input" value={idStatus} onChange={(e) => setParams(e.target.value ? { idStatus: e.target.value } : {})}>
          <option value="">सभी</option><option value="pending">ID जाँच बाक़ी</option><option value="approved">ID वेरिफ़ाइड</option><option value="rejected">ID रिजेक्ट</option>
        </select>
        <input className="input" placeholder="नाम/फ़ोन खोजें" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {loading && !data ? <Spinner /> : (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>नाम</th><th>फ़ोन</th><th>ID</th><th>स्टेटस</th><th>ट्रिप</th><th>ग्राहक स्कोर</th><th>आख़िरी बुकिंग</th></tr></thead>
            <tbody>
              {data?.customers.map((c) => (
                <tr key={c.id} className="click" onClick={() => nav(`/admin/customers/${c.id}`)}>
                  <td>{c.name || '—'}</td><td>{c.phone}</td>
                  <td>{c.idStatus === 'pending' ? <span className="pill warn">जाँच बाक़ी</span> : c.idStatus === 'approved' ? <span className="pill ok">✔</span> : c.idStatus === 'rejected' ? <span className="pill danger">रिजेक्ट</span> : '—'}</td>
                  <td>{c.status === 'active' ? 'चालू' : <span className="pill danger">{c.status}</span>}</td>
                  <td>{c.trips}</td><td>{c.score ? `⭐ ${c.score}` : '—'}</td><td>{sqlDate(c.lastBooking)}</td>
                </tr>
              ))}
              {data?.customers.length === 0 && <tr><td colSpan={7} className="muted center">कोई ग्राहक नहीं</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function CustomerDetail({ onChange }) {
  const { id } = useParams();
  const { data, reload } = usePoll(() => get(`/admin/customers/${id}`), 0, [id]);
  const [note, setNote] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const { busy, error, run } = useAction();
  if (!data) return <Spinner />;
  const u = data.user;
  return (
    <>
      <p><Link to="/admin/customers">← सभी ग्राहक</Link></p>
      <h1>{u.name || 'ग्राहक'}</h1>
      <div className="card small">
        <div>📞 <a href={`tel:${u.phone}`}>{u.phone}</a> · ग्राहक स्कोर: {u.rating ? `⭐ ${u.rating} (${u.ratingCount})` : '—'}</div>
        <div>इमरजेंसी: {u.emergencyName || '—'} {u.emergencyPhone || ''}</div>
      </div>
      <div className="card">
        <h3>ID वेरिफ़िकेशन — {u.idStatus}</h3>
        {data.idDocId ? <div className="doc-grid"><figure><AuthImage id={data.idDocId} alt="ID" onClick={setLightbox} /><figcaption>{u.idDocType}</figcaption></figure></div> : <p className="small muted">ID अपलोड नहीं हुआ</p>}
        {u.idStatus === 'pending' && (
          <>
            <Field label="नोट (रिजेक्ट करने पर ज़रूरी)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <ErrorBox error={error} />
            <div className="row">
              <button className="btn sm" disabled={busy} onClick={async () => { if (await run(() => post(`/admin/customers/${id}/id-verification`, { decision: 'approve', note }))) { reload(); onChange?.(); } }}>✔ अप्रूव</button>
              <button className="btn sm danger" disabled={busy || !note} onClick={async () => { if (await run(() => post(`/admin/customers/${id}/id-verification`, { decision: 'reject', note }))) { reload(); onChange?.(); } }}>✖ रिजेक्ट</button>
            </div>
          </>
        )}
      </div>
      <div className="card">
        <h3>गाड़ियाँ</h3>
        {data.vehicles.map((v) => (
          <div key={v.id} className="row between small" style={{ padding: '5px 0' }}>
            <span>{v.model} · <b>{v.reg}</b> · {GEAR[v.gear]} · {CATEGORY[v.category]} {v.removed ? '(हटाई गई)' : ''}</span>
            <button className="btn xs light" onClick={async () => { if (await run(() => post(`/admin/vehicles/${v.id}/verify`, { verified: !v.verified }))) reload(); }}>
              {v.verified ? '✔ वेरिफ़ाइड (हटाएँ)' : 'RC जाँचकर वेरिफ़ाई करें'}
            </button>
          </div>
        ))}
        <p className="tiny muted">RC की जाँच परिवहन विभाग (Vahan/mParivahan) पर नंबर डालकर करें — मालिक का नाम ग्राहक से मिलना चाहिए।</p>
      </div>
      <StatusControl user={u} onDone={reload} />
      <div className="card">
        <h3>बुकिंग</h3>
        {data.bookings.map((b) => <div key={b.id} className="small"><Link to={`/admin/bookings/${b.id}`}>#{b.id}</Link> · <StatusPill status={b.status} /> · {rupees(b.total)} · {fmtDate(b.start_at)}</div>)}
        <h3 style={{ marginTop: 12 }}>ड्राइवरों की राय</h3>
        {data.ratings.map((r) => <div key={r.booking_id} className="small">#{r.booking_id} · {'⭐'.repeat(r.rating)} {r.comment && `— ${r.comment}`}</div>)}
        {data.ratings.length === 0 && <p className="small muted">अभी नहीं</p>}
      </div>
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
    </>
  );
}
