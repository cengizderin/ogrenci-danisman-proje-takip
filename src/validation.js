// Girdi doğrulama ve zaman kuralları. Tüm zaman kuralları sunucu saatine göre hesaplanır (NFR-08).
const { badRequest } = require('./errors');

const MAX_INT = 2147483647; // PostgreSQL INTEGER üst sınırı
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

// BR-18: yalnızca kurumsal e-posta (veritabanındaki CHECK ile aynı desen)
const CORPORATE_EMAIL = /^[^@\s]+@([a-z0-9-]+\.)*maltepe\.edu\.tr$/i;

// Kimlik (id): yalnızca pozitif tam sayı ("abc", "1.5", "-3", "01" reddedilir)
function parseId(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_INT) return value;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return id <= MAX_INT ? id : null;
}

function requireId(value, message) {
  const id = parseId(value);
  if (id === null) throw badRequest(message);
  return id;
}

// Zorunlu/isteğe bağlı metin alanı: kırpılır, uzunluk sınırı uygulanır
function text(value, { field, required = false, max = 2000 }) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw badRequest(`${field} metin olmalıdır`);
  const trimmed = value.trim();
  if (required && !trimmed) throw badRequest(`${field} zorunludur`);
  if (trimmed.length > max) throw badRequest(`${field} en fazla ${max} karakter olabilir`);
  return trimmed || null;
}

function normalizeEmail(value) {
  if (typeof value !== 'string' || !value.trim()) throw badRequest('E-posta adresi zorunludur');
  return value.trim().toLowerCase();
}

function isCorporateEmail(email) {
  return CORPORATE_EMAIL.test(email);
}

// NFR-01: en az 8 karakter, en az bir harf ve bir rakam
function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Şifre en az 8 karakter olmalıdır';
  if (password.length > 72) return 'Şifre en fazla 72 karakter olabilir';
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(password)) return 'Şifre en az bir harf içermelidir';
  if (!/\d/.test(password)) return 'Şifre en az bir rakam içermelidir';
  return null;
}

// ISO tarih metni → Date (geçersizse 400)
function parseDate(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw badRequest(`${field} zorunludur`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest(`${field} geçerli bir tarih değil`);
  return date;
}

// BR-07 / BR-09: başlangıca 2 saatten az kaldıysa öğrenci talep oluşturamaz / iptal edemez
function isAtLeastTwoHoursAway(start, now = new Date()) {
  return new Date(start).getTime() - now.getTime() >= TWO_HOURS_MS;
}

// BR-16: son tarihi geçmiş ve henüz teslim edilmemiş görev "Gecikmiş" görünür
function isTaskOverdue(task, now = new Date()) {
  return task.status === 'YAPILACAK' && new Date(task.dueDate).getTime() < now.getTime();
}

module.exports = {
  parseId,
  requireId,
  text,
  normalizeEmail,
  isCorporateEmail,
  passwordProblem,
  parseDate,
  isAtLeastTwoHoursAway,
  isTaskOverdue,
  TWO_HOURS_MS,
};
