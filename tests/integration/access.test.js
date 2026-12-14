// FR-16 / BR-17 / NFR-02: yetki matrisi — her "Hayır" hücresi için yetkisiz erişim denemesi (AEBCD-74)
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, SKIP, inHours } = require('./helpers');

describe('Grup bazlı erişim kısıtı ve yetki matrisi (FR-16, NFR-02)', { skip: SKIP }, () => {
  let ctx;
  before(async () => { ctx = await startApp(); });
  after(async () => ctx && ctx.close());

  const NO_ACCESS = 'Bu projeyi görüntüleme yetkiniz bulunmamaktadır';

  test('Senaryo 1: öğrenci adres çubuğunda başka grubun numarasını yazınca 403 alır', async () => {
    for (const url of ['/api/groups/2', '/api/groups/2/tasks', '/api/groups/2/slots']) {
      const res = await ctx.as('ali', 'GET', url);
      assert.equal(res.status, 403, url);
      assert.equal(res.body.message, NO_ACCESS);
    }
  });

  test('Senaryo 2: danışman başka danışmanın grubunun görev ve teslim sayfalarına erişemez', async () => {
    assert.equal((await ctx.as('emre', 'GET', '/api/groups/2')).status, 403);
    assert.equal((await ctx.as('emre', 'GET', '/api/groups/2/tasks')).status, 403);
    assert.equal((await ctx.as('ayse', 'GET', '/api/tasks/1')).status, 403);
  });

  test('Senaryo 3: öğrenci başka grubun proje teslim kaydını açamaz', async () => {
    // Grup 2'ye teslim eklenir
    const sub = await ctx.as('mehmet', 'POST', '/api/tasks/3/submissions', { description: 'Literatür listesi' });
    assert.equal(sub.status, 201);
    const res = await ctx.as('ali', 'GET', `/api/submissions/${sub.body.id}`);
    assert.equal(res.status, 403);
    assert.equal(JSON.stringify(res.body).includes('Literatür listesi'), false, 'teslim içeriği sızmamalı');

    assert.equal((await ctx.as('mehmet', 'GET', `/api/submissions/${sub.body.id}`)).status, 200);
    assert.equal((await ctx.as('ayse', 'GET', `/api/submissions/${sub.body.id}`)).status, 200);
  });

  test('NFR-02 Senaryo 2: öğrenci belirteciyle "teslim onayla" çağrılırsa 403, teslim durumu değişmez', async () => {
    const res = await ctx.as('zeynep', 'POST', '/api/submissions/2/feedback', { decision: 'APPROVED' });
    assert.equal(res.status, 403);
    const task = await ctx.prisma.task.findUnique({ where: { id: 2 } });
    assert.equal(task.status, 'TESLIM_EDILDI');
  });

  test('öğrenci başka grubun görevine teslim yapamaz; başka grubun görüşmesini iptal edemez', async () => {
    assert.equal((await ctx.as('ali', 'POST', '/api/tasks/3/submissions', { description: 'x' })).status, 403);
    assert.equal((await ctx.as('mehmet', 'POST', '/api/meetings/1/cancel', {})).status, 403);
  });

  test('danışman başka danışmanın grubundaki teslimi değerlendiremez', async () => {
    assert.equal((await ctx.as('ayse', 'POST', '/api/submissions/2/feedback', { decision: 'APPROVED' })).status, 403);
  });

  test('yetki matrisi: rolün yapamayacağı işlemler 403 döner', async () => {
    const forbidden = [
      ['emre', 'POST', '/api/groups', { title: 'x' }],                       // danışman grup oluşturamaz
      ['emre', 'POST', '/api/groups/1/invitations', { email: 'a@std.maltepe.edu.tr' }], // danışman davet edemez
      ['emre', 'PUT', '/api/groups/1/advisor', { advisorId: 2 }],            // danışman danışman seçemez
      ['emre', 'PUT', '/api/groups/1/project', { title: 'x' }],              // danışman projeyi güncelleyemez
      ['emre', 'POST', '/api/meetings', { slotId: 3, topic: 'x' }],          // danışman talep oluşturamaz
      ['emre', 'POST', '/api/tasks/1/submissions', { description: 'x' }],   // danışman teslim yapamaz
      ['emre', 'GET', '/api/advisors'],                                      // liste yalnızca öğrenciye
      ['emre', 'GET', '/api/invitations'],
      ['zeynep', 'PUT', '/api/groups/1/advisor', { advisorId: 1 }],          // lider olmayan üye danışman seçemez
      ['zeynep', 'POST', '/api/groups/1/invitations', { email: 'a@std.maltepe.edu.tr' }],
      ['ali', 'GET', '/api/slots'],                                          // öğrenci slot yönetemez
      ['ali', 'POST', '/api/slots', { startTime: inHours(50), endTime: inHours(50.5) }],
      ['ali', 'POST', '/api/meetings/1/approve'],
      ['ali', 'POST', '/api/meetings/1/reject', { reason: 'x' }],
      ['ali', 'POST', '/api/meetings/1/complete', { note: 'x' }],
      ['ali', 'POST', '/api/groups/1/tasks', { title: 'x', dueDate: inHours(50) }],
      ['ali', 'POST', '/api/submissions/2/feedback', { decision: 'APPROVED' }],
    ];
    for (const [who, method, url, body] of forbidden) {
      const res = await ctx.as(who, method, url, body);
      assert.equal(res.status, 403, `${who} ${method} ${url} → ${res.status} ${JSON.stringify(res.body)}`);
    }
  });

  test('oturumsuz kullanıcı hiçbir korunan uca erişemez (401)', async () => {
    const urls = [
      ['GET', '/api/groups'], ['GET', '/api/groups/1'], ['GET', '/api/groups/1/tasks'], ['GET', '/api/meetings'],
      ['GET', '/api/slots'], ['GET', '/api/notifications'], ['GET', '/api/advisors'], ['GET', '/api/submissions/1'],
      ['POST', '/api/meetings'], ['POST', '/api/tasks/1/submissions'], ['POST', '/api/submissions/1/feedback'],
    ];
    for (const [method, url] of urls) {
      const res = await ctx.api(method, url, method === 'GET' ? {} : { body: {} });
      assert.equal(res.status, 401, `${method} ${url}`);
    }
  });

  test('NFR-04: hiçbir rol kayıt silemez (405)', async () => {
    for (const url of ['/api/submissions/1', '/api/groups/1', '/api/tasks/1', '/api/notifications/1']) {
      assert.equal((await ctx.as('emre', 'DELETE', url)).status, 405, url);
      assert.equal((await ctx.as('ali', 'DELETE', url)).status, 405, url);
    }
  });

  test('olmayan kayıtlar 404, geçersiz numaralar 400 döner', async () => {
    assert.equal((await ctx.as('ali', 'GET', '/api/groups/999')).status, 404);
    assert.equal((await ctx.as('ali', 'GET', '/api/groups/abc/tasks')).status, 400);
    assert.equal((await ctx.as('ali', 'GET', '/api/tasks/999')).status, 404);
    assert.equal((await ctx.as('ali', 'GET', '/api/submissions/1.5')).status, 400);
    assert.equal((await ctx.as('emre', 'POST', '/api/meetings/999/approve')).status, 404);
  });
});
