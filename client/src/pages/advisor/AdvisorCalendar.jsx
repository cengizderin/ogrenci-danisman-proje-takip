import { useState } from 'react';
import { apiPost } from '../../api.js';
import AsyncState from '../../components/AsyncState.jsx';
import FormMessage from '../../components/FormMessage.jsx';
import MeetingList from '../../components/MeetingList.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { SLOT_STATUS, formatRange, localToIso } from '../../labels.js';
import { useAction, useApi } from '../../useApi.js';

// FR-07: müsaitlik tanımlama (en az 30 dk, geçmişe olamaz, çakışamaz — BR-05)
function SlotForm({ onCreated }) {
  const [start, setStart] = useState('');
  const [duration, setDuration] = useState('30');
  const action = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const startIso = localToIso(start);
    if (!startIso) {
      action.run(() => Promise.reject(new Error('Başlangıç zamanı zorunludur')));
      return;
    }
    const endIso = new Date(new Date(startIso).getTime() + Number(duration) * 60000).toISOString();
    const ok = await action.run(() => apiPost('/slots', { startTime: startIso, endTime: endIso }), 'Müsait zaman eklendi.');
    if (ok) {
      setStart('');
      onCreated();
    }
  };
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Müsait Zaman Ekle</h2>
      <label className="field">
        <span>Başlangıç</span>
        <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
      </label>
      <label className="field">
        <span>Süre</span>
        <select value={duration} onChange={(e) => setDuration(e.target.value)}>
          <option value="30">30 dakika</option>
          <option value="45">45 dakika</option>
          <option value="60">60 dakika</option>
          <option value="90">90 dakika</option>
        </select>
      </label>
      <FormMessage error={action.error} success={action.success} />
      <button className="button" type="submit" disabled={action.busy}>Ekle</button>
    </form>
  );
}

// FR-07 / FR-09 / FR-10: danışman takvimi ve görüşme talepleri
export default function AdvisorCalendar() {
  const slots = useApi('/slots');
  const meetings = useApi('/meetings');
  const refresh = () => {
    slots.reload();
    meetings.reload();
  };
  const all = meetings.data || [];
  const pending = all.filter((m) => m.status === 'BEKLEMEDE');
  const others = all.filter((m) => m.status !== 'BEKLEMEDE');
  const upcomingSlots = (slots.data || []).filter((s) => new Date(s.endTime) > new Date());

  return (
    <section>
      <h1>Takvim ve Görüşme Talepleri</h1>
      <div className="grid-2">
        <div className="stack">
          <SlotForm onCreated={slots.reload} />
          <section className="card">
            <h2>Yaklaşan Zamanlarım</h2>
            <AsyncState loading={slots.loading} error={slots.error}>
              {upcomingSlots.length === 0 ? (
                <p className="muted">Yaklaşan müsait zamanınız yok.</p>
              ) : (
                <ul className="list">
                  {upcomingSlots.map((s) => (
                    <li key={s.id}>
                      <span>{formatRange(s.startTime, s.endTime)}</span>
                      <StatusBadge map={SLOT_STATUS} value={s.status} />
                    </li>
                  ))}
                </ul>
              )}
            </AsyncState>
          </section>
        </div>
        <div className="stack">
          <section className="card">
            <h2>Bekleyen Talepler</h2>
            <AsyncState loading={meetings.loading} error={meetings.error}>
              <MeetingList meetings={pending} role="ADVISOR" onChange={refresh} emptyText="Bekleyen görüşme talebi yok." />
            </AsyncState>
          </section>
          <section className="card">
            <h2>Tüm Görüşmeler</h2>
            <AsyncState loading={meetings.loading} error={meetings.error}>
              <MeetingList meetings={others} role="ADVISOR" onChange={refresh} emptyText="Henüz görüşme yok." />
            </AsyncState>
          </section>
        </div>
      </div>
    </section>
  );
}
