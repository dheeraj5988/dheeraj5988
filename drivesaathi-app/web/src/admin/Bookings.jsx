import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../api.js';
import { useConfig } from '../auth.jsx';
import { usePoll, useAction } from '../hooks.js';
import { AuthImage, CATEGORY, ErrorBox, GEAR, Lightbox, REPORT_CATEGORY, STATUS, Spinner, StatusPill, TYPE, durationText, fmtDate, rupees } from '../components/ui.jsx';
import { MapView } from '../components/media.jsx';

const PHOTO_LABEL = { front: 'आगे', back: 'पीछे', left: 'बाईं साइड', right: 'दाईं साइड', odometer: 'ओडोमीटर', fuel: 'फ़्यूल' };

export function Bookings() {
  const cfg = useConfig();
  const nav = useNavigate();
  const [status, setStatus] = useState('');
  const [district, setDistrict] = useState('');
  const [active, setActive] = useState(false);
  const qs = new URLSearchParams({ ...(status && { status }), ...(district && { district }), ...(active && { active: '1' }) }).toString();
  const { data, loading } = usePoll(() => get(`/admin/bookings?${qs}`), 10000, [qs]);
  return (
    <>
      <h1>बुकिंग</h1>
      <div className="filters">
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">सभी स्टेटस</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="input" value={district} onChange={(e) => setDistrict(e.target.value)}>
          <option value="">सभी ज़िले</option>{cfg?.districts?.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
        </select>
        <label className="check small"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />सिर्फ़ चालू</label>
      </div>
      {loading && !data ? <Spinner /> : (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>#</th><th>स्टेटस</th><th>कब</th><th>प्रकार</th><th>जगह</th><th>ग्राहक</th><th>ड्राइवर</th><th>गाड़ी</th><th>किराया</th><th>कंपनी</th></tr></thead>
            <tbody>
              {data?.bookings.map((b) => (
                <tr key={b.id} className="click" onClick={() => nav(`/admin/bookings/${b.id}`)}>
                  <td>{b.id}</td><td><StatusPill status={b.status} /></td><td>{fmtDate(b.startAt)}{b.isNight ? ' 🌙' : ''}</td>
                  <td>{TYPE[b.type]} · {durationText(b)}</td><td>{b.town}, {b.district}</td><td>{b.customer}</td><td>{b.driver || '—'}</td>
                  <td className="small">{b.vehicle}</td><td>{rupees(b.total)} {b.paymentMethod === 'upi' ? 'UPI' : 'कैश'}</td><td>{rupees(b.platformShare)}</td>
                </tr>
              ))}
              {data?.bookings.length === 0 && <tr><td colSpan={10} className="muted center">कोई बुकिंग नहीं</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function AssignDriver({ b, onDone }) {
  const { data } = usePoll(() => get('/admin/available-drivers'));
  const [driverId, setDriverId] = useState('');
  const { busy, error, run } = useAction();
  const list = (data?.drivers || []).filter((d) => d.district === b.district || true);
  return (
    <div className="card warn">
      <h3>ड्राइवर ख़ुद लगाएँ</h3>
      <p className="small">अपने-आप कोई ड्राइवर नहीं मिला तो ड्राइवर से फ़ोन पर बात करके यहाँ से लगाएँ।</p>
      <div className="filters">
        <select className="input" style={{ minWidth: 260 }} value={driverId} onChange={(e) => setDriverId(e.target.value)}>
          <option value="">ड्राइवर चुनें</option>
          {list.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} · {d.phone} · {d.town || ''} · {GEAR[d.gear_skill]}{d.online ? ' · 🟢' : ''}{d.active ? ' · (ट्रिप पर)' : ''}{d.district !== b.district ? ' · दूसरा ज़िला' : ''}
            </option>
          ))}
        </select>
        <button className="btn sm" disabled={busy || !driverId} onClick={async () => { if (await run(() => post(`/admin/bookings/${b.id}/assign`, { driverId: Number(driverId) }))) onDone(); }}>लगाएँ</button>
      </div>
      <ErrorBox error={error} />
    </div>
  );
}

export function BookingDetail() {
  const { id } = useParams();
  const { data, reload } = usePoll(() => get(`/admin/bookings/${id}`), 10000, [id]);
  const [lightbox, setLightbox] = useState(null);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  const b = data?.booking;
  if (!b) return <Spinner />;
  const last = b.trail[b.trail.length - 1];
  return (
    <>
      <p><Link to="/admin/bookings">← सभी बुकिंग</Link></p>
      <h1>बुकिंग #{b.id} <StatusPill status={b.status} /></h1>
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card small">
          <div><b>{TYPE[b.type]} · {durationText(b)}</b> · {fmtDate(b.startAt)} {b.isNight && '🌙'}</div>
          <div>📍 {b.town}, {b.districtName} — {b.pickupAddress}</div>
          {b.destination && <div>➡️ {b.destination}</div>}
          <div>🚗 {b.vehicle.model} · {b.vehicle.reg} · {GEAR[b.vehicle.gear]} · {CATEGORY[b.vehicle.category]} {b.vehicle.verified ? '✔' : '(RC जाँच बाक़ी)'}</div>
          <div className="hr" />
          <div>ग्राहक: <Link to={`/admin/customers/${b.customer.id}`}>{b.customer.name}</Link> · <a href={`tel:${b.customer.phone}`}>{b.customer.phone}</a> {b.customer.idVerified && '· ID ✔'}</div>
          {b.driver && <div>ड्राइवर: <Link to={`/admin/drivers/${b.driver.id}`}>{b.driver.name}</Link> · <a href={`tel:${b.driver.phone}`}>{b.driver.phone}</a></div>}
          {b.femaleDriver && <div>👩 महिला ड्राइवर माँगी</div>}
          <div className="hr" />
          <div>बना: {fmtDate(b.createdAt)} · Accept: {fmtDate(b.acceptedAt) || '—'} · पहुँचा: {fmtDate(b.arrivedAt) || '—'}</div>
          <div>शुरू: {fmtDate(b.startedAt) || '—'} · ख़त्म: {fmtDate(b.endedAt) || '—'} · गलत OTP: {b.otpAttempts}</div>
          {b.cancelReason && <div className="error">रद्द ({b.cancelledBy}): {b.cancelReason}</div>}
          {b.declines.length > 0 && <div className="muted">मना/कैंसल किया: {b.declines.map((d) => `${d.name}${d.reason ? ` (${d.reason})` : ''}`).join(', ')}</div>}
        </div>
        <div className="card small">
          <h3>किराया</h3>
          <div className="kv"><span>बेस</span><b>{rupees(b.fare.base)}</b></div>
          {b.fare.food > 0 && <div className="kv"><span>खाना</span><b>{rupees(b.fare.food)}</b></div>}
          <div className="kv"><span>बुकिंग फ़ीस</span><b>{rupees(b.fare.bookingFee)}</b></div>
          {b.fare.nightCharge > 0 && <div className="kv"><span>रात</span><b>{rupees(b.fare.nightCharge)}</b></div>}
          {b.fare.protectionFee > 0 && <div className="kv"><span>प्रोटेक्शन</span><b>{rupees(b.fare.protectionFee)}</b></div>}
          {b.fare.extra > 0 && <div className="kv"><span>एक्स्ट्रा समय</span><b>{rupees(b.fare.extra)}</b></div>}
          {b.fare.discount > 0 && <div className="kv"><span>छूट ({b.couponCode})</span><b>−{rupees(b.fare.discount)}</b></div>}
          <div className="kv"><span>कुल ({b.paymentMethod})</span><b>{rupees(b.fare.total)}</b></div>
          <div className="kv"><span>ड्राइवर को</span><b>{rupees(b.driverEarning)}</b></div>
          <div className="kv"><span>कंपनी को</span><b>{rupees(b.platformShare)}</b></div>
          <div className="kv"><span>पेमेंट मिला (ड्राइवर के अनुसार)</span><b>{b.paymentReceived ? 'हाँ' : 'नहीं'}</b></div>
        </div>
      </div>

      {['requested', 'no_driver'].includes(b.status) && <AssignDriver b={b} onDone={reload} />}

      {(b.trail.length > 0 || b.pickupLat != null) && (
        <div className="card">
          <h3>नक्शा {last && <span className="small muted">· आख़िरी लोकेशन {fmtDate(last.at.includes('T') ? last.at : last.at.replace(' ', 'T') + 'Z')}</span>}</h3>
          <MapView center={last ? [last.lat, last.lng] : [b.pickupLat, b.pickupLng]} path={b.trail}
            markers={[b.pickupLat != null && { lat: b.pickupLat, lng: b.pickupLng, color: '#f59e0b', label: 'पिकअप' }, last && { ...last, label: 'आख़िरी' }].filter(Boolean)} height={300} />
        </div>
      )}

      {(b.sos.length > 0 || b.reports.length > 0) && (
        <div className="card danger">
          <h3>SOS / रिपोर्ट</h3>
          {b.sos.map((s) => <div key={s.id} className="small">🆘 {s.role} · {s.status} · {s.lat != null ? `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}` : 'लोकेशन नहीं'}</div>)}
          {b.reports.map((r) => <div key={r.id} className="small">🚩 {r.reporter_role}: {REPORT_CATEGORY[r.category] || r.category} — {r.description} ({r.status}) {r.photo_id && <AuthImage id={r.photo_id} alt="" className="avatar" onClick={setLightbox} />}</div>)}
        </div>
      )}

      {(b.photos.length > 0 || b.selfies.length > 0) && (
        <div className="card">
          <h3>फ़ोटो</h3>
          <div className="doc-grid">
            {b.selfies.map((s) => <figure key={s}><AuthImage id={s} alt="" onClick={setLightbox} /><figcaption>ड्राइवर की ट्रिप-सेल्फ़ी</figcaption></figure>)}
            {b.driver?.photoId && <figure><AuthImage id={b.driver.photoId} alt="" onClick={setLightbox} /><figcaption>KYC सेल्फ़ी (मिलाएँ)</figcaption></figure>}
            {b.photos.map((p) => <figure key={p.id}><AuthImage id={p.id} alt="" onClick={setLightbox} /><figcaption>{p.phase === 'start' ? 'शुरू' : 'अंत'} · {PHOTO_LABEL[p.kind] || p.kind}</figcaption></figure>)}
          </div>
        </div>
      )}

      {b.ratings.length > 0 && (
        <div className="card">
          <h3>फ़ीडबैक</h3>
          {b.ratings.map((r) => (
            <div key={r.from_role} className="small" style={{ padding: '4px 0' }}>
              <b>{r.from_role === 'customer' ? 'ग्राहक → ड्राइवर' : 'ड्राइवर → ग्राहक'}:</b> {'⭐'.repeat(r.rating)} {r.tags?.join(', ')} {r.comment && `— ${r.comment}`}
              {r.details && <span className="muted"> · बर्ताव {r.details.behaviour}, पेमेंट {r.details.paymentOnTime ? 'समय पर' : 'देर से'}, गाड़ी {r.details.carCondition}{r.details.suspicious ? ', 🚩 संदिग्ध' : ''}</span>}
            </div>
          ))}
        </div>
      )}

      {['requested', 'assigned', 'arrived', 'started'].includes(b.status) && (
        <div className="card">
          <h3>बुकिंग रद्द करें</h3>
          <div className="filters">
            <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="कारण" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button className="btn sm danger" disabled={busy || !reason} onClick={async () => { if (await run(() => post(`/admin/bookings/${b.id}/cancel`, { reason }))) reload(); }}>रद्द करें</button>
          </div>
          <ErrorBox error={error} />
        </div>
      )}
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
    </>
  );
}
