import { Link } from 'react-router-dom';
import { get } from '../api.js';
import { usePoll } from '../hooks.js';
import { Empty, Spinner, StatusPill, TopBar, TYPE, durationText, fmtDate, rupees } from '../components/ui.jsx';

export default function Earnings() {
  const e = usePoll(() => get('/driver/earnings'), 60000);
  const t = usePoll(() => get('/driver/trips'));
  if (!e.data) return <><TopBar title="मेरी कमाई" /><Spinner /></>;
  const d = e.data;
  return (
    <>
      <TopBar title="मेरी कमाई" />
      <main className="content">
        <div className="grid3">
          {[['आज', d.today], ['इस हफ़्ते', d.week], ['कुल', d.all]].map(([l, x]) => (
            <div key={l} className="card center" style={{ marginBottom: 0, padding: 10 }}>
              <div className="tiny muted">{l}</div>
              <b style={{ fontSize: 18, color: 'var(--brand)' }}>{rupees(x.earning)}</b>
              <div className="tiny muted">{x.trips} ट्रिप</div>
            </div>
          ))}
        </div>
        <div className={`card ${d.duesToPlatform > 0 ? 'warn' : 'ok'}`} style={{ marginTop: 12 }}>
          <div className="row between"><b>कंपनी का हिस्सा (बाक़ी)</b><b>{rupees(Math.max(0, d.duesToPlatform))}</b></div>
          <p className="small" style={{ marginBottom: 0 }}>
            अभी ग्राहक पूरा किराया सीधे आपको देते हैं। उसमें से कंपनी का कमीशन, बुकिंग फ़ीस और प्रोटेक्शन फ़ीस हर हफ़्ते कंपनी के UPI पर जमा करें।
            {d.duesToPlatform < 0 && <> कंपनी को आपको <b>{rupees(-d.duesToPlatform)}</b> देने हैं (जैसे कूपन वाली ट्रिप)।</>}
          </p>
        </div>
        {d.settlements.length > 0 && (
          <div className="card">
            <h3>जमा/भुगतान</h3>
            {d.settlements.map((s, i) => (
              <div key={i} className="kv small"><span>{fmtDate(s.created_at + 'Z', false)} · {s.direction === 'driver_to_platform' ? 'आपने जमा किया' : 'कंपनी ने दिया'}{s.note ? ` · ${s.note}` : ''}</span><b>{rupees(s.amount)}</b></div>
            ))}
          </div>
        )}
        <div className="section-title">ट्रिप हिस्ट्री</div>
        {t.data?.trips.length === 0 && <Empty icon="🚗">अभी कोई ट्रिप नहीं</Empty>}
        {t.data?.trips.map((b) => (
          <Link key={b.id} to={`/d/trips/${b.id}`} className="card list-item">
            <div className="row between"><b>#{b.id} · {TYPE[b.type]} · {durationText(b)}</b><StatusPill status={b.status} /></div>
            <div className="row between small"><span className="muted">{fmtDate(b.startAt)} · {b.town}</span><b>{rupees(b.driverEarning)}</b></div>
          </Link>
        ))}
      </main>
    </>
  );
}
