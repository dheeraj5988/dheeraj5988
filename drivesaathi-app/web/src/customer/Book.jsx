import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, post } from '../api.js';
import { useAuth, useConfig } from '../auth.jsx';
import { getPosition, usePoll, useAction } from '../hooks.js';
import { CATEGORY, ErrorBox, Field, GEAR, Seg, Sheet, Spinner, TopBar, rupees } from '../components/ui.jsx';
import { AddCarForm } from './Cars.jsx';
import { PlacementForm } from './Profile.jsx';

const LAST_AREA = 'ds_last_area';
function readLastArea() {
  try { return JSON.parse(localStorage.getItem(LAST_AREA)) || {}; } catch { return {}; }
}

/** Value for <input type="datetime-local"> one hour from now, rounded to 15 minutes. */
function defaultLater() {
  const d = new Date(Date.now() + 60 * 60000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function Book() {
  const { user } = useAuth();
  const cfg = useConfig();
  const nav = useNavigate();
  const cars = usePoll(() => get('/customer/vehicles'));
  const favs = usePoll(() => get('/customer/favorites'));
  const districts = cfg?.districts || [];
  const last = readLastArea();

  const [vehicleId, setVehicleId] = useState(null);
  const [type, setType] = useState('hourly');
  const [hours, setHours] = useState(4);
  const [days, setDays] = useState(1);
  const [when, setWhen] = useState('now');
  const [later, setLater] = useState(defaultLater());
  const [district, setDistrict] = useState(last.district || districts.find((d) => d.primary)?.key || districts[0]?.key || '');
  const [town, setTown] = useState(last.town || '');
  const [pickupAddress, setPickupAddress] = useState(last.address || '');
  const [pos, setPos] = useState(null);
  const [destination, setDestination] = useState('');
  const [protection, setProtection] = useState(true);
  const [femaleDriver, setFemaleDriver] = useState(false);
  const [preferredDriverId, setPreferredDriverId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [coupon, setCoupon] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState(null);
  const [placement, setPlacement] = useState(false);
  const [locating, setLocating] = useState(false);
  const { busy, error, run } = useAction();

  const vehicles = cars.data?.vehicles || [];
  useEffect(() => { if (!vehicleId && vehicles.length) setVehicleId(vehicles[0].id); }, [vehicles, vehicleId]);
  const towns = useMemo(() => districts.find((d) => d.key === district)?.towns || [], [districts, district]);
  useEffect(() => { if (towns.length && !towns.includes(town)) setTown(towns[0]); }, [towns, town]);

  const startAt = when === 'now' ? null : new Date(later).toISOString();
  const effHours = type === 'day' ? (hours === 12 ? 12 : 8) : hours;

  // Live price from the server (the server is the only source of truth for prices).
  useEffect(() => {
    if (!vehicleId) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const r = await post('/customer/quote', { type, hours: effHours, days, vehicleId, protection, coupon: appliedCoupon, startAt });
        if (alive) { setQuote(r); setQuoteErr(null); }
      } catch (e) { if (alive) { setQuote(null); setQuoteErr(e.message); } }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [vehicleId, type, effHours, days, protection, appliedCoupon, startAt]);

  function pickPopular(p) {
    setType(p.type);
    setHours(p.hours);
    setDestination(p.destination);
  }

  async function locate() {
    setLocating(true);
    const p = await getPosition();
    setLocating(false);
    if (p) setPos(p); else alert('लोकेशन नहीं मिली। फ़ोन की लोकेशन (GPS) चालू करके दोबारा कोशिश करें।');
  }

  async function book() {
    const r = await run(() => post('/customer/bookings', {
      type, hours: effHours, days, vehicleId, startAt, district, town, pickupAddress,
      pickupLat: pos?.lat, pickupLng: pos?.lng, destination, protection, femaleDriver,
      preferredDriverId: preferredDriverId || undefined, paymentMethod, coupon: appliedCoupon,
    }));
    if (r) {
      try { localStorage.setItem(LAST_AREA, JSON.stringify({ district, town, address: pickupAddress })); } catch { /* ignore */ }
      nav(`/c/trips/${r.booking.id}`);
    }
  }

  if (cars.loading && !cars.data) return <><TopBar title="DriveSaathi" /><Spinner /></>;

  const q = quote?.quote;
  return (
    <>
      <TopBar title={`नमस्ते${user.name ? `, ${user.name}` : ''} 👋`} sub="ड्राइवर बुक करें" />
      <main className="content">
        {!user.name && (
          <div className="card warn">बुकिंग से पहले <Link to="/c/profile">प्रोफ़ाइल</Link> में अपना नाम भरें।</div>
        )}

        {vehicles.length === 0 ? (
          <div className="card">
            <h3>🚗 पहले अपनी गाड़ी जोड़ें</h3>
            <AddCarForm onAdded={(id) => { cars.reload(); setVehicleId(id); }} />
          </div>
        ) : (
          <>
            {cfg?.popularTrips?.length > 0 && (
              <>
                <div className="section-title">लोकप्रिय ट्रिप</div>
                <div className="row" style={{ overflowX: 'auto', paddingBottom: 4, gap: 8 }}>
                  {cfg.popularTrips.map((p) => (
                    <button key={p.key} className="btn xs light" style={{ whiteSpace: 'nowrap' }} onClick={() => pickPopular(p)}>{p.name}</button>
                  ))}
                </div>
              </>
            )}

            <div className="card" style={{ marginTop: 12 }}>
              <Field label="गाड़ी">
                <select className="input" value={vehicleId || ''} onChange={(e) => setVehicleId(Number(e.target.value))}>
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.model} · {v.reg} · {GEAR[v.gear]} · {CATEGORY[v.category]}</option>)}
                </select>
              </Field>
              <Field label="बुकिंग का प्रकार">
                <Seg value={type} onChange={(v) => { if (v === 'monthly') { setPlacement(true); return; } setType(v); if (v === 'day') setHours(8); }}
                  options={[['hourly', 'घंटे'], ['day', 'पूरा दिन'], ['outstation', 'आउटस्टेशन'], ['monthly', 'मंथली']]} />
              </Field>
              {type === 'hourly' && (
                <Field label={`कितने घंटे? — ${hours} घंटे`}>
                  <input type="range" min="2" max="12" value={hours} onChange={(e) => setHours(Number(e.target.value))} style={{ width: '100%', accentColor: 'var(--brand)' }} aria-label="घंटे" />
                </Field>
              )}
              {type === 'day' && <Field label="पूरा दिन"><Seg value={effHours} onChange={setHours} options={[[8, '8 घंटे'], [12, '12 घंटे']]} /></Field>}
              {type === 'outstation' && (
                <Field label="कितने दिन?"><Seg value={days} onChange={setDays} options={[1, 2, 3, 4, 5].map((d) => [d, `${d} दिन`])} /></Field>
              )}
              <Field label="कब?">
                <Seg value={when} onChange={setWhen} options={[['now', 'अभी'], ['later', 'बाद में']]} />
              </Field>
              {when === 'later' && <input className="input" type="datetime-local" value={later} onChange={(e) => setLater(e.target.value)} />}
            </div>

            <div className="card">
              <div className="grid2">
                <Field label="ज़िला">
                  <select className="input" value={district} onChange={(e) => setDistrict(e.target.value)}>
                    {districts.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
                  </select>
                </Field>
                <Field label="शहर / क़स्बा">
                  <select className="input" value={town} onChange={(e) => setTown(e.target.value)}>
                    {towns.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="पिकअप पता (गाड़ी कहाँ खड़ी है)">
                <textarea className="input" value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} placeholder="मकान नंबर, मोहल्ला/कॉलोनी, पास का लैंडमार्क" maxLength={200} rows={2} />
              </Field>
              <button type="button" className="btn xs light" onClick={locate} disabled={locating}>
                {locating ? 'लोकेशन ले रहे हैं…' : pos ? '📍 लोकेशन जुड़ गई ✔' : '📍 मेरी लोकेशन जोड़ें'}
              </button>
              <div style={{ height: 10 }} />
              <Field label={type === 'outstation' ? 'कहाँ जाना है? (ज़रूरी)' : 'कहाँ जाना है? (वैकल्पिक)'}>
                <input className="input" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="जैसे खाटूश्यामजी, जयपुर SMS अस्पताल" maxLength={200} />
              </Field>
            </div>

            <div className="card">
              <label className="check"><input type="checkbox" checked={protection} onChange={(e) => setProtection(e.target.checked)} />
                <span>ट्रिप प्रोटेक्शन (+{rupees(cfg?.pricing?.protectionFee)}) <span className="tiny muted">— गाड़ी में डैमेज की स्थिति में मदद</span></span></label>
              <label className="check"><input type="checkbox" checked={femaleDriver} onChange={(e) => setFemaleDriver(e.target.checked)} />
                <span>महिला ड्राइवर चाहिए</span></label>
              {favs.data?.favorites?.length > 0 && (
                <Field label="पसंदीदा ड्राइवर (पहले उन्हें रिक्वेस्ट जाएगी)">
                  <select className="input" value={preferredDriverId} onChange={(e) => setPreferredDriverId(e.target.value)}>
                    <option value="">कोई भी वेरिफ़ाइड ड्राइवर</option>
                    {favs.data.favorites.map((f) => <option key={f.id} value={f.id}>❤️ {f.name} {f.rating ? `· ⭐${f.rating}` : ''}</option>)}
                  </select>
                </Field>
              )}
              <Field label="पेमेंट"><Seg value={paymentMethod} onChange={setPaymentMethod} options={[['cash', '💵 कैश'], ['upi', '📱 UPI']]} /></Field>
              <Field label="कूपन">
                <div className="row">
                  <input className="input" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="जैसे WELCOME" maxLength={20} />
                  {appliedCoupon
                    ? <button type="button" className="btn sm light" onClick={() => { setAppliedCoupon(''); setCoupon(''); }}>हटाएँ</button>
                    : <button type="button" className="btn sm" disabled={!coupon} onClick={() => setAppliedCoupon(coupon.trim())}>लगाएँ</button>}
                </div>
              </Field>
              {quote?.couponError && <div className="error small">{quote.couponError}</div>}
              {quote?.couponCode && <div className="success small">कूपन {quote.couponCode} लग गया ✔</div>}
            </div>

            <div className="card">
              {quoteErr && <ErrorBox error={quoteErr} />}
              {q && (
                <>
                  <div className="row between"><span>कुल अनुमानित कीमत</span><span className="price">{rupees(q.total)}</span></div>
                  <div className="hr" />
                  <div className="kv small"><span>{type === 'outstation' ? `${q.days} दिन ड्राइवर` : `${q.hours} घंटे ड्राइवर`}</span><b>{rupees(q.base)}</b></div>
                  {q.food > 0 && <div className="kv small"><span>ड्राइवर का खाना</span><b>{rupees(q.food)}</b></div>}
                  <div className="kv small"><span>बुकिंग फ़ीस</span><b>{rupees(q.bookingFee)}</b></div>
                  {q.nightCharge > 0 && <div className="kv small"><span>🌙 रात का चार्ज (10 बजे–6 बजे)</span><b>{rupees(q.nightCharge)}</b></div>}
                  {q.protectionFee > 0 && <div className="kv small"><span>ट्रिप प्रोटेक्शन</span><b>{rupees(q.protectionFee)}</b></div>}
                  {q.discount > 0 && <div className="kv small" style={{ color: 'var(--ok)' }}><span>छूट</span><b>− {rupees(q.discount)}</b></div>}
                  {type !== 'outstation' && <p className="tiny muted">तय समय से ज़्यादा रुकने पर {rupees(cfg?.pricing?.extraHourRate)}/घंटा (15 मिनट की छूट)।</p>}
                  {type === 'outstation' && <p className="tiny muted">रात रुकने की व्यवस्था (कमरा/सोने की जगह) ग्राहक करेंगे।</p>}
                </>
              )}
              {quote?.needsIdVerification && (
                <div className="notice small">रात और आउटस्टेशन ट्रिप के लिए पहले <Link to="/c/profile">प्रोफ़ाइल में ID वेरिफ़ाई</Link> कराएँ। (सुरक्षा नियम)</div>
              )}
              <ErrorBox error={error} />
              <button className="btn block" disabled={busy || !q || !pickupAddress.trim() || !user.name || quote?.needsIdVerification || (type === 'outstation' && !destination.trim())} onClick={book}>
                {busy ? 'बुक कर रहे हैं…' : 'ड्राइवर बुक करें'}
              </button>
            </div>
          </>
        )}
      </main>
      {placement && (
        <Sheet title="मंथली / परमानेंट ड्राइवर" onClose={() => setPlacement(false)}>
          <PlacementForm onDone={() => setPlacement(false)} />
        </Sheet>
      )}
    </>
  );
}
