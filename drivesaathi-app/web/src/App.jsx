import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { Spinner } from './components/ui.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Track from './pages/Track.jsx';
import CustomerApp from './customer/CustomerApp.jsx';
import DriverApp from './driver/DriverApp.jsx';
import AdminApp from './admin/AdminApp.jsx';
import { DEMO, DemoSwitcher } from './demo/DemoUI.jsx';

const HOME = { customer: '/c', driver: '/d', admin: '/admin' };

function Guard({ role, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to={`/login?role=${role}`} replace />;
  if (user.role !== role) return <Navigate to={HOME[user.role]} replace />;
  return children;
}

export default function App() {
  const { ready, user } = useAuth();
  if (!ready) return <Spinner />;
  return (
    <>
    {DEMO && user && <DemoSwitcher />}
    <Routes>
      <Route path="/" element={user ? <Navigate to={HOME[user.role]} replace /> : <Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/t/:token" element={<Track />} />
      <Route path="/c/*" element={<Guard role="customer"><CustomerApp /></Guard>} />
      <Route path="/d/*" element={<Guard role="driver"><DriverApp /></Guard>} />
      <Route path="/admin/*" element={<Guard role="admin"><AdminApp /></Guard>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
