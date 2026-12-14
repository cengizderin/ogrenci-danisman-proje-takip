import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiPost } from '../../api.js';
import AsyncState from '../../components/AsyncState.jsx';
import FormMessage from '../../components/FormMessage.jsx';
import TaskList from '../../components/TaskList.jsx';
import { formatDate, localToIso } from '../../labels.js';
import { useAction, useApi } from '../../useApi.js';

// FR-11: görev atama (başlık ve gelecekteki son teslim tarihi zorunlu — BR-10)
function TaskForm({ groupId, onCreated }) {
  const [form, setForm] = useState({ title: '', description: '', dueDate: '' });
  const action = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      action.run(() => Promise.reject(new Error('Görev başlığı zorunludur')));
      return;
    }
    const dueDate = localToIso(form.dueDate);
    if (!dueDate) {
      action.run(() => Promise.reject(new Error('Son teslim tarihi zorunludur')));
      return;
    }
    const ok = await action.run(
      () => apiPost(`/groups/${groupId}/tasks`, { ...form, dueDate }),
      'Görev atandı ve öğrencilere bildirildi.',
    );
    if (ok) {
      setForm({ title: '', description: '', dueDate: '' });
      onCreated();
    }
  };
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Yeni Görev Ata</h2>
      <label className="field">
        <span>Görev başlığı</span>
        <input value={form.title} onChange={set('title')} maxLength={200} />
      </label>
      <label className="field">
        <span>Açıklama</span>
        <textarea rows={3} value={form.description} onChange={set('description')} maxLength={5000} />
      </label>
      <label className="field">
        <span>Son teslim tarihi</span>
        <input type="datetime-local" value={form.dueDate} onChange={set('dueDate')} />
      </label>
      <FormMessage error={action.error} success={action.success} />
      <button className="button" type="submit" disabled={action.busy}>Görevi Ata</button>
    </form>
  );
}

export default function AdvisorGroup() {
  const { id } = useParams();
  const group = useApi(`/groups/${id}`);
  const [reloadKey, setReloadKey] = useState(0);
  const g = group.data;

  return (
    <section>
      <p><Link to="/danisman">← Gruplarım</Link></p>
      <AsyncState loading={group.loading} error={group.error}>
        {g && (
          <>
            <h1>{g.project?.title || `Grup ${g.id}`}</h1>
            <div className="grid-2">
              {/* FR-05: danışman proje bilgisini salt okunur görür */}
              <section className="card">
                <h2>Proje Bilgileri</h2>
                <p><strong>Konu:</strong> {g.project?.topic || '—'}</p>
                <p className="pre">{g.project?.description || 'Açıklama girilmemiş.'}</p>
                <p className="muted">Son güncelleme: {formatDate(g.project?.updatedAt)}</p>
                <h3>Üyeler</h3>
                <ul className="list plain">
                  {g.members.map((m) => (
                    <li key={m.student.id}>
                      {m.student.fullName} <span className="muted">({m.student.email})</span>
                      {m.student.id === g.leaderId && <span className="tag">Lider</span>}
                    </li>
                  ))}
                </ul>
              </section>
              <TaskForm groupId={g.id} onCreated={() => setReloadKey((k) => k + 1)} />
            </div>
            <h2 className="section-title">Görevler ve Proje Teslimleri</h2>
            <TaskList groupId={g.id} role="ADVISOR" reloadKey={reloadKey} />
          </>
        )}
      </AsyncState>
    </section>
  );
}
