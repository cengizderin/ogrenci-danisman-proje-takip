import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import HomePage from './pages/HomePage.jsx';
import GroupsPage from './pages/GroupsPage.jsx';
import GroupTasksPage from './pages/GroupTasksPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="gruplar" element={<GroupsPage />} />
        <Route path="gruplar/:id/gorevler" element={<GroupTasksPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
