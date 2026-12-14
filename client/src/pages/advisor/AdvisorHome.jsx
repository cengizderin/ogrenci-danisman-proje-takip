import { Link } from 'react-router-dom';
import AsyncState from '../../components/AsyncState.jsx';
import { useApi } from '../../useApi.js';

// FR-06: danışmanın sorumlu olduğu gruplar ve özet sayılar
export default function AdvisorHome() {
  const state = useApi('/groups');
  const groups = state.data || [];
  return (
    <section>
      <h1>Sorumlu Olduğum Gruplar</h1>
      <AsyncState loading={state.loading} error={state.error}>
        {groups.length === 0 ? (
          <p className="muted">Henüz size atanmış grup bulunmamaktadır.</p>
        ) : (
          <div className="cards">
            {groups.map((g) => (
              <article key={g.id} className="card group-card">
                <h2>{g.project?.title || `Grup ${g.id}`}</h2>
                <p className="muted">{g.members.map((m) => m.student.fullName).join(', ')}</p>
                <ul className="summary">
                  <li><strong>{g.summary.pendingMeetings}</strong> bekleyen görüşme talebi</li>
                  <li><strong>{g.summary.awaitingReview}</strong> inceleme bekleyen teslim</li>
                  <li className={g.summary.overdueTasks ? 'danger' : ''}><strong>{g.summary.overdueTasks}</strong> gecikmiş görev</li>
                </ul>
                <Link className="button" to={`/danisman/gruplar/${g.id}`}>Grubu Aç</Link>
              </article>
            ))}
          </div>
        )}
      </AsyncState>
    </section>
  );
}
