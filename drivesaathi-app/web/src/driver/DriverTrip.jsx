import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../api.js';
import { getPosition, usePoll, useAction } from '../hooks.js';
import { CATEGORY, ErrorBox, Field, GEAR, Seg, Sheet, Spinner, StatusPill, Stars, Toast, TopBar, TYPE, durationText, fmtDate, rupees } from '../components/ui.jsx';
import { MapView, PhotoSlot } from '../components/media.jsx';
import { ReportSheet, SosButton } from '../components/safety.jsx';
import { DEMO, demoPhoto } from '../demo/DemoUI.jsx';

const ACTIVE = ['assigned', 'arrived', 'started'];
const KINDS = [['front', 'आगे से'], ['back', 'पीछे से'], ['left', 'बाईं साइड'], ['right', 'दाईं साइड'], ['odometer', 'ओडोमीटर (km)'], ['fuel', 'फ़्यूल (वैकल्पिक)']];
const REQUIRED = ['front', 'back', 'left', 'right', 'odometer'];

function Elapsed({ since }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  const mins = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 60000));
  return <span>{Math.floor(mins / 60)} घंटे {mins % 60} मिनट</span>;
}

function PhotoSet({ b, phase, onUploaded }) {
  const [previews, setPreviews] = useState({});
  const { busy, error, run } = useAction();
  const have = new Set(b.photos.filter((p) => p.phase === phase).map((p) => p.kind));
  async function fillDemo() {
    for (const [k, label] of KINDS) {
      if (have.has(k)) continue;
      const image = demoPhoto(label);
      const r = await run(() => post(`/driver/trips/${b.id}/photos`, { phase, kind: k, image }));
      if (!r) return;
      setPreviews((x) => ({ ...x, [k]: image }));
      onUploaded(r.booking);
    }
  }
  return (
    <>
      {DEMO && have.size < KINDS.length && (
        <button type="button" className="btn xs light" style={{ marginBottom: 8 }} disabled={busy} onClick={fillDemo}>🧪 डेमो फ़ोटो लगाएँ (कैमरा के बिना)</button>
      )}
      <div className="photo-grid">
        {KINDS.map(([k, label]) => (
          <PhotoSlot key={k} label={label} done={have.has(k)} preview={previews[k]} onPick={async (image) => {
            const r = await run(() => post(`/driver/trips/${b.id}/photos`, { phase, kind: k, image }));
            if (r) { setPreviews((x) => ({ ...x, [k]: image })); onUploaded(r.booking); }
          }} />
        ))}
      </div>
      <ErrorBox error={error} />
    </>
  );
}

export default function DriverTrip() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, error, loading, setData, reload } = usePoll(() => get(`/driver/trips/${id}`), 8000, [id]);
  const b = data?.booking;
  const setB = (booking) => setData({ booking });
  const [otp, setOtp] = useState('');
  const [selfie, setSelfie] = useState(null);
  const [paid, setPaid] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [toast, setToast] = useState(null);
  const act = useAction();

  if (loading && !b) return <Spinner />;
  if (!b) return <div className="content"><ErrorBox error={error} /></div>;

  const has = (phase) => new Set(b.photos.filter((p) => p.phase === phase).map((p) => p.kind));
  const startReady = REQUIRED.every((k) => has('start').has(k));
  const endReady = REQUIRED.every((k) => has('end').has(k));
  const mapsUrl = b.pickupLat != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${b.pickupLat},${b.pickupLng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.pickupAddress}, ${b.town}, ${b.districtName}, Rajasthan`)}`;

  return (
    <>
      <TopBar title={`ट्रिप #${b.id}`} back={() => nav('/d')} right={ACTIVE.includes(b.status) ? <SosButton bookingId={b.id} compact /> : null} />
      <main className="content">
        <div className="card">
          <div className="row between"><b>{TYPE[b.type]} · {durationText(b)}</b><StatusPill status={b.status} /></div>
          <div className="small">{fmtDate(b.startAt)}{b.isNight ? ' · 🌙 रात' : ''}</div>
          <div className="small">📍 {b.town}, {b.districtName} — {b.pickupAddress}</div>
          {b.destination && <div className="small">➡️ {b.destination}</div>}
          <div className="small muted">{b.vehicle.model} ({b.vehicle.reg}) · {GEAR[b.vehicle.gear]} · {CATEGORY[b.vehicle.category]}</div>
          <div className="hr" />
          <div className="row between">
            <div><b>{b.customer.name}</b>{b.customer.score ? <span className="small muted"> · ⭐ {b.customer.score}</span> : null}{b.customer.idVerified && <span className="pill ok" style={{ marginLeft: 6 }}>ID ✔</span>}</div>
            <span className="price" style={{ fontSize: 20 }}>{rupees(b.driverEarning)}</span>
          </div>
          {b.customer.phone && (
            <div className="grid2" style={{ marginTop: 10 }}>
              <a className="btn sm ghost" href={`tel:${b.customer.phone}`}>📞 ग्राहक को कॉल</a>
              <a className="btn sm ghost" href={mapsUrl} target="_blank" rel="noopener">🧭 रास्ता देखें</a>
            </div>
          )}
        </div>

        {b.status === 'assigned' && (
          <>
            {b.pickupLat != null && <div className="card"><MapView center={[b.pickupLat, b.pickupLng]} markers={[{ lat: b.pickupLat, lng: b.pickupLng, color: '#f59e0b', label: 'पिकअप' }]} /></div>}
            <ErrorBox error={act.error} />
            <button className="btn block" disabled={act.busy} onClick={async () => { const r = await act.run(() => post(`/driver/trips/${b.id}/arrived`)); if (r) setB(r.booking); }}>✅ मैं पहुँच गया</button>
          </>
        )}

        {b.status === 'arrived' && (
          <div className="card">
            <h3>ट्रिप शुरू करने से पहले</h3>
            <p className="small muted">1) गाड़ी की चारों तरफ़ और ओडोमीटर की फ़ोटो लें — पहले से कोई डेंट/खरोंच हो तो वो साफ़ दिखे।</p>
            <PhotoSet b={b} phase="start" onUploaded={setB} />
            <div className="hr" />
            <p className="small muted">2) अपनी लाइव सेल्फ़ी लें (आपकी पहचान के लिए)।</p>
            <div style={{ maxWidth: 140 }}>
              <PhotoSlot label="सेल्फ़ी" capture="user" done={!!selfie} preview={selfie} onPick={async (img) => setSelfie(img)} />
            </div>
            {DEMO && !selfie && <button type="button" className="btn xs light" style={{ marginTop: 8 }} onClick={() => setSelfie(demoPhoto('सेल्फ़ी'))}>🧪 डेमो सेल्फ़ी</button>}
            <div className="hr" />
            {b.demoOtp && (
              <div className="notice small">🧪 डेमो: ग्राहक की स्क्रीन पर OTP <b>{b.demoOtp}</b> है।{' '}
                <button type="button" className="btn xs light" onClick={() => setOtp(b.demoOtp)}>भरें</button></div>
            )}
            <Field label="3) ग्राहक से 4 अंकों का OTP पूछकर डालें">
              <input className="input" inputMode="numeric" maxLength={4} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} style={{ fontSize: 24, letterSpacing: 8, textAlign: 'center' }} />
            </Field>
            <ErrorBox error={act.error} />
            <button className="btn block" disabled={act.busy || !startReady || !selfie || otp.length !== 4} onClick={async () => {
              const r = await act.run(() => post(`/driver/trips/${b.id}/start`, { otp, selfie }));
              if (r) { setB(r.booking); setToast('ट्रिप शुरू! सुरक्षित चलाएँ 🙏'); }
            }}>▶️ ट्रिप शुरू करें</button>
          </div>
        )}

        {b.status === 'started' && (
          <div className="card">
            <div className="row between"><span>ट्रिप चलते हुए</span><b><Elapsed since={b.startedAt} /></b></div>
            <div className="small muted">बुक किया समय: {durationText(b)}{b.type !== 'outstation' ? ' (ज़्यादा समय का चार्ज अपने-आप जुड़ेगा)' : ''}</div>
            <div className="hr" />
            <h3>ट्रिप ख़त्म करते समय</h3>
            <p className="small muted">गाड़ी खड़ी करके फिर से चारों तरफ़ और ओडोमीटर की फ़ोटो लें।</p>
            <PhotoSet b={b} phase="end" onUploaded={setB} />
            <label className="check"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />ग्राहक से पेमेंट मिल गया ({b.paymentMethod === 'upi' ? 'UPI' : 'कैश'})</label>
            <ErrorBox error={act.error} />
            <button className="btn block" disabled={act.busy || !endReady} onClick={async () => {
              const r = await act.run(() => post(`/driver/trips/${b.id}/end`, { paymentReceived: paid }));
              if (r) { setB(r.booking); setToast(r.extraHours ? `ट्रिप पूरी। ${r.extraHours} घंटे एक्स्ट्रा जुड़े।` : 'ट्रिप पूरी हुई ✔'); }
            }}>⏹ ट्रिप ख़त्म करें</button>
          </div>
        )}

        {b.status === 'completed' && (
          <>
            <div className="card ok">
              <b>ट्रिप पूरी हुई ✔</b>
              <div className="kv"><span>ग्राहक से लेना है</span><b>{rupees(b.fare.total)}</b></div>
              <div className="kv"><span>आपकी कमाई</span><b>{rupees(b.driverEarning)}</b></div>
              {b.fare.extra > 0 && <div className="kv small"><span>(इसमें एक्स्ट्रा समय)</span><b>{rupees(b.fare.extra)}</b></div>}
            </div>
            <CustomerFeedback b={b} onDone={() => { setToast('फ़ीडबैक के लिए धन्यवाद'); reload(); }} />
          </>
        )}

        {ACTIVE.includes(b.status) && (
          <div className="stack" style={{ marginTop: 12 }}>
            {b.status !== 'started' && <button className="btn light block" onClick={() => setSheet('cancel')}>ट्रिप कैंसल करें</button>}
            <button className="btn danger block" onClick={() => setSheet('abort')}>🚩 संदिग्ध गतिविधि — ट्रिप छोड़ें</button>
            <button className="btn light block" onClick={() => setSheet('report')}>शिकायत/रिपोर्ट (ट्रिप जारी रखें)</button>
          </div>
        )}
      </main>
      {sheet === 'cancel' && <CancelSheet b={b} onClose={() => setSheet(null)} onDone={() => nav('/d')} />}
      {sheet === 'abort' && <AbortSheet b={b} onClose={() => setSheet(null)} onDone={() => { setSheet(null); reload(); setToast('रिपोर्ट भेज दी गई। आप सुरक्षित जगह जाएँ, टीम कॉल करेगी।'); }} />}
      {sheet === 'report' && <ReportSheet bookingId={b.id} role="driver" onClose={() => setSheet(null)} onDone={() => { setSheet(null); setToast('रिपोर्ट भेज दी गई'); }} />}
      <Toast msg={toast} onDone={() => setToast(null)} />
    </>
  );
}

function CancelSheet({ b, onClose, onDone }) {
  const [reason, setReason] = useState('गाड़ी ख़राब/टायर पंक्चर');
  const { busy, error, run } = useAction();
  return (
    <Sheet title="ट्रिप कैंसल करें?" onClose={onClose}>
      <div className="notice small">बार-बार कैंसल करने से आपकी रेटिंग और लेवल पर असर पड़ता है। बुकिंग दूसरे ड्राइवर को चली जाएगी।</div>
      <Field label="कारण">
        <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
          {['गाड़ी ख़राब/टायर पंक्चर', 'ग्राहक फ़ोन नहीं उठा रहे', 'ग्राहक ने कैंसल करने को कहा', 'तबीयत ख़राब', 'पता बहुत दूर है', 'अन्य'].map((r) => <option key={r}>{r}</option>)}
        </select>
      </Field>
      <ErrorBox error={error} />
      <button className="btn danger block" disabled={busy} onClick={async () => { if (await run(() => post(`/driver/trips/${b.id}/cancel`, { reason }))) onDone(); }}>हाँ, कैंसल करें</button>
    </Sheet>
  );
}

function AbortSheet({ b, onClose, onDone }) {
  const [category, setCategory] = useState('suspicious_goods');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState(null);
  const { busy, error, run } = useAction();
  return (
    <Sheet title="🚩 ट्रिप छोड़ें (सुरक्षा कारण)" onClose={onClose}>
      <p className="small">आप <b>बिना किसी पेनल्टी</b> के ट्रिप छोड़ सकते हैं। हमारी टीम को आपकी लोकेशन के साथ तुरंत अलर्ट जाएगा। पहले ख़ुद सुरक्षित जगह पहुँचें; ख़तरा हो तो 112 पर कॉल करें।</p>
      <Field label="कारण">
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="suspicious_goods">गाड़ी में संदिग्ध/ग़ैर-क़ानूनी सामान</option>
          <option value="customer_behaviour">ग्राहक का बुरा/धमकी भरा बर्ताव</option>
          <option value="forced_route">ग़लत रूट पर ज़बरदस्ती</option>
          <option value="vehicle_papers">गाड़ी के कागज़ात/नंबर में गड़बड़</option>
          <option value="other">अन्य</option>
        </select>
      </Field>
      <Field label="क्या देखा? (वैकल्पिक)"><textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} /></Field>
      <div style={{ maxWidth: 140 }}><PhotoSlot label="फ़ोटो (वैकल्पिक)" done={!!photo} preview={photo} onPick={async (img) => setPhoto(img)} /></div>
      <ErrorBox error={error} />
      <div className="stack" style={{ marginTop: 10 }}>
        <button className="btn danger block" disabled={busy} onClick={async () => {
          const pos = await getPosition(4000);
          if (await run(() => post(`/driver/trips/${b.id}/abort-safety`, { category, description, photo, ...(pos || {}) }))) onDone();
        }}>ट्रिप छोड़ें और रिपोर्ट भेजें</button>
        <a className="btn ghost block" href="tel:112">📞 112</a>
      </div>
    </Sheet>
  );
}

function CustomerFeedback({ b, onDone }) {
  const [rating, setRating] = useState(0);
  const [behaviour, setBehaviour] = useState('good');
  const [paymentOnTime, setPay] = useState(true);
  const [carCondition, setCar] = useState('ok');
  const [breakGiven, setBreak] = useState(true);
  const [suspicious, setSusp] = useState(false);
  const [comment, setComment] = useState('');
  const { busy, error, run } = useAction();
  if (b.myRating) return <div className="card small">आपने ग्राहक को {b.myRating.rating}⭐ दिए। धन्यवाद!</div>;
  return (
    <div className="card">
      <h3 className="center">ग्राहक कैसे थे?</h3>
      <Stars value={rating} onChange={setRating} />
      {rating > 0 && (
        <div style={{ marginTop: 10 }}>
          <Field label="बर्ताव"><Seg value={behaviour} onChange={setBehaviour} options={[['good', 'अच्छा'], ['ok', 'ठीक'], ['bad', 'बुरा']]} /></Field>
          <Field label="गाड़ी की हालत"><Seg value={carCondition} onChange={setCar} options={[['ok', 'ठीक थी'], ['issue', 'दिक़्क़त थी']]} /></Field>
          <label className="check"><input type="checkbox" checked={paymentOnTime} onChange={(e) => setPay(e.target.checked)} />समय पर पूरा पेमेंट मिला</label>
          <label className="check"><input type="checkbox" checked={breakGiven} onChange={(e) => setBreak(e.target.checked)} />खाने/आराम का ब्रेक मिला</label>
          <label className="check"><input type="checkbox" checked={suspicious} onChange={(e) => setSusp(e.target.checked)} />🚩 कुछ संदिग्ध लगा</label>
          <textarea className="input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="कुछ और बताना है?" maxLength={500} />
          <ErrorBox error={error} />
          <button className="btn block" style={{ marginTop: 10 }} disabled={busy} onClick={async () => {
            if (await run(() => post(`/driver/trips/${b.id}/rate`, { rating, behaviour, paymentOnTime, carCondition, breakGiven, suspicious, comment }))) onDone();
          }}>फ़ीडबैक भेजें</button>
        </div>
      )}
    </div>
  );
}
