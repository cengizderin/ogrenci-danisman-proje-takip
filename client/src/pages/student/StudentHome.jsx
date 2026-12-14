import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiPost, apiPut } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import AsyncState from '../../components/AsyncState.jsx';
import FormMessage from '../../components/FormMessage.jsx';
import { formatDate } from '../../labels.js';
import { useAction, useApi } from '../../useApi.js';

function ProjectFields({ value, onChange }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
  return (
    <>
      <label className="field">
        <span>Proje başlığı *</span>
        <input value={value.title} onChange={set('title')} maxLength={200} />
      </label>
      <label className="field">
        <span>Proje konusu</span>
        <input value={value.topic} onChange={set('topic')} maxLength={200} />
      </label>
      <label className="field">
        <span>Proje açıklaması</span>
        <textarea rows={3} value={value.description} onChange={set('description')} maxLength={5000} />
      </label>
    </>
  );
}

const emptyProject = { title: '', topic: '', description: '' };

// FR-02: grubu olmayan öğrenci yeni grup oluşturur
function CreateGroup({ onCreated }) {
  const [project, setProject] = useState(emptyProject);
  const action = useAction();
  const submit = async (e) => {
    e.preventDefault();
    if (!project.title.trim()) {
      action.run(() => Promise.reject(new Error('Proje başlığı zorunludur')));
      return;
    }
    if (await action.run(() => apiPost('/groups', project))) onCreated();
  };
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Yeni Proje Grubu Oluştur</h2>
      <p className="muted">Grubu oluşturan öğrenci grup lideri olur ve ikinci öğrenciyi davet edebilir.</p>
      <ProjectFields value={project} onChange={setProject} />
      <FormMessage error={action.error} />
      <button className="button" type="submit" disabled={action.busy}>Grubu Oluştur</button>
    </form>
  );
}

// FR-03: davet edilen öğrencinin davetleri
function MyInvitations({ onJoined }) {
  const state = useApi('/invitations');
  const action = useAction();
  const respond = async (id, verb) => {
    const ok = await action.run(() => apiPost(`/invitations/${id}/${verb}`));
    if (ok && verb === 'accept') onJoined();
    else state.reload();
  };
  return (
    <section className="card">
      <h2>Davetlerim</h2>
      <AsyncState loading={state.loading} error={state.error}>
        {(state.data || []).length === 0 ? (
          <p className="muted">Bekleyen grup davetiniz yok.</p>
        ) : (
          <ul className="list">
            {state.data.map((inv) => (
              <li key={inv.id}>
                <span>
                  <strong>{inv.group.leader.fullName}</strong> sizi <strong>{inv.group.project?.title || `Grup ${inv.group.id}`}</strong> projesine davet etti.
                </span>
                <div className="row">
                  <button className="button" type="button" disabled={action.busy} onClick={() => respond(inv.id, 'accept')}>Kabul Et</button>
                  <button className="button secondary" type="button" disabled={action.busy} onClick={() => respond(inv.id, 'reject')}>Reddet</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <FormMessage error={action.error} />
      </AsyncState>
    </section>
  );
}

// FR-05: proje bilgisi güncelleme (her iki üye)
function ProjectForm({ group, onSaved }) {
  const [project, setProject] = useState(emptyProject);
  const action = useAction();
  useEffect(() => {
    setProject({
      title: group.project?.title || '',
      topic: group.project?.topic || '',
      description: group.project?.description || '',
    });
  }, [group]);
  const submit = async (e) => {
    e.preventDefault();
    if (!project.title.trim()) {
      action.run(() => Promise.reject(new Error('Proje başlığı zorunludur')));
      return;
    }
    if (await action.run(() => apiPut(`/groups/${group.id}/project`, project), 'Proje bilgileri kaydedildi.')) onSaved();
  };
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Proje Bilgileri</h2>
      <ProjectFields value={project} onChange={setProject} />
      {group.project?.updatedAt && <small className="muted">Son güncelleme: {formatDate(group.project.updatedAt)}</small>}
      <FormMessage error={action.error} success={action.success} />
      <button className="button" type="submit" disabled={action.busy}>Kaydet</button>
    </form>
  );
}

// FR-04: grup lideri danışman seçer (BR-04: sonradan değiştirilemez)
function AdvisorPicker({ group, onSaved }) {
  const advisors = useApi('/advisors');
  const [advisorId, setAdvisorId] = useState('');
  const action = useAction();
  const submit = async (e) => {
    e.preventDefault();
    if (!advisorId) {
      action.run(() => Promise.reject(new Error('Lütfen listeden bir danışman seçin')));
      return;
    }
    if (await action.run(() => apiPut(`/groups/${group.id}/advisor`, { advisorId: Number(advisorId) }))) onSaved();
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>Danışman seçin</span>
        <select value={advisorId} onChange={(e) => setAdvisorId(e.target.value)}>
          <option value="">— Seçiniz —</option>
          {(advisors.data || []).map((a) => <option key={a.id} value={a.id}>{a.fullName}</option>)}
        </select>
        <small className="muted">Danışman seçildikten sonra değiştirilemez.</small>
      </label>
      <FormMessage error={action.error || advisors.error?.message} />
      <button className="button" type="submit" disabled={action.busy}>Danışmanı Kaydet</button>
    </form>
  );
}

// FR-03: lider ikinci öğrenciyi davet eder (BR-01: en fazla 2 kişi)
function InviteForm({ group, onSent }) {
  const [email, setEmail] = useState('');
  const action = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const ok = await action.run(
      () => apiPost(`/groups/${group.id}/invitations`, { email }),
      'Davet gönderildi. Öğrenci, uygulamaya bu e-postayla giriş yaptığında daveti görecek.',
    );
    if (ok) {
      setEmail('');
      onSent();
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>İkinci öğrencinin kurumsal e-postası</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="ad.soyad@std.maltepe.edu.tr" />
      </label>
      <FormMessage error={action.error} success={action.success} />
      <button className="button" type="submit" disabled={action.busy}>Davet Gönder</button>
    </form>
  );
}

function GroupPanel({ groupId }) {
  const auth = useAuth();
  const state = useApi(`/groups/${groupId}`);
  const group = state.data;
  const isLeader = group?.leaderId === auth.user.id;

  return (
    <AsyncState loading={state.loading} error={state.error}>
      {group && (
        <div className="grid-2">
          <ProjectForm group={group} onSaved={state.reload} />
          <div className="stack">
            <section className="card">
              <h2>Grup Üyeleri</h2>
              <ul className="list plain">
                {group.members.map((m) => (
                  <li key={m.student.id}>
                    {m.student.fullName}
                    {m.student.id === group.leaderId && <span className="tag">Lider</span>}
                  </li>
                ))}
              </ul>
              {isLeader && group.members.length < 2 && <InviteForm group={group} onSent={state.reload} />}
              {group.invitations?.length > 0 && (
                <p className="muted">Bekleyen davet: {group.invitations.map((i) => i.invitedEmail).join(', ')}</p>
              )}
              {group.members.length >= 2 && <p className="muted">Grup dolu (en fazla 2 öğrenci).</p>}
            </section>
            <section className="card">
              <h2>Danışman</h2>
              {group.advisor ? (
                <p><strong>{group.advisor.fullName}</strong> <span className="muted">({group.advisor.email})</span></p>
              ) : isLeader ? (
                <AdvisorPicker group={group} onSaved={state.reload} />
              ) : (
                <p className="muted">Danışman henüz seçilmedi. Danışmanı grup lideri seçer.</p>
              )}
            </section>
            <section className="card quick">
              <Link className="button" to="/ogrenci/gorevler">Görevler ve Proje Teslimi</Link>
              <Link className="button secondary" to="/ogrenci/gorusmeler">Görüşme Talebi</Link>
            </section>
          </div>
        </div>
      )}
    </AsyncState>
  );
}

export default function StudentHome() {
  const auth = useAuth();
  return (
    <section>
      <h1>Grubum</h1>
      {auth.groupId ? (
        <GroupPanel groupId={auth.groupId} />
      ) : (
        <div className="grid-2">
          <CreateGroup onCreated={auth.refresh} />
          <MyInvitations onJoined={auth.refresh} />
        </div>
      )}
    </section>
  );
}
