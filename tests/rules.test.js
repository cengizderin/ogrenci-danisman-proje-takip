// İş kuralı birim testleri: sınır değer analizi ve denklik sınıfları (veritabanı gerektirmez)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseId,
  text,
  isCorporateEmail,
  passwordProblem,
  parseDate,
  isAtLeastTwoHoursAway,
  isTaskOverdue,
} = require('../src/validation');
const { mapDbError, HttpError } = require('../src/errors');

test('parseId yalnızca pozitif tam sayıları kabul eder', () => {
  assert.equal(parseId('1'), 1);
  assert.equal(parseId(7), 7);
  assert.equal(parseId('2147483647'), 2147483647);
  for (const bad of ['abc', '1.5', '-3', '0', '01', '1e2', ' 1', '', '2147483648', undefined, null, 1.5, ['1', '2']]) {
    assert.equal(parseId(bad), null, `"${bad}" reddedilmeliydi`);
  }
});

test('BR-18: kurumsal e-posta denklik sınıfları', () => {
  for (const ok of ['ali@maltepe.edu.tr', 'ali.veli@std.maltepe.edu.tr', 'ALI@STD.MALTEPE.EDU.TR']) {
    assert.equal(isCorporateEmail(ok), true, ok);
  }
  for (const bad of ['ali@gmail.com', 'ali@maltepe.edu.tr.com', 'ali@xmaltepe.edu.tr', 'ali maltepe.edu.tr', '@maltepe.edu.tr']) {
    assert.equal(isCorporateEmail(bad), false, bad);
  }
});

test('NFR-01: şifre kuralı sınır değerleri (7 / 8 karakter, harf ve rakam)', () => {
  assert.match(passwordProblem('abc1234'), /en az 8/);   // 7 karakter
  assert.equal(passwordProblem('abcd1234'), null);       // 8 karakter
  assert.match(passwordProblem('abcdefgh'), /rakam/);
  assert.match(passwordProblem('12345678'), /harf/);
  assert.equal(passwordProblem('Şifre1234'), null);      // Türkçe harf
  assert.match(passwordProblem(undefined), /en az 8/);
  assert.match(passwordProblem('a1'.repeat(37)), /en fazla 72/);
});

test('BR-07 / BR-09: 2 saat kuralı sınır değerleri (sunucu saatiyle)', () => {
  const now = new Date('2026-12-14T10:00:00Z');
  assert.equal(isAtLeastTwoHoursAway(new Date('2026-12-14T12:00:00Z'), now), true);      // tam 2 saat
  assert.equal(isAtLeastTwoHoursAway(new Date('2026-12-14T11:59:59Z'), now), false);     // 1 sn eksik
  assert.equal(isAtLeastTwoHoursAway(new Date('2026-12-14T12:00:01Z'), now), true);
  assert.equal(isAtLeastTwoHoursAway(new Date('2026-12-14T09:00:00Z'), now), false);     // geçmiş
});

test('BR-16 / NFR-08: gecikme yalnızca teslim edilmemiş ve son tarihi geçmiş görevde; 23:59:00 sınırı', () => {
  const due = new Date('2026-12-14T20:59:00Z'); // İstanbul 23:59:00
  const task = (status) => ({ status, dueDate: due });
  assert.equal(isTaskOverdue(task('YAPILACAK'), new Date('2026-12-14T20:59:00Z')), false); // tam sınırda zamanında
  assert.equal(isTaskOverdue(task('YAPILACAK'), new Date('2026-12-14T20:59:01Z')), true);  // 1 sn sonra gecikmiş
  for (const status of ['TESLIM_EDILDI', 'DUZELTME_BEKLIYOR', 'TAMAMLANDI']) {
    assert.equal(isTaskOverdue(task(status), new Date('2026-12-20T00:00:00Z')), false, status);
  }
});

test('BR-12: metin alanı kırpılır, zorunluluk ve 2000 karakter sınırı uygulanır', () => {
  assert.equal(text('  teslim  ', { field: 'Teslim açıklaması', required: true }), 'teslim');
  assert.equal(text('a'.repeat(2000), { field: 'X', max: 2000 }).length, 2000);
  assert.throws(() => text('a'.repeat(2001), { field: 'X', max: 2000 }), /en fazla 2000/);
  assert.throws(() => text('   ', { field: 'Teslim açıklaması', required: true }), /Teslim açıklaması zorunludur/);
  assert.equal(text('', { field: 'Konu' }), null);
  assert.throws(() => text(42, { field: 'Konu' }), /metin olmalıdır/);
});

test('parseDate geçersiz tarihleri reddeder', () => {
  assert.equal(parseDate('2026-12-20T10:00:00Z', 'Tarih').toISOString(), '2026-12-20T10:00:00.000Z');
  assert.throws(() => parseDate('yarın', 'Tarih'), /geçerli bir tarih değil/);
  assert.throws(() => parseDate('', 'Son teslim tarihi'), /Son teslim tarihi zorunludur/);
});

test('veritabanı kısıt ve tetikleyici hataları anlaşılır mesajlara çevrilir', () => {
  const cases = [
    ['violates exclusion constraint "ex_slot_cakisma"', 409, /çakışıyor/],
    ['BR-01: Bir grupta en fazla 2 öğrenci bulunabilir', 409, /en fazla 2 kişiden/],
    ['violates check constraint "chk_meeting_red_gerekce"', 400, /Ret gerekçesi/],
    ['BR-14: Onaylanmış teslim değiştirilemez', 409, /BR-14/],
  ];
  for (const [message, status, pattern] of cases) {
    const mapped = mapDbError(new Error(message));
    assert.ok(mapped instanceof HttpError, message);
    assert.equal(mapped.status, status);
    assert.match(mapped.message, pattern);
  }
  const unique = mapDbError(Object.assign(new Error('Unique'), { code: 'P2002', meta: { target: ['email'] } }));
  assert.equal(unique.status, 409);
  assert.match(unique.message, /e-posta/);
  assert.equal(mapDbError(new Error('bilinmeyen hata')), null);
});
