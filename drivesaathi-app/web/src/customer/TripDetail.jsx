import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../api.js';
import { usePoll, useAction } from '../hooks.js';
import {
  AuthImage, ErrorBox, Field, LEVEL, Lightbox, Sheet, Spinner, StatusPill, Stars, Toast, TopBar, TYPE,
  durationText, fmtDate, initials, rupees,
} from '../components/ui.jsx';
import { MapView } from '../components/media.jsx';
import { ReportSheet, SosButton } from '../components/safety.jsx';

const ACTIVE = ['assigned', 'arrived', 'started'];
const GOOD_TAGS = ['समय पर आए', 'अच्छी ड्राइविंग', 'विनम्र', 'साफ़-सुथरे'];
const BAD_TAGS = ['देर से आए', 'तेज़ गाड़ी चलाई', 'फ़ोन पर बात', 'बदतमीज़ी'];
const PHOTO_LABEL = { front: 'आगे', back: 'पीछे', left: 'बाईं साइड', right: 'दाईं साइड', odometer: 'ओडोमीटर', fuel: 'फ़्यूल' };

export default function TripDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, error, loading, reload } = usePoll(() => get(`/customer/bookings/${id}`), 5000, [id]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const b = data?.booking;

  async function share() {
    const url = location.protocol.startsWith('http') ? `${location.origin}/t/${b.shareToken}` : `${location.href.split('#')[0]}#/t/${b.shareToken}`;
    const text = `मेरी DriveSaathi ट्रिप लाइव देखें: ${url}`;
    if (navigator.share) { try { await navigator.share({ title: 'DriveSaathi ट्रिप', text, url }); return; } catch { /* cancelled */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  return (
    <>
      <TopBar title={b ? `ट्रिप #${b.id}` : 'ट्रिप'} back={() => nav('/c/trips')} right={b && ACTIVE.includes(b.status) ? <SosButton bookingId={b.id} compact /> : null} />
      <main className="content">
        {loading && !b && <Spinner />}
        <ErrorBox error={error} />
        {b && (
          <>
            <div className="card">
              <div className="row between"><b>{TYPE[b.type]} · {durationText(b)}</b><StatusPill status={b.status} /></div>
              <div className="small muted">{fmtDate(b.startAt)} · {b.vehicle?.model} ({b.vehicle?.reg})</div>
              <div className="small">📍 {b.town}, {b.districtName} — {b.pickupAddress}</div>
              {b.destination && <div className="small">➡️ {b.destination}</div>}
            </div>

            {b.status === 'requested' && (
              <div className="card soft center">
                <div className="spinner" style={{ margin: '6px auto 10px' }} />
                <b>आपके इलाके के वेरिफ़ाइड ड्राइवर को रिक्वेस्ट भेजी गई है</b>
                <p className="small muted">{b.isNow ? 'आम तौर पर कुछ मिनट में ड्राइवर मिल जाता है।' : 'ड्राइवर मिलते ही आपको यहाँ दिख जाएगा।'}</p>
              </div>
            )}
            {b.status === 'no_driver' && (
              <div className="card warn">
                <b>माफ़ कीजिए, अभी कोई ड्राइवर नहीं मिला।</b>
                <p className="small">थोड़ी देर बाद दोबारा बुक करें या सपोर्ट को कॉल करें — टीम मैन्युअली ड्राइवर भेजने की कोशिश करेगी।</p>
                <button className="btn block" onClick={() => nav('/c')}>दोबारा बुक करें</button>
              </div>
            )}

            {b.driver && (
              <div className="card">
                <div className="row">
                  <AuthImage id={b.driver.photoId} className="avatar" alt={b.driver.name} fallback={<div className="avatar">{initials(b.driver.name)}</div>} />
                  <div className="grow">
                    <b>{b.driver.name}</b> <span className="pill ok">✔ वेरिफ़ाइड</span>
                    <div className="small muted">
                      {b.driver.rating ? `⭐ ${b.driver.rating} · ` : ''}{b.driver.trips} ट्रिप · {b.driver.experienceYears} साल अनुभव · {LEVEL[b.driver.level]} Saathi
                    </div>
                  </div>
                </div>
                {b.driver.phone && (
                  <div className="grid2" style={{ marginTop: 10 }}>
                    <a className="btn sm ghost" href={`tel:${b.driver.phone}`}>📞 कॉल</a>
                    {b.shareToken && <button className="btn sm ghost" onClick={share}>📤 घरवालों को भेजें</button>}
                  </div>
                )}
              </div>
            )}

            {b.otp && (
              <div className="card">
                <div className="small muted" style={{ marginBottom: 6 }}>ड्राइवर को यह OTP बताएँ — इसी से ट्रिप शुरू होगी। ड्राइवर की शक्ल फ़ोटो से मिलाएँ।</div>
                <div className="otp-box">{b.otp}</div>
              </div>
            )}

            {ACTIVE.includes(b.status) && (b.driverLocation || b.pickupLat != null) && (
              <div className="card">
                <MapView center={b.driverLocation ? [b.driverLocation.lat, b.driverLocation.lng] : [b.pickupLat, b.pickupLng]}
                  markers={[
                    b.pickupLat != null && { lat: b.pickupLat, lng: b.pickupLng, color: '#f59e0b', label: 'पिकअप' },
                    b.driverLocation && { ...b.driverLocation, label: 'ड्राइवर' },
                  ].filter(Boolean)} />
                {b.driverLocation && <p className="tiny muted" style={{ marginBottom: 0 }}>ड्राइवर की लोकेशन: {fmtDate(b.driverLocation.at)}</p>}
              </div>
            )}

            {b.status === 'completed' && <RateCard b={b} onDone={(msg) => { setToast(msg); reload(); }} />}

            {b.photos.length > 0 && (
              <div className="card">
                <h3>गाड़ी की फ़ोटो</h3>
                <p className="tiny muted">ट्रिप से पहले और बाद में ड्राइवर ने ली — किसी नुक़सान पर यही सबूत हैं।</p>
                <div className="photo-grid">
                  {b.photos.map((p) => (
                    <figure key={p.id} style={{ margin: 0 }}>
                      <AuthImage id={p.id} alt="" className="photo-slot" onClick={setLightbox} />
                      <figcaption className="tiny muted">{p.phase === 'start' ? 'शुरू' : 'अंत'}: {PHOTO_LABEL[p.kind]}</figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            )}

            <div className="card">
              <h3>किराया</h3>
              <div className="kv small"><span>ड्राइवर ({durationText(b)})</span><b>{rupees(b.fare.base)}</b></div>
              {b.fare.food > 0 && <div className="kv small"><span>ड्राइवर का खाना</span><b>{rupees(b.fare.food)}</b></div>}
              <div className="kv small"><span>बुकिंग फ़ीस</span><b>{rupees(b.fare.bookingFee)}</b></div>
              {b.fare.nightCharge > 0 && <div className="kv small"><span>रात का चार्ज</span><b>{rupees(b.fare.nightCharge)}</b></div>}
              {b.fare.protectionFee > 0 && <div className="kv small"><span>ट्रिप प्रोटेक्शन</span><b>{rupees(b.fare.protectionFee)}</b></div>}
              {b.fare.extra > 0 && <div className="kv small"><span>एक्स्ट्रा समय</span><b>{rupees(b.fare.extra)}</b></div>}
              {b.fare.discount > 0 && <div className="kv small" style={{ color: 'var(--ok)' }}><span>छूट ({b.couponCode})</span><b>− {rupees(b.fare.discount)}</b></div>}
              <div className="hr" />
              <div className="kv"><span>कुल ({b.paymentMethod === 'upi' ? 'UPI' : 'कैश'})</span><b>{rupees(b.fare.total)}</b></div>
              {b.status === 'completed' && <p className="tiny muted" style={{ marginBottom: 0 }}>पेमेंट सीधे ड्राइवर को करें।</p>}
            </div>

            <div className="stack">
              {['requested', 'assigned', 'arrived'].includes(b.status) && (
                <button className="btn light block" onClick={() => setCancelOpen(true)}>बुकिंग कैंसल करें</button>
              )}
              {b.driver && <button className="btn light block" onClick={() => setReportOpen(true)}>🚩 शिकायत करें</button>}
            </div>
          </>
        )}
      </main>
      {cancelOpen && <CancelSheet id={b.id} onClose={() => setCancelOpen(false)} onDone={() => { setCancelOpen(false); reload(); }} />}
      {reportOpen && <ReportSheet bookingId={b.id} role="customer" onClose={() => setReportOpen(false)} onDone={() => { setReportOpen(false); setToast('शिकायत दर्ज हो गई, टीम जल्द संपर्क करेगी।'); }} />}
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
      <Toast msg={toast} onDone={() => setToast(null)} />
    </>
  );
}

function CancelSheet({ id, onClose, onDone }) {
  const [reason, setReason] = useState('प्लान बदल गया');
  const { busy, error, run } = useAction();
  return (
    <Sheet title="बुकिंग कैंसल करें?" onClose={onClose}>
      <Field label="कारण">
        <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
          {['प्लान बदल गया', 'ड्राइवर बहुत देर से आ रहा है', 'ड्राइवर ने कैंसल करने को कहा', 'ग़लती से बुक हुआ', 'अन्य'].map((r) => <option key={r}>{r}</option>)}
        </select>
      </Field>
      <ErrorBox error={error} />
      <button className="btn danger block" disabled={busy} onClick={async () => { if (await run(() => post(`/customer/bookings/${id}/cancel`, { reason }))) onDone(); }}>हाँ, कैंसल करें</button>
    </Sheet>
  );
}

function RateCard({ b, onDone }) {
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState([]);
  const [comment, setComment] = useState('');
  const [favorite, setFavorite] = useState(true);
  const { busy, error, run } = useAction();
  if (b.myRating) {
    return (
      <div className="card ok">
        <b>धन्यवाद! आपने {b.myRating.rating}⭐ दिए।</b>
        <p className="small" style={{ marginBottom: 0 }}>अच्छे ग्राहकों को अगली बुकिंग पर छूट का कूपन मिलता है — प्रोफ़ाइल → मेरे कूपन देखें।</p>
      </div>
    );
  }
  const options = rating && rating <= 3 ? BAD_TAGS : GOOD_TAGS;
  const toggle = (t) => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));
  return (
    <div className="card">
      <h3 className="center">{b.driver?.name} जी के साथ ट्रिप कैसी रही?</h3>
      <Stars value={rating} onChange={(n) => { setRating(n); setTags([]); }} />
      {rating > 0 && (
        <>
          <div className="row wrap" style={{ marginTop: 10, justifyContent: 'center' }}>
            {options.map((t) => <button key={t} type="button" className={`btn xs ${tags.includes(t) ? '' : 'light'}`} onClick={() => toggle(t)}>{t}</button>)}
          </div>
          <textarea className="input" style={{ marginTop: 10 }} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="कुछ और कहना है? (शिकायत/सुझाव)" maxLength={500} />
          {rating >= 4 && <label className="check small"><input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />❤️ इन्हें पसंदीदा ड्राइवर बनाएँ (अगली बार पहले इन्हें रिक्वेस्ट जाएगी)</label>}
          <ErrorBox error={error} />
          <button className="btn block" disabled={busy} onClick={async () => {
            if (await run(() => post(`/customer/bookings/${b.id}/rate`, { rating, tags, comment, favorite: rating >= 4 && favorite }))) onDone('फ़ीडबैक के लिए धन्यवाद! 🙏');
          }}>फ़ीडबैक भेजें</button>
        </>
      )}
    </div>
  );
}
