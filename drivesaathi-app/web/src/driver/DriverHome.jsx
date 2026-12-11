import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, post } from '../api.js';
import { getPosition, usePoll, useAction } from '../hooks.js';
import { CATEGORY, ErrorBox, GEAR, LEVEL, StatusPill, Toast, TopBar, TYPE, fmtDate, rupees } from '../components/ui.jsx';

const ACTIVE = ['assigned', 'arrived', 'started'];

export default function DriverHome({ me, reloadMe, trips }) {
  const nav = useNavigate();
  const p = me.profile;
  const [online, setOnline] = useState(p.online);
  const toggle = useAction();
  const reqs = usePoll(() => (online ? get('/driver/requests') : Promise.resolve({ requests: [] })), online ? 5000 : 0, [online]);
  const earn = usePoll(() => get('/driver/earnings'), 60000);
  const [toast, setToast] = useState(null);
  const act = useAction();
  const seen = useRef(new Set());

  // Vibrate when a new booking request appears.
  useEffect(() => {
    const list = reqs.data?.requests || [];
    const fresh = list.some((r) => !seen.current.has(r.id));
    list.forEach((r) => seen.current.add(r.id));
    if (fresh && navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }, [reqs.data]);

  async function setOnlineState(v) {
    const pos = v ? await getPosition(6000) : null;
    const r = await toggle.run(() => post('/driver/online', { online: v, ...(pos || {}) }));
    if (r) { setOnline(r.online); reloadMe(); if (v && !pos) setToast('लोकेशन चालू करें ताकि पास की बुकिंग पहले मिलें'); }
  }

  const active = (trips.data?.trips || []).filter((t) => ACTIVE.includes(t.status));
  const suspended = me.user.status !== 'active';

  return (
    <>
      <TopBar title={me.user.name} sub={`${LEVEL[p.level]} Saathi · ${me.user.rating ? '⭐ ' + me.user.rating : 'नई प्रोफ़ाइल'} · ${p.tripsCompleted} ट्रिप`} />
      <main className="content">
        {suspended && <div className="error">आपका अकाउंट अभी रोका गया है: {me.user.statusReason || 'सपोर्ट से संपर्क करें'}</div>}
        <div className="card row">
          <div className="grow">
            <b>{online ? 'आप ऑनलाइन हैं 🟢' : 'आप ऑफ़लाइन हैं'}</b>
            <div className="small muted">{online ? 'आपके ज़िले की बुकिंग यहाँ दिखेंगी' : 'बुकिंग पाने के लिए ऑनलाइन हों'}</div>
          </div>
          <button className={`toggle${online ? ' on' : ''}`} aria-pressed={online} aria-label="ऑनलाइन/ऑफ़लाइन"
            disabled={toggle.busy || suspended} onClick={() => setOnlineState(!online)} />
        </div>
        <ErrorBox error={toggle.error} />

        <div className="grid2">
          <div className="card" style={{ marginBottom: 0 }}><div className="tiny muted">आज की कमाई</div><b className="price" style={{ fontSize: 22 }}>{rupees(earn.data?.today.earning)}</b></div>
          <div className="card" style={{ marginBottom: 0 }}><div className="tiny muted">इस हफ़्ते</div><b className="price" style={{ fontSize: 22 }}>{rupees(earn.data?.week.earning)}</b></div>
        </div>

        {active.length > 0 && <div className="section-title">चालू ट्रिप</div>}
        {active.map((t) => (
          <Link key={t.id} to={`/d/trips/${t.id}`} className="card list-item" style={{ border: '2px solid var(--brand)' }}>
            <div className="row between"><b>#{t.id} · {t.customer?.name}</b><StatusPill status={t.status} /></div>
            <div className="small">{fmtDate(t.startAt)} · {t.town} — {t.pickupAddress}</div>
            <div className="small muted">{t.vehicle?.model} · {GEAR[t.vehicle?.gear]}</div>
            <div className="btn sm block" style={{ marginTop: 8 }}>ट्रिप खोलें →</div>
          </Link>
        ))}

        {online && (
          <>
            <div className="section-title">नई बुकिंग {reqs.data?.requests?.length ? `(${reqs.data.requests.length})` : ''}</div>
            {reqs.data?.requests?.length === 0 && <div className="card center muted small">अभी कोई बुकिंग नहीं। ऐप खुला रखें — नई बुकिंग आते ही फ़ोन वाइब्रेट होगा।</div>}
            <ErrorBox error={act.error} />
            {reqs.data?.requests?.map((r) => (
              <div key={r.id} className="card" style={{ border: r.preferred ? '2px solid var(--accent)' : undefined }}>
                {r.preferred && <div className="pill warn" style={{ marginBottom: 6 }}>❤️ ग्राहक ने आपको पसंदीदा ड्राइवर चुना है</div>}
                <div className="row between">
                  <b>{TYPE[r.type]} · {r.type === 'outstation' ? `${r.days} दिन` : `${r.hours} घंटे`}</b>
                  <span className="price" style={{ fontSize: 22 }}>{rupees(r.earning)}</span>
                </div>
                <div className="small">{r.isNow ? '⚡ अभी' : `🗓 ${fmtDate(r.startAt)}`}{r.isNight ? ' · 🌙 रात' : ''} · {r.paymentMethod === 'upi' ? 'UPI' : 'कैश'}</div>
                <div className="small">📍 {r.town}{r.distanceKm != null ? ` (${r.distanceKm} km दूर)` : ''} — {r.pickupAddress}</div>
                {r.destination && <div className="small">➡️ {r.destination}</div>}
                <div className="small muted">{r.vehicle.model} · {GEAR[r.vehicle.gear]} · {CATEGORY[r.vehicle.category]}</div>
                <div className="grid2" style={{ marginTop: 10 }}>
                  <button className="btn light" disabled={act.busy} onClick={async () => { if (await act.run(() => post(`/driver/requests/${r.id}/decline`))) reqs.reload(); }}>मना करें</button>
                  <button className="btn" disabled={act.busy} onClick={async () => {
                    const res = await act.run(() => post(`/driver/requests/${r.id}/accept`));
                    if (res) { trips.reload(); nav(`/d/trips/${r.id}`); } else reqs.reload();
                  }}>स्वीकार करें</button>
                </div>
              </div>
            ))}
          </>
        )}

        {(earn.data?.duesToPlatform || 0) > 0 && (
          <div className="card warn small">कंपनी का हिस्सा बाक़ी: <b>{rupees(earn.data.duesToPlatform)}</b> — हर हफ़्ते जमा करें। <Link to="/d/earnings">विवरण</Link></div>
        )}
      </main>
      <Toast msg={toast} onDone={() => setToast(null)} />
    </>
  );
}
