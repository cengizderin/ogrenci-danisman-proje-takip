import { Link } from 'react-router-dom';
import AsyncState from '../components/AsyncState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { GROUP_STATUS } from '../labels.js';
import { useApi } from '../useApi.js';

function MemberList({ group }) {
  if (!group.members?.length) return <span className="muted">Üye yok</span>;
  return group.members.map((m) => (
    <div key={m.student.id}>
      {m.student.fullName}
      {m.student.id === group.leaderId && <span className="tag">Lider</span>}
    </div>
  ));
}

export default function GroupsPage() {
  const state = useApi('/groups');
  const groups = state.data || [];

  return (
    <section>
      <h1>Proje Grupları</h1>
      <AsyncState {...state}>
        {groups.length === 0 ? (
          <p className="muted">Henüz grup yok.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Grup</th>
                  <th>Proje</th>
                  <th>Üyeler</th>
                  <th>Danışman</th>
                  <th>Durum</th>
                  <th aria-label="İşlemler" />
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.id}>
                    <td>#{g.id}</td>
                    <td>{g.project?.title || <span className="muted">Proje girilmedi</span>}</td>
                    <td><MemberList group={g} /></td>
                    <td>{g.advisor?.fullName || <span className="muted">Atanmadı</span>}</td>
                    <td><StatusBadge map={GROUP_STATUS} value={g.status} /></td>
                    <td><Link to={`/gruplar/${g.id}/gorevler`}>Görevler</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AsyncState>
    </section>
  );
}
