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

export function label(map, value) {
  return map[value] || { text: value ?? '—', tone: 'neutral' };
}

const dateFormat = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul',
});

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '—';
}
