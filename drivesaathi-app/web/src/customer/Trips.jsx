import { Link } from 'react-router-dom';
import { get } from '../api.js';
import { usePoll } from '../hooks.js';
import { Empty, ErrorBox, Spinner, StatusPill, TopBar, TYPE, durationText, fmtDate, rupees } from '../components/ui.jsx';

export default function Trips() {
  const { data, error, loading } = usePoll(() => get('/customer/bookings'), 10000);
  return (
    <>
      <TopBar title="मेरी ट्रिप" />
      <main className="content">
        {loading && !data && <Spinner />}
        <ErrorBox error={error} />
        {data?.bookings.length === 0 && <Empty icon="🧾">अभी कोई ट्रिप नहीं। <Link to="/c">पहली बुकिंग करें</Link></Empty>}
        {data?.bookings.map((b) => (
          <Link key={b.id} to={`/c/trips/${b.id}`} className="card list-item">
            <div className="row between">
              <b>{TYPE[b.type]} · {durationText(b)}</b>
              <StatusPill status={b.status} />
            </div>
            <div className="small muted">{fmtDate(b.startAt)} · {b.town}</div>
            <div className="row between small">
              <span className="ellipsis">{b.vehicle?.model}{b.driver ? ` · ${b.driver.name}` : ''}</span>
              <b>{rupees(b.fare.total)}</b>
            </div>
          </Link>
        ))}
      </main>
    </>
  );
}
