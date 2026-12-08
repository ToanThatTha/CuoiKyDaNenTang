import { Navigate, Route, Routes } from 'react-router-dom';
import { Result, Spin } from 'antd';
import { useAuth } from './auth/AuthContext';
import AdminLayout, { NAV } from './components/AdminLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Schedule from './pages/Schedule';
import Bookings from './pages/Bookings';
import Payments from './pages/Payments';
import Customers from './pages/Customers';
import SupportRequests from './pages/SupportRequests';
import Venues from './pages/Venues';
import Blocks from './pages/Blocks';
import Pricing from './pages/Pricing';
import Promotions from './pages/Promotions';
import Reports from './pages/Reports';
import Reviews from './pages/Reviews';
import Staff from './pages/Staff';
import AuditLogs from './pages/AuditLogs';
import Settings from './pages/Settings';

function Guard({ perm, children }) {
  const { can } = useAuth();
  if (perm && !can(...perm)) return <Result status="403" title="Không có quyền" subTitle="Tài khoản của bạn không được phép truy cập trang này." />;
  return children;
}

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spin fullscreen />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

/** Trang đầu tiên mà người dùng có quyền */
function Home() {
  const { can } = useAuth();
  if (can('reports.view')) return <Dashboard />;
  const first = NAV.find((n) => n.key && n.key !== '/' && can(...n.perm));
  return first ? <Navigate to={first.key} replace /> : <Result status="403" title="Tài khoản chưa được cấp quyền" />;
}

const PAGES = [
  ['/schedule', Schedule], ['/bookings', Bookings], ['/payments', Payments], ['/customers', Customers], ['/support', SupportRequests],
  ['/venues', Venues], ['/blocks', Blocks], ['/pricing', Pricing], ['/promotions', Promotions], ['/reports', Reports],
  ['/reviews', Reviews], ['/staff', Staff], ['/audit-logs', AuditLogs], ['/settings', Settings],
];

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected><AdminLayout /></Protected>}>
        <Route index element={<Home />} />
        {PAGES.map(([path, Page]) => (
          <Route key={path} path={path} element={<Guard perm={NAV.find((n) => n.key === path)?.perm}><Page /></Guard>} />
        ))}
        <Route path="*" element={<Result status="404" title="Không tìm thấy trang" />} />
      </Route>
    </Routes>
  );
}
