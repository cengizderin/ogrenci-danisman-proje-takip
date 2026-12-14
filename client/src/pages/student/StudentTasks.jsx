import { Link } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import TaskList from '../../components/TaskList.jsx';

// FR-12, FR-13, FR-15: öğrencinin görevleri, proje teslimi ve teslim geçmişi
export default function StudentTasks() {
  const auth = useAuth();
  return (
    <section>
      <h1>Görevler ve Proje Teslimi</h1>
      {auth.groupId ? (
        <TaskList groupId={auth.groupId} role="STUDENT" />
      ) : (
        <p className="muted">Görevleri görmek için önce bir proje grubuna katılın. <Link to="/ogrenci">Grubum</Link></p>
      )}
    </section>
  );
}
