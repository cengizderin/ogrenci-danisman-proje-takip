import { useState } from 'react';
import { apiPost } from '../api.js';
import { MEETING_STATUS, formatRange } from '../labels.js';
import { useAction } from '../useApi.js';
import FormMessage from './FormMessage.jsx';
import StatusBadge from './StatusBadge.jsx';

const TWO_HOURS = 2 * 60 * 60 * 1000;

// Gerekçe/not isteyen işlem (ret, iptal, tamamlama)
function ReasonAction({ meeting, verb, buttonText, field, placeholder, required, onDone }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const action = useAction();
  const submit = async (e) => {
    e.preventDefault();
    if (required && !value.trim()) {
      action.run(() => Promise.reject(new Error(`${placeholder} zorunludur`)));
      return;
    }
    if (await action.run(() => apiPost(`/meetings/${meeting.id}/${verb}`, { [field]: value }))) {
      setOpen(false);
      onDone();
    }
  };
  if (!open) {
    return <button className="button secondary" type="button" onClick={() => setOpen(true)}>{buttonText}</button>;
  }
  return (
    <form className="form inline-form" onSubmit={submit}>
      <textarea rows={2} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      <FormMessage error={action.error} />
      <div className="row">
        <button className="button" type="submit" disabled={action.busy}>{buttonText}</button>
        <button className="link-button" type="button" onClick={() => setOpen(false)}>Vazgeç</button>
      </div>
    </form>
  );
}

function MeetingActions({ meeting, role, onChange }) {
  const approve = useAction();
  const start = new Date(meeting.slot.startTime).getTime();
  const active = ['BEKLEMEDE', 'ONAYLANDI'].includes(meeting.status);

  if (role === 'STUDENT') {
    if (!active) return null;
    // BR-09: başlangıca 2 saatten az kala öğrenci iptal edemez
    if (start - Date.now() < TWO_HOURS) {
      return <small className="muted">Görüşmeye 2 saatten az kaldığı için iptal edilemez.</small>;
    }
    return (
      <ReasonAction meeting={meeting} verb="cancel" buttonText="İptal Et" field="reason"
        placeholder="İptal gerekçesi (isteğe bağlı)" onDone={onChange} />
    );
  }

  return (
    <div className="row wrap">
      {meeting.status === 'BEKLEMEDE' && (
        <>
          <button className="button" type="button" disabled={approve.busy}
            onClick={async () => { if (await approve.run(() => apiPost(`/meetings/${meeting.id}/approve`))) onChange(); }}>
            Onayla
          </button>
          <ReasonAction meeting={meeting} verb="reject" buttonText="Reddet" field="reason"
            placeholder="Ret gerekçesi" required onDone={onChange} />
        </>
      )}
      {meeting.status === 'ONAYLANDI' && start <= Date.now() && (
        <ReasonAction meeting={meeting} verb="complete" buttonText="Tamamlandı Olarak İşaretle" field="note"
          placeholder="Görüşme notu (isteğe bağlı)" onDone={onChange} />
      )}
      {active && (
        <ReasonAction meeting={meeting} verb="cancel" buttonText="İptal Et" field="reason"
          placeholder="İptal gerekçesi" required onDone={onChange} />
      )}
      <FormMessage error={approve.error} />
    </div>
  );
}

// FR-10: görüşmeler tarih sırasıyla, durum ve gerekçeleriyle
export default function MeetingList({ meetings, role, onChange, emptyText }) {
  if (!meetings.length) return <p className="muted">{emptyText}</p>;
  return (
    <ul className="list meetings">
      {meetings.map((m) => (
        <li key={m.id}>
          <div className="meeting-main">
            <div className="row wrap">
              <strong>{formatRange(m.slot.startTime, m.slot.endTime)}</strong>
              <StatusBadge map={MEETING_STATUS} value={m.status} />
            </div>
            <span>Konu: {m.topic}</span>
            {role === 'ADVISOR' && (
              <span className="muted">
                {m.group.project?.title || `Grup ${m.group.id}`} · Talep eden: {m.requester.fullName}
              </span>
            )}
            {m.rejectionReason && <span className="muted">Ret gerekçesi: {m.rejectionReason}</span>}
            {m.cancelReason && <span className="muted">İptal gerekçesi: {m.cancelReason}</span>}
            {m.meetingNote && <span>Görüşme notu: {m.meetingNote}</span>}
          </div>
          <MeetingActions meeting={m} role={role} onChange={onChange} />
        </li>
      ))}
    </ul>
  );
}
