import { apiPost } from '../api.js';
import AsyncState from '../components/AsyncState.jsx';
import { formatDate } from '../labels.js';
import { useAction, useApi } from '../useApi.js';

// Uygulama içi bildirimler
export default function NotificationsPage() {
  const state = useApi('/notifications');
  const action = useAction();
  const items = state.data?.items || [];
  const markAll = async () => {
    await action.run(() => apiPost('/notifications/read-all'));
    state.reload();
    window.dispatchEvent(new Event('bildirimler-okundu'));
  };
  return (
    <section>
      <div className="page-head">
        <h1>Bildirimler</h1>
        {state.data?.unread > 0 && (
          <button className="button secondary" type="button" onClick={markAll} disabled={action.busy}>Tümünü okundu işaretle</button>
        )}
      </div>
      <AsyncState loading={state.loading} error={state.error}>
        {items.length === 0 ? (
          <p className="muted">Bildiriminiz yok.</p>
        ) : (
          <ul className="list">
            {items.map((n) => (
              <li key={n.id} className={n.isRead ? '' : 'unread'}>
                <span>{n.message}</span>
                <small className="muted">{formatDate(n.createdAt)}</small>
              </li>
            ))}
          </ul>
        )}
      </AsyncState>
    </section>
  );
}
