import { Route, Routes } from 'react-router-dom';
import { TabBar } from '../components/ui.jsx';
import Book from './Book.jsx';
import Trips from './Trips.jsx';
import TripDetail from './TripDetail.jsx';
import Cars from './Cars.jsx';
import Profile from './Profile.jsx';

export default function CustomerApp() {
  return (
    <div className="shell">
      <Routes>
        <Route index element={<Book />} />
        <Route path="trips" element={<Trips />} />
        <Route path="trips/:id" element={<TripDetail />} />
        <Route path="cars" element={<Cars />} />
        <Route path="profile" element={<Profile />} />
      </Routes>
      <TabBar items={[
        { to: '/c', end: true, icon: '🏠', label: 'बुकिंग' },
        { to: '/c/trips', icon: '🧾', label: 'मेरी ट्रिप' },
        { to: '/c/cars', icon: '🚗', label: 'गाड़ियाँ' },
        { to: '/c/profile', icon: '👤', label: 'प्रोफ़ाइल' },
      ]} />
    </div>
  );
}
