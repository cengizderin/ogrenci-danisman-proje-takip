// FR-11 görev atama, FR-12 ilerleme, FR-13 proje teslimi, FR-14 değerlendirme, FR-15 teslim geçmişi
// BR-10 … BR-15, BR-19, NFR-04, NFR-07, NFR-08
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, SKIP, inHours } = require('./helpers');

describe('Görev, proje teslimi ve geri bildirim (FR-11 – FR-15)', { skip: SKIP }, () => {
  let ctx;
  let taskId;
  before(async () => { ctx = await startApp(); });
  after(async () => ctx && ctx.close());

  test('FR-11 / BR-10: görev başlığı ve son teslim tarihi zorunludur; geçmiş tarih olamaz', async () => {
    const noTitle = await ctx.as('emre', 'POST', '/api/groups/1/tasks', { title: '', dueDate: inHours(48) });
    assert.equal(noTitle.status, 400);
    assert.equal(noTitle.body.message, 'Görev başlığı zorunludur');

    const noDate = await ctx.as('emre', 'POST', '/api/groups/1/tasks', { title: 'Test planı' });
    assert.equal(noDate.status, 400);

    const past = await ctx.as('emre', 'POST', '/api/groups/1/tasks', { title: 'Test planı', dueDate: inHours(-1) });
    assert.equal(past.status, 400);
    assert.match(past.body.message, /geçmiş bir zaman olamaz/);
  });

  test('FR-11: danışman kendi grubuna görev atar; görev "Yapılacak" olur, üyelere bildirim gider', async () => {
    const res = await ctx.as('emre', 'POST', '/api/groups/1/tasks', {
      title: 'Test planı', description: 'Birim ve entegrasyon testlerini planlayın', dueDate: inHours(48),
    });
    assert.equal(res.status, 201);
    taskId = res.body.id;
    assert.equal(res.body.status, 'YAPILACAK');

    const log = await ctx.prisma.auditLog.findFirst({ where: { entityType: 'tasks', entityId: taskId, action: 'CREATE' } });
    assert.equal(log.userId, 1);

    const notes = await ctx.as('ali', 'GET', '/api/notifications');
    assert.ok(notes.body.items.some((n) => n.type === 'TASK_ASSIGNED'));
    assert.ok(notes.body.unread >= 1);
  });

  test('FR-11: öğrenci görev atayamaz; danışman başka danışmanın grubuna görev atayamaz', async () => {
    assert.equal((await ctx.as('ali', 'POST', '/api/groups/1/tasks', { title: 'X', dueDate: inHours(48) })).status, 403);
    assert.equal((await ctx.as('ayse', 'POST', '/api/groups/1/tasks', { title: 'X', dueDate: inHours(48) })).status, 403);
  });

  test('FR-12: görevler son teslim tarihine göre sıralı gelir; geciken görev işaretlenir', async () => {
    // Grup 2'nin görevi son tarihi geçmiş ve teslim edilmemiş hâle getirilir
    await ctx.prisma.task.update({ where: { id: 3 }, data: { dueDate: new Date(inHours(-2)) } });
    const res = await ctx.as('mehmet', 'GET', '/api/groups/2/tasks');
    assert.equal(res.status, 200);
    assert.equal(res.body[0].isOverdue, true);

    const g1 = await ctx.as('ali', 'GET', '/api/groups/1/tasks');
    const dues = g1.body.map((t) => new Date(t.dueDate).getTime());
    assert.deepEqual(dues, [...dues].sort((a, b) => a - b));
    // Teslim edilmiş görev son tarihi geçse de "Gecikmiş" sayılmaz (BR-16)
    assert.equal(g1.body.find((t) => t.id === 2).isOverdue, false);
  });

  test('FR-12: danışman "İnceleme Bekleyenler" filtresiyle yalnızca teslim edilmiş görevleri görür', async () => {
    const res = await ctx.as('emre', 'GET', '/api/groups/1/tasks?filter=review');
    assert.equal(res.status, 200);
    assert.ok(res.body.length >= 1);
    assert.ok(res.body.every((t) => t.status === 'TESLIM_EDILDI'));
  });

  test('FR-13 / BR-12: açıklamasız veya 2000 karakteri aşan teslim reddedilir; görev durumu değişmez', async () => {
    const empty = await ctx.as('ali', 'POST', `/api/tasks/${taskId}/submissions`, { description: '   ' });
    assert.equal(empty.status, 400);
    assert.match(empty.body.message, /Teslim açıklaması zorunludur/);

    const long = await ctx.as('ali', 'POST', `/api/tasks/${taskId}/submissions`, { description: 'a'.repeat(2001) });
    assert.equal(long.status, 400);

    const task = await ctx.prisma.task.findUnique({ where: { id: taskId } });
    assert.equal(task.status, 'YAPILACAK');
    assert.equal(await ctx.prisma.projectSubmission.count({ where: { taskId } }), 0, 'NFR-04: yarım kayıt kalmamalı');
  });

  test('FR-13 / BR-19: zamanında proje teslimi; görev "Teslim Edildi" olur, teslim eden ve zaman kaydedilir', async () => {
    const res = await ctx.as('zeynep', 'POST', `/api/tasks/${taskId}/submissions`, { description: 'Test planı v1 hazır.' });
    assert.equal(res.status, 201);
    assert.equal(res.body.submissionNo, 1);
    assert.equal(res.body.isLate, false);
    assert.equal(res.body.submitter.fullName, 'Zeynep Öğrenci');
    assert.ok(res.body.submittedAt);
    assert.equal(res.body.task.status, 'TESLIM_EDILDI');

    const log = await ctx.prisma.auditLog.findFirst({ where: { entityType: 'project_submissions', entityId: res.body.id } });
    assert.equal(log.userId, 4, 'NFR-07: teslim eden öğrenci kaydedilmeli');
  });

  test('BR-15: inceleme beklerken ikinci teslim yapılamaz', async () => {
    const res = await ctx.as('ali', 'POST', `/api/tasks/${taskId}/submissions`, { description: 'Bir daha' });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /BR-15/);
  });

  test('FR-14 / BR-13: düzeltme isteğinde açıklama zorunludur; öğrenci değerlendirme yapamaz', async () => {
    const sub = await ctx.prisma.projectSubmission.findFirst({ where: { taskId } });
    const noComment = await ctx.as('emre', 'POST', `/api/submissions/${sub.id}/feedback`, { decision: 'REVISION_REQUESTED' });
    assert.equal(noComment.status, 400);
    assert.match(noComment.body.message, /zorunludur/);

    const byStudent = await ctx.as('ali', 'POST', `/api/submissions/${sub.id}/feedback`, { decision: 'APPROVED' });
    assert.equal(byStudent.status, 403);

    const badDecision = await ctx.as('emre', 'POST', `/api/submissions/${sub.id}/feedback`, { decision: 'BELKI' });
    assert.equal(badDecision.status, 400);
  });

  test('FR-14: düzeltme istenir; görev "Düzeltme Bekliyor" olur ve not öğrenciye görünür', async () => {
    const sub = await ctx.prisma.projectSubmission.findFirst({ where: { taskId } });
    const res = await ctx.as('emre', 'POST', `/api/submissions/${sub.id}/feedback`, {
      decision: 'REVISION_REQUESTED', comment: 'Performans testlerini de ekleyin.',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.task.status, 'DUZELTME_BEKLIYOR');

    const again = await ctx.as('emre', 'POST', `/api/submissions/${sub.id}/feedback`, { decision: 'APPROVED' });
    assert.equal(again.status, 409, 'aynı teslim iki kez değerlendirilemez');

    const log = await ctx.prisma.auditLog.findFirst({
      where: { entityType: 'tasks', entityId: taskId, newStatus: 'DUZELTME_BEKLIYOR' },
    });
    assert.equal(log.userId, 1);
  });

  test('FR-15 / BR-15: düzeltme sonrası 2. teslim; önceki teslim ve notu saklanır', async () => {
    const res = await ctx.as('ali', 'POST', `/api/tasks/${taskId}/submissions`, { description: 'Test planı v2: performans eklendi.' });
    assert.equal(res.status, 201);
    assert.equal(res.body.submissionNo, 2);

    const tasks = await ctx.as('zeynep', 'GET', '/api/groups/1/tasks');
    const task = tasks.body.find((t) => t.id === taskId);
    assert.equal(task.submissions.length, 2);
    assert.equal(task.submissions[0].feedback.comment, 'Performans testlerini de ekleyin.');
    assert.equal(task.submissions[1].feedback, null);
  });

  test('FR-14: yalnızca en son teslim değerlendirilebilir', async () => {
    const first = await ctx.prisma.projectSubmission.findFirst({ where: { taskId, submissionNo: 1 } });
    // İlk teslimin geri bildirimi silinmiş gibi davranılamaz; ikinci bir karar 409 döner
    const res = await ctx.as('emre', 'POST', `/api/submissions/${first.id}/feedback`, { decision: 'APPROVED' });
    assert.equal(res.status, 409);
  });

  test('FR-14 / BR-14: onaylanan görev kilitlenir; yeni teslim yapılamaz, teslim değiştirilemez', async () => {
    const latest = await ctx.prisma.projectSubmission.findFirst({ where: { taskId, submissionNo: 2 } });
    const ok = await ctx.as('emre', 'POST', `/api/submissions/${latest.id}/feedback`, { decision: 'APPROVED', comment: 'Uygun.' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.task.status, 'TAMAMLANDI');

    const resubmit = await ctx.as('ali', 'POST', `/api/tasks/${taskId}/submissions`, { description: 'v3' });
    assert.equal(resubmit.status, 409);
    assert.match(resubmit.body.message, /BR-14/);

    // NFR-04: silme ve düzenleme için API ucu yoktur
    assert.equal((await ctx.as('ali', 'DELETE', `/api/submissions/${latest.id}`)).status, 405);
    assert.equal((await ctx.as('ali', 'PUT', `/api/submissions/${latest.id}`, { description: 'x' })).status, 404);
  });

  test('BR-11 / NFR-08: son tarihten sonra teslim engellenmez, "Geç Teslim" işaretlenir (sunucu saatiyle)', async () => {
    const created = await ctx.as('emre', 'POST', '/api/groups/1/tasks', { title: 'Geç görev', dueDate: inHours(24) });
    await ctx.prisma.task.update({ where: { id: created.body.id }, data: { dueDate: new Date(inHours(-0.1)) } });
    const res = await ctx.as('ali', 'POST', `/api/tasks/${created.body.id}/submissions`, { description: 'Geç de olsa teslim' });
    assert.equal(res.status, 201);
    assert.equal(res.body.isLate, true);

    const notes = await ctx.as('emre', 'GET', '/api/notifications');
    assert.ok(notes.body.items.some((n) => /geç teslim/.test(n.message)));
  });

  test('bildirimler okundu olarak işaretlenir', async () => {
    const res = await ctx.as('ali', 'POST', '/api/notifications/read-all');
    assert.equal(res.status, 200);
    const after = await ctx.as('ali', 'GET', '/api/notifications');
    assert.equal(after.body.unread, 0);
  });
});
