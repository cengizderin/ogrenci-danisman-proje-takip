import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homePath, useAuth } from '../auth.jsx';

// Oturum ve rol kontrolü (FR-01). Asıl yetki kontrolü sunucudadır (NFR-02); bu yalnızca yönlendirmedir.
export default function RequireAuth({ role }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.status === 'loading') return <p className="muted" role="status">Yükleniyor…</p>;
  if (auth.status !== 'authenticated') return <Navigate to="/giris" replace state={{ from: location.pathname }} />;
  if (role && auth.user.role !== role) return <Navigate to={homePath(auth.user)} replace />;
  return <Outlet />;
}
