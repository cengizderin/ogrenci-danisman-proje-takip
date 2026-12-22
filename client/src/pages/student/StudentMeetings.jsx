import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiPost } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import AsyncState from '../../components/AsyncState.jsx';
import FormMessage from '../../components/FormMessage.jsx';
import MeetingList from '../../components/MeetingList.jsx';
import { formatRange } from '../../labels.js';
import { useAction, useApi } from '../../useApi.js';

// FR-08: danışmanın müsait slotlarından görüşme talebi (BR-07: en az 2 saat önceden)
function RequestForm({ groupId, onCreated, reloadKey }) {
  const slots = useApi(`/groups/${groupId}/slots?k=${reloadKey}`);
  const [slotId, setSlotId] = useState('');
  const [topic, setTopic] = useState('');
  const action = useAction();

  const submit = async (e) => {
    e.preventDefault();
    if (!slotId) {
      action.run(() => Promise.reject(new Error('Lütfen müsait bir zaman seçin')));
      return;
    }
    if (!topic.trim()) {
      action.run(() => Promise.reject(new Error('Görüşme konusu zorunludur')));
      return;
    }
    const ok = await action.run(
      () => apiPost('/meetings', { slotId: Number(slotId), topic }),
      'Görüşme talebiniz danışmana iletildi.',
    );
    slots.reload();
    if (ok) {
      setSlotId('');
      setTopic('');
      onCreated();
    }
  };

  return (
    <form className="card form" onSubmit={submit}>
      <h2>Yeni Görüşme Talebi</h2>
      <AsyncState loading={slots.loading} error={slots.error}>
        {(slots.data || []).length === 0 ? (
          <p className="muted">Danışmanınızın şu an müsait bir zamanı yok.</p>
        ) : (
          <fieldset className="slots">
            <legend>Müsait zamanlar</legend>
            {slots.data.map((s) => (
              <label key={s.id} className="radio">
                <input type="radio" name="slot" value={s.id} checked={slotId === String(s.id)} onChange={(e) => setSlotId(e.target.value)} />
                {formatRange(s.startTime, s.endTime)}
              </label>
            ))}
          </fieldset>
        )}
      </AsyncState>
      <label className="field">
        <span>Görüşme konusu</span>
        <input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} placeholder="Ör. ERD incelemesi" />
      </label>
      <FormMessage error={action.error} success={action.success} />
      <button className="button" type="submit" disabled={action.busy}>Talep Gönder</button>
    </form>
  );
}

export default function StudentMeetings() {
  const auth = useAuth();
  const meetings = useApi(auth.groupId ? '/meetings' : null);
  const group = useApi(auth.groupId ? `/groups/${auth.groupId}` : null);
  // İptal edilen görüşmenin saati yeniden müsait olur; müsait saat listesi de yenilenir
  const [slotKey, setSlotKey] = useState(0);
  const reloadMeetings = meetings.reload;
  const onMeetingChange = useCallback(() => {
    reloadMeetings();
    setSlotKey((k) => k + 1);
  }, [reloadMeetings]);

  if (!auth.groupId) {
    return (
      <section>
        <h1>Görüşmeler</h1>
        <p className="muted">Görüşme talep etmek için önce bir proje grubuna katılın. <Link to="/ogrenci">Grubum</Link></p>
      </section>
    );
  }

  return (
    <section>
      <h1>Görüşmeler</h1>
      <div className="grid-2">
        {group.data && !group.data.advisor ? (
          <section className="card">
            <h2>Yeni Görüşme Talebi</h2>
            <p className="muted">Görüşme talep edebilmek için grubunuzun bir danışmanı olmalıdır.</p>
          </section>
        ) : (
          <RequestForm groupId={auth.groupId} onCreated={meetings.reload} reloadKey={slotKey} />
        )}
        <section className="card">
          <h2>Görüşmelerim</h2>
          <AsyncState loading={meetings.loading} error={meetings.error}>
            <MeetingList meetings={meetings.data || []} role="STUDENT" onChange={onMeetingChange} emptyText="Henüz görüşme talebiniz yok." />
          </AsyncState>
        </section>
      </div>
    </section>
  );
}
