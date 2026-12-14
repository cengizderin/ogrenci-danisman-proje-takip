import { NavLink, Outlet } from 'react-router-dom';

export default function Layout() {
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Öğrenci–Danışman Proje Takip</div>
        <nav>
          <NavLink to="/" end>Ana Sayfa</NavLink>
          <NavLink to="/gruplar">Gruplar</NavLink>
        </nav>
      </header>
      <main className="content">
        <Outlet />
      </main>
      <footer className="footer">SE 342 Software Validation and Testing · Jira: AEBCD</footer>
    </div>
  );
}
