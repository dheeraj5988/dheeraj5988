import { useParams } from 'react-router-dom';
import { get } from '../api.js';
import { usePoll } from '../hooks.js';
import { ErrorBox, Spinner, StatusPill, TopBar, fmtDate } from '../components/ui.jsx';
import { MapView } from '../components/media.jsx';

/** Public trip-sharing page for family members (no login, limited details). */
export default function Track() {
  const { token } = useParams();
  const { data, error, loading } = usePoll(() => get(`/public/track/${token}`), 15000, [token]);
  return (
    <div className="shell">
      <TopBar title="लाइव ट्रिप" sub="DriveSaathi" />
      <main className="content">
        {loading && !data && <Spinner />}
        <ErrorBox error={error} />
        {data?.expired && <div className="card center">यह ट्रिप अब चालू नहीं है, इसलिए लिंक बंद हो गया है।</div>}
        {data && !data.expired && (
          <>
            <div className="card">
              <div className="row between"><b>{data.vehicle.model}</b><StatusPill status={data.status} /></div>
              <div className="small muted">गाड़ी: {data.vehicle.reg} · ड्राइवर: {data.driverFirstName || '—'}</div>
              <div className="small">पिकअप: {data.pickupAddress}{data.destination ? ` → ${data.destination}` : ''}</div>
              {data.startedAt && <div className="small muted">ट्रिप शुरू: {fmtDate(data.startedAt)}</div>}
            </div>
            {data.location ? (
              <>
                <MapView center={[data.location.lat, data.location.lng]} markers={[{ ...data.location, label: 'गाड़ी' }]} height={320} />
                <p className="tiny muted">आख़िरी लोकेशन: {fmtDate(data.location.at)} · हर 15 सेकंड में अपडेट</p>
              </>
            ) : <div className="card small muted">लोकेशन अभी उपलब्ध नहीं है।</div>}
            <a className="btn danger block" href="tel:112">🆘 इमरजेंसी 112</a>
          </>
        )}
      </main>
    </div>
  );
}
