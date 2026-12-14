import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { useApi } from '../useApi.js';

const MENUS = {
  STUDENT: [
    { to: '/ogrenci', label: 'Grubum', end: true },
    { to: '/ogrenci/gorevler', label: 'Görevler' },
    { to: '/ogrenci/gorusmeler', label: 'Görüşmeler' },
  ],
  ADVISOR: [
    { to: '/danisman', label: 'Gruplarım', end: true },
    { to: '/danisman/takvim', label: 'Takvim ve Talepler' },
  ],
};

function NotificationLink() {
  const location = useLocation();
  // Sayfa değiştikçe okunmamış bildirim sayısı yenilenir
  const { data, reload } = useApi(`/notifications?sayfa=${encodeURIComponent(location.pathname)}`);
  useEffect(() => {
    window.addEventListener('bildirimler-okundu', reload);
    return () => window.removeEventListener('bildirimler-okundu', reload);
  }, [reload]);
  const unread = data?.unread ?? 0;
  return (
    <NavLink to="/bildirimler">
      Bildirimler{unread > 0 && <span className="count" aria-label={`${unread} okunmamış`}>{unread}</span>}
    </NavLink>
  );
}

export default function Layout() {
  const auth = useAuth();
  const navigate = useNavigate();
  const signedIn = auth.status === 'authenticated';

  return (
    <div className="app">
      <header className="topbar">
        <Link className="brand" to="/">Öğrenci–Danışman Proje Takip</Link>
        {signedIn && (
          <nav aria-label="Ana menü">
            {MENUS[auth.user.role].map((m) => (
              <NavLink key={m.to} to={m.to} end={m.end}>{m.label}</NavLink>
            ))}
            <NotificationLink />
          </nav>
        )}
        {signedIn && (
          <div className="user">
            <span>{auth.user.fullName}</span>
            <button
              type="button"
              className="link-button"
              onClick={() => { auth.logout(); navigate('/giris'); }}
            >
              Çıkış
            </button>
          </div>
        )}
      </header>
      <main className="content">
        <Outlet />
      </main>
      <footer className="footer">SE 342 Software Validation and Testing · Jira: AEBCD</footer>
    </div>
  );
}
