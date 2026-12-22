// FR-02 grup oluşturma, FR-03 davet (BR-01, BR-02), FR-04 danışman seçimi (BR-04), FR-05 proje bilgisi, FR-06
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, SKIP, PASSWORD } = require('./helpers');

describe('Grup, davet, danışman ve proje (FR-02 – FR-06)', { skip: SKIP }, () => {
  let ctx;
  let can; // yeni kayıt olan öğrencinin belirteci
  let canGroupId;

  before(async () => {
    ctx = await startApp();
    const res = await ctx.api('POST', '/api/auth/register', {
      body: { fullName: 'Can Yılmaz', email: 'can.yilmaz@std.maltepe.edu.tr', password: 'Guvenli123' },
    });
    can = res.body.token;
  });
  after(async () => ctx && ctx.close());

  const asCan = (method, url, body) => ctx.api(method, url, { token: can, body });

  test('grubu olmayan öğrenci için grup listesi boştur', async () => {
    const res = await asCan('GET', '/api/groups');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });

  test('FR-05: proje başlığı boşsa grup oluşturulmaz', async () => {
    const res = await asCan('POST', '/api/groups', { title: '   ', topic: 'Yapay zekâ' });
    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Proje başlığı zorunludur');
  });

  test('FR-02: öğrenci grup oluşturur ve otomatik olarak grup lideri olur', async () => {
    const res = await asCan('POST', '/api/groups', { title: 'Kampüs Etkinlik Takvimi', topic: 'Web', description: 'Etkinlik planlama' });
    assert.equal(res.status, 201);
    canGroupId = res.body.id;
    assert.equal(res.body.leader.fullName, 'Can Yılmaz');
    assert.equal(res.body.members.length, 1);
    assert.equal(res.body.project.title, 'Kampüs Etkinlik Takvimi');
    assert.equal(res.body.advisor, null);

    const me = await asCan('GET', '/api/auth/me');
    assert.equal(me.body.groupId, canGroupId);
    assert.equal(me.body.isLeader, true);
  });

  test('FR-02 / BR-02: aktif grubu olan öğrenci ikinci grup oluşturamaz', async () => {
    const res = await asCan('POST', '/api/groups', { title: 'İkinci grup' });
    assert.equal(res.status, 409);
    assert.equal(res.body.message, 'Zaten aktif bir proje grubunuz bulunmaktadır');
  });

  test('danışman grup oluşturamaz (403)', async () => {
    const res = await ctx.as('emre', 'POST', '/api/groups', { title: 'Danışman grubu' });
    assert.equal(res.status, 403);
  });

  test('FR-03: lider olmayan üye davet gönderemez', async () => {
    const res = await ctx.as('zeynep', 'POST', '/api/groups/1/invitations', { email: 'x@std.maltepe.edu.tr' });
    assert.equal(res.status, 403);
  });

  test('FR-03 / BR-01: 2 kişilik gruba üçüncü kişi davet edilemez', async () => {
    const res = await ctx.as('ali', 'POST', '/api/groups/1/invitations', { email: 'ucuncu@std.maltepe.edu.tr' });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /en fazla 2 kişiden/);
  });

  test('FR-03: kurum dışı e-postaya, kendine, danışmana ve grubu olan öğrenciye davet gönderilemez', async () => {
    const cases = [
      ['dis@gmail.com', 400],
      ['can.yilmaz@std.maltepe.edu.tr', 400],
      ['emre.danisman@maltepe.edu.tr', 400],
      ['ali.ogrenci@std.maltepe.edu.tr', 409],
    ];
    for (const [email, status] of cases) {
      const res = await asCan('POST', `/api/groups/${canGroupId}/invitations`, { email });
      assert.equal(res.status, status, email);
    }
  });

  test('FR-03: lider davet gönderir; aynı kişiye ikinci bekleyen davet gönderilemez', async () => {
    const first = await asCan('POST', `/api/groups/${canGroupId}/invitations`, { email: 'Ece.Kaya@std.maltepe.edu.tr' });
    assert.equal(first.status, 201);
    assert.equal(first.body.invitedEmail, 'ece.kaya@std.maltepe.edu.tr');
    assert.equal(first.body.token, undefined, 'davet belirteci yanıtta dönmemeli');

    const again = await asCan('POST', `/api/groups/${canGroupId}/invitations`, { email: 'ece.kaya@std.maltepe.edu.tr' });
    assert.equal(again.status, 409);
    assert.equal(again.body.message, 'Bu öğrenciye zaten bekleyen bir davet gönderilmiş');
  });

  test('FR-03: davet edilen öğrenci kayıt olunca daveti görür ve kabul eder; grup 2 kişi olur', async () => {
    const reg = await ctx.api('POST', '/api/auth/register', {
      body: { fullName: 'Ece Kaya', email: 'ece.kaya@std.maltepe.edu.tr', password: 'Guvenli123' },
    });
    const ece = reg.body.token;
    const list = await ctx.api('GET', '/api/invitations', { token: ece });
    assert.equal(list.status, 200);
    assert.equal(list.body.length, 1);
    assert.equal(list.body[0].group.project.title, 'Kampüs Etkinlik Takvimi');

    const accept = await ctx.api('POST', `/api/invitations/${list.body[0].id}/accept`, { token: ece });
    assert.equal(accept.status, 200);
    assert.equal(accept.body.groupId, canGroupId);

    const group = await asCan('GET', `/api/groups/${canGroupId}`);
    assert.equal(group.body.members.length, 2);

    // Liderine bildirim gitti
    const notes = await asCan('GET', '/api/notifications');
    assert.ok(notes.body.items.some((n) => n.type === 'INVITATION_ACCEPTED'));
  });

  test('başkasının davetini kabul etmek 404 döner', async () => {
    // Seed: Grup 2'den Elif'e bekleyen davet (id 2)
    const res = await ctx.as('zeynep', 'POST', '/api/invitations/2/accept');
    assert.equal(res.status, 404);
  });

  test('BR-01: davet kabul edilirken grup dolmuşsa veritabanı da engeller', async () => {
    // Grup 2'ye (1 üye) Elif'in daveti var; araya bir üye eklenip grup doldurulur
    await ctx.prisma.user.create({
      data: { email: 'dolgu@std.maltepe.edu.tr', fullName: 'Dolgu Öğrenci', role: 'STUDENT', passwordHash: 'x' },
    });
    const dolgu = await ctx.prisma.user.findUnique({ where: { email: 'dolgu@std.maltepe.edu.tr' } });
    await ctx.prisma.groupMember.create({ data: { groupId: 2, studentId: dolgu.id } });

    const res = await ctx.as('elif', 'POST', '/api/invitations/2/accept');
    assert.equal(res.status, 409);
    assert.match(res.body.message, /en fazla 2 kişiden/);
    assert.equal(await ctx.prisma.groupMember.count({ where: { studentId: 6 } }), 0, 'Elif gruba eklenmemeli');

    await ctx.prisma.groupMember.delete({ where: { groupId_studentId: { groupId: 2, studentId: dolgu.id } } });
  });

  test('FR-04: lider danışman listesini görür ve danışman seçer; danışmana bildirim gider', async () => {
    const advisors = await asCan('GET', '/api/advisors');
    assert.equal(advisors.status, 200);
    assert.deepEqual(advisors.body.map((a) => a.fullName).sort(), ['Dr. Ayşe Danışman', 'Dr. Emre Danışman']);

    const res = await asCan('PUT', `/api/groups/${canGroupId}/advisor`, { advisorId: 2 });
    assert.equal(res.status, 200);
    assert.equal(res.body.advisor.fullName, 'Dr. Ayşe Danışman');

    const notes = await ctx.as('ayse', 'GET', '/api/notifications');
    assert.ok(notes.body.items.some((n) => n.type === 'GROUP_ASSIGNED'));
  });

  test('FR-04 / BR-04: danışman atandıktan sonra değiştirilemez', async () => {
    const res = await asCan('PUT', `/api/groups/${canGroupId}/advisor`, { advisorId: 1 });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /BR-04/);
  });

  test('FR-04: danışman olmayan kişi danışman seçilemez', async () => {
    await ctx.prisma.projectGroup.update({ where: { id: canGroupId }, data: { advisorId: null } });
    const res = await asCan('PUT', `/api/groups/${canGroupId}/advisor`, { advisorId: 3 });
    assert.equal(res.status, 400);
    await ctx.prisma.projectGroup.update({ where: { id: canGroupId }, data: { advisorId: 2 } });
  });

  test('FR-05: her iki üye de proje bilgisini günceller; başlık zorunludur', async () => {
    const updated = await ctx.as('zeynep', 'PUT', '/api/groups/1/project', {
      title: 'Akıllı Kampüs Otopark Sistemi v2', topic: 'IoT', description: 'Güncel açıklama',
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.title, 'Akıllı Kampüs Otopark Sistemi v2');

    const empty = await ctx.as('ali', 'PUT', '/api/groups/1/project', { title: '' });
    assert.equal(empty.status, 400);
    assert.equal(empty.body.message, 'Proje başlığı zorunludur');
  });

  test('FR-05: danışman proje bilgisini görüntüler ama güncelleyemez', async () => {
    const view = await ctx.as('emre', 'GET', '/api/groups/1');
    assert.equal(view.status, 200);
    assert.equal(view.body.project.title, 'Akıllı Kampüs Otopark Sistemi v2');
    const edit = await ctx.as('emre', 'PUT', '/api/groups/1/project', { title: 'Değişiklik' });
    assert.equal(edit.status, 403);
  });

  test('FR-06: danışman yalnızca kendi gruplarını özet sayılarla görür', async () => {
    const res = await ctx.as('emre', 'GET', '/api/groups');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((g) => g.id), [1]);
    // Seed: 1 bekleyen görüşme, 1 inceleme bekleyen teslim (ER diyagramı)
    assert.deepEqual(res.body[0].summary, { pendingMeetings: 1, awaitingReview: 1, overdueTasks: 0 });

    const ayse = await ctx.as('ayse', 'GET', '/api/groups');
    assert.deepEqual(ayse.body.map((g) => g.id).sort(), [2, canGroupId].sort());
  });

  test('FR-06: grubu olmayan danışman için liste boştur', async () => {
    await ctx.prisma.user.create({
      data: {
        email: 'yeni.danisman@maltepe.edu.tr', fullName: 'Dr. Yeni Danışman', role: 'ADVISOR',
        passwordHash: await require('../../src/auth').hashPassword(PASSWORD),
      },
    });
    const login = await ctx.api('POST', '/api/auth/login', { body: { email: 'yeni.danisman@maltepe.edu.tr', password: PASSWORD } });
    const res = await ctx.api('GET', '/api/groups', { token: login.body.token });
    assert.deepEqual(res.body, []);
  });
});
