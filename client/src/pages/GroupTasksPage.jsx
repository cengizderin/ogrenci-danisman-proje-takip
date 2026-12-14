import { Link, useParams } from 'react-router-dom';
import AsyncState from '../components/AsyncState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { FEEDBACK_DECISION, TASK_STATUS, formatDate } from '../labels.js';
import { useApi } from '../useApi.js';

function SubmissionHistory({ submissions }) {
  if (!submissions?.length) return <p className="muted">Henüz proje teslimi yapılmadı.</p>;
  return (
    <ol className="history">
      {submissions.map((s) => (
        <li key={s.id}>
          <div className="history-head">
            <strong>{s.submissionNo}. teslim</strong>
            <span className="muted">{formatDate(s.submittedAt)}</span>
            {s.isLate && <span className="badge badge-danger">Geç teslim</span>}
          </div>
          <p>{s.description}</p>
          {s.feedback ? (
            <div className="feedback">
              <StatusBadge map={FEEDBACK_DECISION} value={s.feedback.decision} />
              {s.feedback.comment && <span> {s.feedback.comment}</span>}
            </div>
          ) : (
            <span className="muted">Danışman incelemesi bekleniyor</span>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function GroupTasksPage() {
  const { id } = useParams();
  const state = useApi(`/groups/${id}/tasks`);
  const tasks = state.data || [];

  return (
    <section>
      <p><Link to="/gruplar">← Gruplar</Link></p>
      <h1>Grup #{id} — Görevler ve Proje Teslimleri</h1>
      <AsyncState {...state}>
        {tasks.length === 0 ? (
          <p className="muted">Bu gruba henüz görev atanmadı.</p>
        ) : (
          tasks.map((t) => (
            <article key={t.id} className="card task">
              <header className="task-head">
                <h2>{t.title}</h2>
                <StatusBadge map={TASK_STATUS} value={t.status} />
              </header>
              {t.description && <p>{t.description}</p>}
              <p className="muted">Son teslim tarihi: {formatDate(t.dueDate)}</p>
              <h3>Teslim geçmişi</h3>
              <SubmissionHistory submissions={t.submissions} />
            </article>
          ))
        )}
      </AsyncState>
    </section>
  );
}
