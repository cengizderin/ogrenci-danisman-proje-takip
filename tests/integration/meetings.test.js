// FR-07 slot, FR-08 talep, FR-09 onay/ret, FR-10 takip/iptal/tamamlama — BR-05 … BR-09, NFR-07, NFR-08
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, SKIP, inHours } = require('./helpers');

describe('Görüşme planlama (FR-07 – FR-10)', { skip: SKIP }, () => {
  let ctx;
  before(async () => { ctx = await startApp(); });
  after(async () => ctx && ctx.close());

  const createSlot = (who, startH, endH) =>
    ctx.as(who, 'POST', '/api/slots', { startTime: inHours(startH), endTime: inHours(endH) });

  test('FR-07: danışman ileri bir tarihe 30 dakikalık slot tanımlar; slot "Müsait" olur', async () => {
    const res = await createSlot('emre', 72, 72.5);
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'MUSAIT');
  });

  test('FR-07 / BR-05: geçmiş zamana slot tanımlanamaz', async () => {
    const res = await createSlot('emre', -1, -0.5);
    assert.equal(res.status, 400);
    assert.match(res.body.message, /Geçmiş bir zamana uygunluk tanımlanamaz/);
  });

  test('BR-05: 30 dakikadan kısa slot ve ters aralık reddedilir', async () => {
    assert.equal((await createSlot('emre', 80, 80.25)).status, 400);
    assert.equal((await createSlot('emre', 81, 80)).status, 400);
  });

  test('BR-05: aynı danışmanın slotları çakışamaz', async () => {
    const res = await createSlot('emre', 72.25, 72.75);
    assert.equal(res.status, 409);
    assert.match(res.body.message, /çakışıyor/);
  });

  test('öğrenci slot tanımlayamaz (403)', async () => {
    assert.equal((await createSlot('ali', 90, 90.5)).status, 403);
  });

  test('FR-08: öğrenci danışmanının müsait slotlarını görür ve talep oluşturur; slot "Beklemede" olur', async () => {
    const slots = await ctx.as('ali', 'GET', '/api/groups/1/slots');
    assert.equal(slots.status, 200);
    const slot = slots.body.find((s) => new Date(s.startTime) > new Date(inHours(71)));
    assert.ok(slot, 'yeni tanımlanan slot listede olmalı');
    assert.ok(slots.body.every((s) => s.status === 'MUSAIT' && s.advisorId === 1));

    const res = await ctx.as('ali', 'POST', '/api/meetings', { slotId: slot.id, topic: 'ERD incelemesi' });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'BEKLEMEDE');
    assert.equal(res.body.slot.status, 'BEKLEMEDE');

    // BR-06: bekleyen talep slotu kilitler
    const again = await ctx.as('zeynep', 'POST', '/api/meetings', { slotId: slot.id, topic: 'Tekrar' });
    assert.equal(again.status, 409);
    const listed = await ctx.as('ali', 'GET', '/api/groups/1/slots');
    assert.equal(listed.body.some((s) => s.id === slot.id), false);
  });

  test('FR-08: görüşme konusu zorunludur', async () => {
    const slot = await createSlot('emre', 96, 96.5);
    const res = await ctx.as('ali', 'POST', '/api/meetings', { slotId: slot.body.id, topic: ' ' });
    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Görüşme konusu zorunludur');
  });

  test('FR-08 / BR-07: başlamasına 2 saatten az kalan slot için talep oluşturulamaz', async () => {
    const soon = await createSlot('emre', 1.5, 2);
    const res = await ctx.as('ali', 'POST', '/api/meetings', { slotId: soon.body.id, topic: 'Acil' });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /2 saatten az kala yeni randevu oluşturulamaz/);
  });

  test('öğrenci başka danışmanın slotunu talep edemez', async () => {
    const other = await createSlot('ayse', 100, 100.5);
    const res = await ctx.as('ali', 'POST', '/api/meetings', { slotId: other.body.id, topic: 'Deneme' });
    assert.equal(res.status, 404);
  });

  test('BR-06: aynı slota eşzamanlı iki talepten yalnızca biri kabul edilir', async () => {
    const slot = await createSlot('emre', 110, 110.5);
    const [a, b] = await Promise.all([
      ctx.as('ali', 'POST', '/api/meetings', { slotId: slot.body.id, topic: 'Eşzamanlı A' }),
      ctx.as('zeynep', 'POST', '/api/meetings', { slotId: slot.body.id, topic: 'Eşzamanlı B' }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    assert.equal(await ctx.prisma.meeting.count({ where: { slotId: slot.body.id } }), 1);
  });

  test('FR-09: danışman talebi onaylar; slot dolu olur, öğrencilere bildirim ve denetim kaydı oluşur', async () => {
    const res = await ctx.as('emre', 'POST', '/api/meetings/2/approve'); // seed: bekleyen talep
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ONAYLANDI');
    assert.equal(res.body.slot.status, 'DOLU');

    const log = await ctx.prisma.auditLog.findFirst({ where: { entityType: 'meetings', entityId: 2, action: 'STATUS_CHANGE' } });
    assert.equal(log.userId, 1, 'NFR-07: işlemi yapan danışman kaydedilmeli');
    assert.equal(log.oldStatus, 'BEKLEMEDE');
    assert.equal(log.newStatus, 'ONAYLANDI');

    const notes = await ctx.as('zeynep', 'GET', '/api/notifications');
    assert.ok(notes.body.items.some((n) => /onaylandı/.test(n.message)));
  });

  test('FR-09 / BR-08: ret gerekçesi zorunludur; reddedilen slot tekrar müsait olur', async () => {
    const meetings = await ctx.as('emre', 'GET', '/api/meetings');
    const pending = meetings.body.find((m) => m.status === 'BEKLEMEDE');

    const noReason = await ctx.as('emre', 'POST', `/api/meetings/${pending.id}/reject`, { reason: '' });
    assert.equal(noReason.status, 400);
    assert.equal(noReason.body.message, 'Ret gerekçesi zorunludur');

    const res = await ctx.as('emre', 'POST', `/api/meetings/${pending.id}/reject`, { reason: 'O gün kurul toplantısı var' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'REDDEDILDI');
    assert.equal(res.body.rejectionReason, 'O gün kurul toplantısı var');
    assert.equal(res.body.slot.status, 'MUSAIT');

    // Öğrenci ret gerekçesini görür
    const mine = await ctx.as('ali', 'GET', '/api/meetings');
    assert.equal(mine.body.find((m) => m.id === pending.id).rejectionReason, 'O gün kurul toplantısı var');
  });

  test('FR-09: öğrenci talebi onaylayamaz/reddedemez; başka danışman da yapamaz (403)', async () => {
    const slot = await createSlot('emre', 120, 120.5);
    const m = await ctx.as('ali', 'POST', '/api/meetings', { slotId: slot.body.id, topic: 'Yetki testi' });
    assert.equal((await ctx.as('ali', 'POST', `/api/meetings/${m.body.id}/approve`)).status, 403);
    assert.equal((await ctx.as('ayse', 'POST', `/api/meetings/${m.body.id}/approve`)).status, 403);
    assert.equal((await ctx.as('mehmet', 'POST', `/api/meetings/${m.body.id}/cancel`)).status, 403);
  });

  test('FR-10: öğrenci görüşmeleri tarih sırasıyla görür', async () => {
    const res = await ctx.as('ali', 'GET', '/api/meetings');
    assert.equal(res.status, 200);
    const starts = res.body.map((m) => new Date(m.slot.startTime).getTime());
    assert.deepEqual(starts, [...starts].sort((a, b) => a - b));
    assert.ok(res.body.every((m) => m.group.id === 1));
  });

  test('FR-10 / BR-09: öğrenci 2 saatten fazla kala iptal eder; slot müsait olur, danışmana bildirim gider', async () => {
    const slot = await createSlot('emre', 130, 130.5);
    const m = await ctx.as('ali', 'POST', '/api/meetings', { slotId: slot.body.id, topic: 'İptal edilecek' });
    await ctx.as('emre', 'POST', `/api/meetings/${m.body.id}/approve`);

    const res = await ctx.as('zeynep', 'POST', `/api/meetings/${m.body.id}/cancel`, {});
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'IPTAL');
    assert.equal(res.body.cancelReason, 'Öğrenci tarafından iptal edildi');
    assert.equal(res.body.slot.status, 'MUSAIT');
  });

  test('FR-10 / BR-09: öğrenci başlangıca 2 saatten az kala iptal edemez', async () => {
    const slot = await createSlot('emre', 140, 140.5);
    const m = await ctx.as('ali', 'POST', '/api/meetings', { slotId: slot.body.id, topic: 'Geç iptal' });
    await ctx.as('emre', 'POST', `/api/meetings/${m.body.id}/approve`);
    // Slot başlangıcı 30 dakika sonraya çekilir (tetikleyici yalnızca eklemede geçmiş zamanı denetler)
    await ctx.prisma.availabilitySlot.update({
      where: { id: slot.body.id },
      data: { startTime: new Date(inHours(0.5)), endTime: new Date(inHours(1)) },
    });
    const res = await ctx.as('ali', 'POST', `/api/meetings/${m.body.id}/cancel`, {});
    assert.equal(res.status, 400);
    assert.match(res.body.message, /2 saatten az kala iptal yapılamaz/);

    // Danışman gerekçeyle her zaman iptal edebilir; gerekçesiz edemez
    assert.equal((await ctx.as('emre', 'POST', `/api/meetings/${m.body.id}/cancel`, {})).status, 400);
    const byAdvisor = await ctx.as('emre', 'POST', `/api/meetings/${m.body.id}/cancel`, { reason: 'Rahatsızlık' });
    assert.equal(byAdvisor.status, 200);
    assert.equal(byAdvisor.body.cancelReason, 'Rahatsızlık');
  });

  test('FR-10: görüşme saati gelmeden tamamlanamaz; geçtikten sonra notla tamamlanır ve not grupça görülür', async () => {
    const early = await ctx.as('emre', 'POST', '/api/meetings/2/complete', { note: 'Erken' });
    assert.equal(early.status, 400);

    const meeting = await ctx.prisma.meeting.findUnique({ where: { id: 2 } });
    await ctx.prisma.availabilitySlot.update({
      where: { id: meeting.slotId },
      data: { startTime: new Date(inHours(-1)), endTime: new Date(inHours(-0.5)) },
    });
    const res = await ctx.as('emre', 'POST', '/api/meetings/2/complete', { note: 'ERD üzerinde 3 düzeltme konuşuldu.' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'TAMAMLANDI');

    const mine = await ctx.as('zeynep', 'GET', '/api/meetings');
    assert.equal(mine.body.find((m) => m.id === 2).meetingNote, 'ERD üzerinde 3 düzeltme konuşuldu.');
  });

  test('FR-09: saati geçmiş bekleyen talep onaylanamaz, reddedilebilir', async () => {
    const slot = await createSlot('emre', 150, 150.5);
    const m = await ctx.as('ali', 'POST', '/api/meetings', { slotId: slot.body.id, topic: 'Yanıtlanmayan talep' });
    await ctx.prisma.availabilitySlot.update({
      where: { id: slot.body.id },
      data: { startTime: new Date(inHours(-3)), endTime: new Date(inHours(-2.5)) },
    });
    const res = await ctx.as('emre', 'POST', `/api/meetings/${m.body.id}/approve`);
    assert.equal(res.status, 400);
    assert.match(res.body.message, /Görüşme saati geçtiği için talep onaylanamaz/);
    assert.equal((await ctx.prisma.meeting.findUnique({ where: { id: m.body.id } })).status, 'BEKLEMEDE');

    const reject = await ctx.as('emre', 'POST', `/api/meetings/${m.body.id}/reject`, { reason: 'Saati geçti' });
    assert.equal(reject.status, 200);
  });

  test('NFR-04: görüşme silinemez (405)', async () => {
    const res = await ctx.as('emre', 'DELETE', '/api/meetings/1');
    assert.equal(res.status, 405);
  });
});
