import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, homePath, useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import AdvisorCalendar from './pages/advisor/AdvisorCalendar.jsx';
import AdvisorGroup from './pages/advisor/AdvisorGroup.jsx';
import AdvisorHome from './pages/advisor/AdvisorHome.jsx';
import LoginPage from './pages/LoginPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import StudentHome from './pages/student/StudentHome.jsx';
import StudentMeetings from './pages/student/StudentMeetings.jsx';
import StudentTasks from './pages/student/StudentTasks.jsx';

function Home() {
  const auth = useAuth();
  if (auth.status === 'loading') return <p className="muted" role="status">Yükleniyor…</p>;
  return <Navigate to={auth.status === 'authenticated' ? homePath(auth.user) : '/giris'} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="giris" element={<LoginPage />} />
        <Route path="kayit" element={<RegisterPage />} />
        <Route element={<RequireAuth />}>
          <Route path="bildirimler" element={<NotificationsPage />} />
        </Route>
        <Route element={<RequireAuth role="STUDENT" />}>
          <Route path="ogrenci" element={<StudentHome />} />
          <Route path="ogrenci/gorevler" element={<StudentTasks />} />
          <Route path="ogrenci/gorusmeler" element={<StudentMeetings />} />
        </Route>
        <Route element={<RequireAuth role="ADVISOR" />}>
          <Route path="danisman" element={<AdvisorHome />} />
          <Route path="danisman/gruplar/:id" element={<AdvisorGroup />} />
          <Route path="danisman/takvim" element={<AdvisorCalendar />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
