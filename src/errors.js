// Hata sınıfı ve veritabanı hatalarının kullanıcıya anlaşılır mesajlara çevrilmesi.

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const badRequest = (message) => new HttpError(400, message);
const unauthorized = (message = 'Oturum açmanız gerekiyor') => new HttpError(401, message);
const forbidden = (message = 'Bu işlem için yetkiniz bulunmamaktadır') => new HttpError(403, message);
const notFound = (message = 'Kayıt bulunamadı') => new HttpError(404, message);
const conflict = (message) => new HttpError(409, message);

// Veritabanı kısıt / tetikleyici adları → kullanıcı mesajı (NFR-05: hata nedenini ve yapılacağı söyler)
const DB_MESSAGES = [
  ['chk_users_kurumsal_eposta', 400, 'Yalnızca kurumsal e-posta adresiyle (maltepe.edu.tr) kayıt olunabilir'],
  ['uq_group_members_student', 409, 'Öğrencinin zaten aktif bir proje grubu bulunmaktadır (BR-02)'],
  ['uq_invitation_pending', 409, 'Bu öğrenciye zaten bekleyen bir davet gönderilmiş'],
  ['chk_slot_min_30dk', 400, 'Görüşme aralığı en az 30 dakika olmalıdır (BR-05)'],
  ['ex_slot_cakisma', 409, 'Bu saat aralığı mevcut bir uygunluk aralığınızla çakışıyor (BR-05)'],
  ['uq_meeting_aktif_slot', 409, 'Bu saat aralığı için zaten bekleyen veya onaylanmış bir talep var (BR-06)'],
  ['chk_meeting_red_gerekce', 400, 'Ret gerekçesi zorunludur (BR-08)'],
  ['chk_meeting_iptal_gerekce', 400, 'İptal gerekçesi zorunludur (BR-09)'],
  ['chk_feedback_duzeltme_aciklama', 400, 'Düzeltme isteğinde açıklama zorunludur (BR-13)'],
  ['uq_submission_no', 409, 'Aynı anda başka bir teslim yapıldı, lütfen sayfayı yenileyip tekrar deneyin'],
  ['BR-01', 409, 'Proje grupları en fazla 2 kişiden oluşabilir (BR-01)'],
  ['BR-14', 409, 'Onaylanan teslim kilitlidir, değiştirilemez (BR-14)'],
  ['BR-16', 403, 'Proje teslimini yalnızca görevin ait olduğu grubun üyesi yapabilir (BR-19)'],
  ['BR-05', 400, 'Geçmiş bir zamana uygunluk tanımlanamaz (BR-05)'],
];

// Prisma benzersizlik hatası (P2002) alan adları → mesaj (ilk eşleşen kullanılır; "invited_email", "email"den önce gelmeli)
const UNIQUE_FIELD_MESSAGES = [
  ['invited_email', 'Bu öğrenciye zaten bekleyen bir davet gönderilmiş'],
  ['email', 'Bu e-posta adresiyle kayıtlı bir hesap zaten var'],
  ['student_id', 'Öğrencinin zaten aktif bir proje grubu bulunmaktadır (BR-02)'],
  ['submission_id', 'Bu teslim zaten değerlendirilmiş'],
  ['group_id', 'Bu grubun zaten bir projesi var'],
];

function mapDbError(err) {
  if (!err || err instanceof HttpError) return err;
  if (err.code === 'P2002') {
    const target = [].concat(err.meta?.target || []).join(',');
    const hit = UNIQUE_FIELD_MESSAGES.find(([field]) => target.includes(field));
    return conflict(hit ? hit[1] : 'Bu kayıt zaten mevcut');
  }
  const text = `${err.message || ''} ${err.meta ? JSON.stringify(err.meta) : ''}`;
  const hit = DB_MESSAGES.find(([key]) => text.includes(key));
  if (hit) return new HttpError(hit[1], hit[2]);
  return null;
}

module.exports = { HttpError, badRequest, unauthorized, forbidden, notFound, conflict, mapDbError };
