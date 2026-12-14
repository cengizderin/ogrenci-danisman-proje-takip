// Veritabanı enum değerlerinin ekranda gösterilen Türkçe karşılıkları.
export const TASK_STATUS = {
  YAPILACAK: { text: 'Yapılacak', tone: 'neutral' },
  TESLIM_EDILDI: { text: 'Teslim edildi', tone: 'info' },
  DUZELTME_BEKLIYOR: { text: 'Düzeltme bekliyor', tone: 'warning' },
  TAMAMLANDI: { text: 'Tamamlandı', tone: 'success' },
};

export const GROUP_STATUS = {
  ACTIVE: { text: 'Aktif', tone: 'success' },
  PASSIVE: { text: 'Pasif', tone: 'neutral' },
};

export const FEEDBACK_DECISION = {
  APPROVED: { text: 'Onaylandı', tone: 'success' },
  REVISION_REQUESTED: { text: 'Düzeltme istendi', tone: 'warning' },
};

export const MEETING_STATUS = {
  BEKLEMEDE: { text: 'Beklemede', tone: 'warning' },
  ONAYLANDI: { text: 'Onaylandı', tone: 'success' },
  REDDEDILDI: { text: 'Reddedildi', tone: 'danger' },
  IPTAL: { text: 'İptal edildi', tone: 'neutral' },
  TAMAMLANDI: { text: 'Tamamlandı', tone: 'info' },
};

export const SLOT_STATUS = {
  MUSAIT: { text: 'Müsait', tone: 'success' },
  BEKLEMEDE: { text: 'Beklemede', tone: 'warning' },
  DOLU: { text: 'Dolu', tone: 'info' },
};

export function label(map, value) {
  return map[value] || { text: value ?? '—', tone: 'neutral' };
}

// NFR-08: tüm tarihler Türkiye saatiyle gösterilir
const TZ = 'Europe/Istanbul';
const dateFormat = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ });
const timeFormat = new Intl.DateTimeFormat('tr-TR', { timeStyle: 'short', timeZone: TZ });

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '—';
}

export function formatRange(start, end) {
  return `${formatDate(start)} – ${timeFormat.format(new Date(end))}`;
}

// <input type="datetime-local"> / date + time değerini ISO metnine çevirir (tarayıcı saati = Türkiye saati)
export function localToIso(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
