import { useState } from 'react';
import { apiPost } from '../api.js';
import { FEEDBACK_DECISION, TASK_STATUS, formatDate } from '../labels.js';
import { useAction, useApi } from '../useApi.js';
import AsyncState from './AsyncState.jsx';
import FormMessage from './FormMessage.jsx';
import StatusBadge from './StatusBadge.jsx';

const MAX_DESCRIPTION = 2000;

// FR-13: öğrencinin proje teslimi formu (teslim açıklaması zorunlu, en fazla 2000 karakter — BR-12)
function SubmissionForm({ task, onDone }) {
  const [description, setDescription] = useState('');
  const action = useAction();
  const submit = async (e) => {
    e.preventDefault();
    if (!description.trim()) {
      action.run(() => Promise.reject(new Error('Teslim açıklaması zorunludur')));
      return;
    }
    const ok = await action.run(() => apiPost(`/tasks/${task.id}/submissions`, { description }), 'Proje teslimi yapıldı.');
    if (ok) {
      setDescription('');
      onDone();
    }
  };
  const isRevision = task.status === 'DUZELTME_BEKLIYOR';
  return (
    <form className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor={`teslim-${task.id}`}>{isRevision ? 'Düzeltilmiş teslimin açıklaması' : 'Teslim açıklaması'}</label>
        <textarea
          id={`teslim-${task.id}`}
          aria-describedby={`teslim-sayac-${task.id}`}
          value={description}
          maxLength={MAX_DESCRIPTION}
          rows={3}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Neyi teslim ettiğinizi ve nerede bulunabileceğini yazın"
        />
        <small id={`teslim-sayac-${task.id}`} className="muted">{description.length}/{MAX_DESCRIPTION}</small>
      </div>
      <FormMessage error={action.error} />
      <button className="button" type="submit" disabled={action.busy}>
        {isRevision ? 'Yeni Proje Teslimi Yap' : 'Proje Teslimi Yap'}
      </button>
    </form>
  );
}

// FR-14: danışman değerlendirmesi (düzeltme isteğinde açıklama zorunlu — BR-13)
function FeedbackForm({ submission, onDone }) {
  const [comment, setComment] = useState('');
  const action = useAction();
  const decide = async (decision) => {
    if (decision === 'REVISION_REQUESTED' && !comment.trim()) {
      action.run(() => Promise.reject(new Error('Düzeltme isteğinde açıklama zorunludur')));
      return;
    }
    const ok = await action.run(() => apiPost(`/submissions/${submission.id}/feedback`, { decision, comment }));
    if (ok) onDone();
  };
  return (
    <div className="form review">
      <label className="field">
        <span>{submission.submissionNo}. teslim için geri bildirim</span>
        <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Düzeltme isterken zorunlu" />
      </label>
      <FormMessage error={action.error} />
      <div className="row">
        <button className="button" type="button" disabled={action.busy} onClick={() => decide('APPROVED')}>Onayla</button>
        <button className="button secondary" type="button" disabled={action.busy} onClick={() => decide('REVISION_REQUESTED')}>
          Düzeltme İste
        </button>
      </div>
    </div>
  );
}

// FR-15: teslim geçmişi — önceki teslimler ve geri bildirimler silinmeden gösterilir
function SubmissionHistory({ submissions }) {
  if (!submissions?.length) return <p className="muted">Henüz proje teslimi yapılmadı.</p>;
  return (
    <ol className="history">
      {submissions.map((s) => (
        <li key={s.id}>
          <div className="history-head">
            <strong>{s.submissionNo}. teslim</strong>
            <span className="muted">{formatDate(s.submittedAt)}</span>
            {s.submitter && <span className="muted">· {s.submitter.fullName}</span>}
            {s.isLate && <span className="badge badge-danger">Geç teslim</span>}
          </div>
          <p className="pre">{s.description}</p>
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

function TaskCard({ task, role, onChange }) {
  const latest = task.submissions?.[task.submissions.length - 1];
  const canSubmit = role === 'STUDENT' && ['YAPILACAK', 'DUZELTME_BEKLIYOR'].includes(task.status);
  const canReview = role === 'ADVISOR' && task.status === 'TESLIM_EDILDI' && latest && !latest.feedback;
  return (
    <article className="card task">
      <header className="task-head">
        <h2>{task.title}</h2>
        <div className="row">
          {task.isOverdue && <span className="badge badge-danger">Gecikmiş</span>}
          <StatusBadge map={TASK_STATUS} value={task.status} />
        </div>
      </header>
      {task.description && <p className="pre">{task.description}</p>}
      <p className="muted">Son teslim tarihi: {formatDate(task.dueDate)}</p>
      <h3>Teslim geçmişi</h3>
      <SubmissionHistory submissions={task.submissions} />
      {canSubmit && <SubmissionForm task={task} onDone={onChange} />}
      {role === 'STUDENT' && task.status === 'TAMAMLANDI' && (
        <p className="muted">Görev onaylandı; teslim kilitlidir.</p>
      )}
      {canReview && <FeedbackForm submission={latest} onDone={onChange} />}
    </article>
  );
}

// FR-12: görev listesi, ilerleme ve (danışman için) "İnceleme Bekleyenler" filtresi
export default function TaskList({ groupId, role, reloadKey = 0 }) {
  const [onlyReview, setOnlyReview] = useState(false);
  const all = useApi(`/groups/${groupId}/tasks?k=${reloadKey}`);
  const tasks = all.data || [];
  const shown = onlyReview ? tasks.filter((t) => t.status === 'TESLIM_EDILDI') : tasks;
  const done = tasks.filter((t) => t.status === 'TAMAMLANDI').length;

  return (
    <AsyncState loading={all.loading} error={all.error}>
      {tasks.length === 0 ? (
        <p className="muted">Bu gruba henüz görev atanmadı.</p>
      ) : (
        <>
          <div className="progress-row">
            <div className="progress" aria-hidden="true">
              <div style={{ width: `${(done / tasks.length) * 100}%` }} />
            </div>
            <strong>{done}/{tasks.length} tamamlandı</strong>
          </div>
          {role === 'ADVISOR' && (
            <div className="row filters" role="group" aria-label="Görev filtresi">
              <button type="button" className={`chip${onlyReview ? '' : ' active'}`} onClick={() => setOnlyReview(false)}>Tümü</button>
              <button type="button" className={`chip${onlyReview ? ' active' : ''}`} onClick={() => setOnlyReview(true)}>
                İnceleme Bekleyenler
              </button>
            </div>
          )}
          {shown.length === 0 && <p className="muted">İnceleme bekleyen teslim yok.</p>}
          {shown.map((t) => <TaskCard key={t.id} task={t} role={role} onChange={all.reload} />)}
        </>
      )}
    </AsyncState>
  );
}
