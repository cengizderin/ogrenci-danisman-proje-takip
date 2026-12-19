// FR-01 giriş, FR-02 kayıt, NFR-01 şifre güvenliği, NFR-02 oturum güvenliği
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { startApp, SKIP, USERS, PASSWORD, JWT_SECRET } = require('./helpers');

describe('Kimlik doğrulama (FR-01, FR-02, NFR-01, NFR-02)', { skip: SKIP }, () => {
  let ctx;
  before(async () => { ctx = await startApp(); });
  after(async () => ctx && ctx.close());

  test('öğrenci doğru bilgilerle giriş yapar; yanıtta şifre bilgisi yoktur', async () => {
    const res = await ctx.api('POST', '/api/auth/login', { body: { email: USERS.ali, password: PASSWORD } });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'STUDENT');
    assert.equal(res.body.groupId, 1);
    assert.equal(res.body.isLeader, true);
    assert.ok(res.body.token);
    assert.equal(JSON.stringify(res.body).includes('password'), false);
  });

  test('danışman giriş yapar ve rolü ADVISOR döner', async () => {
    const res = await ctx.api('POST', '/api/auth/login', { body: { email: USERS.emre, password: PASSWORD } });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'ADVISOR');
  });

  test('e-posta büyük/küçük harf duyarsızdır', async () => {
    const res = await ctx.api('POST', '/api/auth/login', { body: { email: USERS.ali.toUpperCase(), password: PASSWORD } });
    assert.equal(res.status, 200);
  });

  test('yanlış şifre ve olmayan kullanıcı aynı genel mesajı alır (hangi alanın hatalı olduğu söylenmez)', async () => {
    const wrongPw = await ctx.api('POST', '/api/auth/login', { body: { email: USERS.zeynep, password: 'Yanlis1234' } });
    const noUser = await ctx.api('POST', '/api/auth/login', { body: { email: 'yok@std.maltepe.edu.tr', password: 'Yanlis1234' } });
    assert.equal(wrongPw.status, 401);
    assert.equal(noUser.status, 401);
    assert.equal(wrongPw.body.message, 'E-posta veya şifre hatalı');
    assert.equal(noUser.body.message, 'E-posta veya şifre hatalı');
  });

  test('NFR-01: art arda 5 hatalı girişte hesap 15 dk kilitlenir, doğru şifre de kabul edilmez', async () => {
    for (let i = 1; i <= 4; i++) {
      const res = await ctx.api('POST', '/api/auth/login', { body: { email: USERS.mehmet, password: 'Yanlis1234' } });
      assert.equal(res.status, 401, `${i}. deneme`);
    }
    const fifth = await ctx.api('POST', '/api/auth/login', { body: { email: USERS.mehmet, password: 'Yanlis1234' } });
    assert.equal(fifth.status, 423);
    assert.match(fifth.body.message, /15 dakika kilitlendi/);

    const correct = await ctx.api('POST', '/api/auth/login', { body: { email: USERS.mehmet, password: PASSWORD } });
    assert.equal(correct.status, 423);

    const user = await ctx.prisma.user.findUnique({ where: { email: USERS.mehmet } });
    const minutes = (user.lockedUntil - Date.now()) / 60000;
    assert.ok(minutes > 14 && minutes <= 15, `kilit süresi ${minutes} dk`);

    // Kilit süresi dolunca (simülasyon) doğru şifreyle giriş yapılır ve sayaç sıfırlanır
    await ctx.prisma.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    const afterLock = await ctx.api('POST', '/api/auth/login', { body: { email: USERS.mehmet, password: PASSWORD } });
    assert.equal(afterLock.status, 200);
  });

  test('başarılı giriş hatalı deneme sayacını sıfırlar (4 hata + başarı + 4 hata kilitlemez)', async () => {
    const wrong = () => ctx.api('POST', '/api/auth/login', { body: { email: USERS.zeynep, password: 'Yanlis1234' } });
    for (let i = 0; i < 3; i++) await wrong(); // önceki testteki 1 hatayla birlikte 4
    assert.equal((await ctx.api('POST', '/api/auth/login', { body: { email: USERS.zeynep, password: PASSWORD } })).status, 200);
    for (let i = 0; i < 4; i++) assert.equal((await wrong()).status, 401);
    assert.equal((await ctx.api('POST', '/api/auth/login', { body: { email: USERS.zeynep, password: PASSWORD } })).status, 200);
  });

  test('FR-02: öğrenci kurumsal e-postayla kayıt olur; şifre bcrypt ile saklanır', async () => {
    const res = await ctx.api('POST', '/api/auth/register', {
      body: { fullName: 'Deniz Yeni', email: 'Deniz.Yeni@std.maltepe.edu.tr', password: 'Guvenli123' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'STUDENT');
    assert.equal(res.body.user.email, 'deniz.yeni@std.maltepe.edu.tr');
    assert.equal(res.body.groupId, null);

    const stored = await ctx.prisma.user.findUnique({ where: { email: 'deniz.yeni@std.maltepe.edu.tr' } });
    assert.match(stored.passwordHash, /^\$2[aby]\$10\$/);
    assert.notEqual(stored.passwordHash, 'Guvenli123');
  });

  test('BR-18: kurum dışı e-postayla kayıt reddedilir', async () => {
    const res = await ctx.api('POST', '/api/auth/register', {
      body: { fullName: 'Dış Kullanıcı', email: 'kisi@gmail.com', password: 'Guvenli123' },
    });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /kurumsal e-posta/);
  });

  test('NFR-01: zayıf şifreler reddedilir (kısa, rakamsız, harfsiz)', async () => {
    const cases = {
      abc123: 'Şifre en az 8 karakter olmalıdır',
      sadeceharf: 'Şifre en az bir rakam içermelidir',
      12345678: 'Şifre en az bir harf içermelidir',
    };
    for (const [password, message] of Object.entries(cases)) {
      const res = await ctx.api('POST', '/api/auth/register', {
        body: { fullName: 'Zayıf Şifre', email: `zayif.${password}@std.maltepe.edu.tr`, password },
      });
      assert.equal(res.status, 400, password);
      assert.equal(res.body.message, message);
    }
  });

  test('aynı e-postayla ikinci kayıt 409 döner', async () => {
    const res = await ctx.api('POST', '/api/auth/register', {
      body: { fullName: 'Ali Tekrar', email: USERS.ali, password: 'Guvenli123' },
    });
    assert.equal(res.status, 409);
  });

  test('NFR-02: oturumsuz istek 401, geçersiz ve süresi dolmuş belirteç 401 döner', async () => {
    assert.equal((await ctx.api('GET', '/api/groups')).status, 401);
    assert.equal((await ctx.api('GET', '/api/groups', { token: 'bozuk.belirtec' })).status, 401);

    const forged = jwt.sign({ sub: '3', role: 'STUDENT' }, 'baska-anahtar', { expiresIn: '60m' });
    assert.equal((await ctx.api('GET', '/api/groups', { token: forged })).status, 401);

    const expired = jwt.sign({ sub: '3', role: 'STUDENT', exp: Math.floor(Date.now() / 1000) - 1 }, JWT_SECRET);
    const res = await ctx.api('GET', '/api/groups', { token: expired });
    assert.equal(res.status, 401);
    assert.match(res.body.message, /süresi doldu/);
  });

  test('NFR-02: belirteç 60 dakika geçerlidir', async () => {
    const token = await ctx.login('ali');
    const { iat, exp } = jwt.decode(token);
    assert.equal(exp - iat, 60 * 60);
  });

  test('GET /api/auth/me oturum bilgisini döner', async () => {
    const res = await ctx.as('zeynep', 'GET', '/api/auth/me');
    assert.equal(res.status, 200);
    assert.equal(res.body.user.email, USERS.zeynep);
    assert.equal(res.body.groupId, 1);
    assert.equal(res.body.isLeader, false);
  });
});
