import { useEffect } from 'react';
import { Route, Routes } from 'react-router-dom';
import { get, post } from '../api.js';
import { usePoll } from '../hooks.js';
import { ErrorBox, Spinner, TabBar } from '../components/ui.jsx';
import Onboarding from './Onboarding.jsx';
import DriverHome from './DriverHome.jsx';
import DriverTrip from './DriverTrip.jsx';
import Earnings from './Earnings.jsx';
import DriverProfile from './DriverProfile.jsx';

/** Sends the driver's GPS position while online or on a trip (needed for matching + live tracking). */
function LocationReporter({ active }) {
  useEffect(() => {
    if (!active || !navigator.geolocation) return undefined;
    let last = 0;
    const id = navigator.geolocation.watchPosition((p) => {
      if (Date.now() - last < 15000) return;
      last = Date.now();
      post('/driver/location', { lat: p.coords.latitude, lng: p.coords.longitude }).catch(() => {});
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [active]);
  return null;
}

export default function DriverApp() {
  const me = usePoll(() => get('/driver/me'), 30000);
  const trips = usePoll(() => get('/driver/trips'), 15000);
  if (me.loading && !me.data) return <Spinner />;
  if (!me.data) return <div className="shell content"><ErrorBox error={me.error} /></div>;
  const p = me.data.profile;
  if (p.kycStatus !== 'approved') return <Onboarding me={me.data} reload={me.reload} />;
  const hasActive = trips.data?.trips?.some((t) => ['assigned', 'arrived', 'started'].includes(t.status));
  return (
    <div className="shell">
      <LocationReporter active={p.online || hasActive} />
      <Routes>
        <Route index element={<DriverHome me={me.data} reloadMe={me.reload} trips={trips} />} />
        <Route path="trips/:id" element={<DriverTrip />} />
        <Route path="earnings" element={<Earnings />} />
        <Route path="profile" element={<DriverProfile me={me.data} reload={me.reload} />} />
      </Routes>
      <TabBar items={[
        { to: '/d', end: true, icon: '🏠', label: 'होम' },
        { to: '/d/earnings', icon: '💰', label: 'कमाई' },
        { to: '/d/profile', icon: '👤', label: 'प्रोफ़ाइल' },
      ]} />
    </div>
  );
}
