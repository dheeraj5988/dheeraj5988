import { NavLink, Route, Routes } from 'react-router-dom';
import { get } from '../api.js';
import { useAuth } from '../auth.jsx';
import { usePoll } from '../hooks.js';
import { Spinner, rupees } from '../components/ui.jsx';
import { DriverDetail, Drivers, CustomerDetail, Customers } from './People.jsx';
import { BookingDetail, Bookings } from './Bookings.jsx';
import { Alerts, Calls, Placements, Settlements } from './Ops.jsx';
import { Audit, Blacklist, Coupons, Settings } from './Config.jsx';

function Dashboard() {
  const { data } = usePoll(() => get('/admin/dashboard'), 15000);
  if (!data) return <Spinner />;
  const k = [
    ['आज की बुकिंग', data.bookingsToday], ['आज पूरी ट्रिप', data.completedToday.n], ['आज का किराया', rupees(data.completedToday.revenue)],
    ['आज कंपनी की कमाई', rupees(data.completedToday.platform)], ['चालू ट्रिप', data.activeTrips], ['ड्राइवर का इंतज़ार', data.waiting],
    ['ऑनलाइन ड्राइवर', data.onlineDrivers], ['अप्रूव्ड ड्राइवर', data.approvedDrivers], ['कुल ग्राहक', data.customers],
    ['औसत ड्राइवर रेटिंग', data.avgDriverRating ? `${data.avgDriverRating} ⭐` : '—'],
  ];
  return (
    <>
      <h1>डैशबोर्ड</h1>
      {(data.openSos > 0) && <div className="error">🆘 {data.openSos} SOS अलर्ट खुले हैं — <NavLink to="/admin/alerts">तुरंत देखें</NavLink></div>}
      <div className="kpis">
        {k.map(([l, v]) => <div className="kpi" key={l}><div className="v">{v}</div><div className="l">{l}</div></div>)}
      </div>
      <div className="kpis">
        <NavLink to="/admin/drivers?status=under_review" className="kpi list-item"><div className="v">{data.pendingKyc}</div><div className="l">ड्राइवर KYC बाक़ी →</div></NavLink>
        <NavLink to="/admin/customers?idStatus=pending" className="kpi list-item"><div className="v">{data.pendingCustomerId}</div><div className="l">ग्राहक ID बाक़ी →</div></NavLink>
        <NavLink to="/admin/alerts" className="kpi list-item"><div className="v">{data.openAlerts}</div><div className="l">खुले अलर्ट →</div></NavLink>
        <NavLink to="/admin/placements" className="kpi list-item"><div className="v">{data.newPlacements}</div><div className="l">नई मंथली रिक्वेस्ट →</div></NavLink>
      </div>
      <h3>ज़िलेवार स्थिति (पिछले 7 दिन)</h3>
      <div className="table-wrap" style={{ marginBottom: 16 }}>
        <table className="t">
          <thead><tr><th>ज़िला</th><th>अप्रूव्ड ड्राइवर</th><th>अभी ऑनलाइन</th><th>बुकिंग</th><th>ड्राइवर नहीं मिला</th></tr></thead>
          <tbody>
            {data.byDistrict.map((d) => (
              <tr key={d.key}>
                <td>{d.name}</td><td>{d.drivers}</td><td>{d.online}</td><td>{d.bookings7d}</td>
                <td>{d.noDriver7d > 0 ? <span className="pill danger">{d.noDriver7d}</span> : 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">“ड्राइवर नहीं मिला” ज़्यादा हो तो उस ज़िले में और ड्राइवर जोड़ने की ज़रूरत है।</p>
      {data.last7.length > 0 && (
        <>
          <h3>पिछले 7 दिन</h3>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>दिन</th><th>पूरी ट्रिप</th><th>किराया</th></tr></thead>
              <tbody>{data.last7.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.trips}</td><td>{rupees(d.revenue)}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

export default function AdminApp() {
  const { signOut, user } = useAuth();
  const dash = usePoll(() => get('/admin/dashboard'), 30000);
  const d = dash.data;
  const links = [
    ['/admin', 'डैशबोर्ड', null, true],
    ['/admin/alerts', '🚨 अलर्ट', d?.openAlerts],
    ['/admin/bookings', 'बुकिंग', d?.waiting],
    ['/admin/drivers', 'ड्राइवर', d?.pendingKyc],
    ['/admin/customers', 'ग्राहक', d?.pendingCustomerId],
    ['/admin/calls', 'फ़ीडबैक कॉल'],
    ['/admin/placements', 'मंथली ड्राइवर', d?.newPlacements],
    ['/admin/settlements', 'ड्राइवर हिसाब'],
    ['/admin/coupons', 'कूपन'],
    ['/admin/blacklist', 'ब्लैकलिस्ट'],
    ['/admin/settings', 'कीमतें / सेटिंग'],
    ['/admin/audit', 'एक्टिविटी लॉग'],
  ];
  return (
    <div className="admin">
      <nav className="admin-nav">
        <div className="brand">DriveSaathi<div className="tiny" style={{ fontWeight: 400, opacity: .7 }}>मैनेजमेंट · {user.phone}</div></div>
        {links.map(([to, label, badge, end]) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')}>
            <span>{label}</span>{badge > 0 && <span className="badge">{badge}</span>}
          </NavLink>
        ))}
        <a href="#" onClick={(e) => { e.preventDefault(); signOut(); }}>लॉग आउट</a>
      </nav>
      <main className="admin-main">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="alerts" element={<Alerts onChange={dash.reload} />} />
          <Route path="bookings" element={<Bookings />} />
          <Route path="bookings/:id" element={<BookingDetail />} />
          <Route path="drivers" element={<Drivers />} />
          <Route path="drivers/:id" element={<DriverDetail onChange={dash.reload} />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/:id" element={<CustomerDetail onChange={dash.reload} />} />
          <Route path="calls" element={<Calls />} />
          <Route path="placements" element={<Placements onChange={dash.reload} />} />
          <Route path="settlements" element={<Settlements />} />
          <Route path="coupons" element={<Coupons />} />
          <Route path="blacklist" element={<Blacklist />} />
          <Route path="settings" element={<Settings />} />
          <Route path="audit" element={<Audit />} />
        </Routes>
      </main>
    </div>
  );
}
