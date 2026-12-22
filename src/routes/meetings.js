// FR-07 uygunluk saatleri (slot), FR-08 görüşme talebi, FR-09 onay/ret, FR-10 takip, iptal ve tamamlama.
// İş kuralları: BR-05, BR-06, BR-07, BR-08, BR-09. Zaman kuralları sunucu saatine göredir (NFR-08).
const express = require('express');
const { badRequest, conflict, forbidden, notFound } = require('../errors');
const { requireRole } = require('../auth');
const { requireId, text, parseDate, isAtLeastTwoHoursAway } = require('../validation');
const { findStudentGroup, loadAccessibleGroup, notify, groupMemberIds, audit, inTransaction } = require('../context');
const { handle } = require('./handle');

const meetingInclude = {
  slot: true,
  group: { select: { id: true, advisorId: true, project: { select: { title: true } } } },
  requester: { select: { id: true, fullName: true } },
};

function slotRoutes({ prisma }) {
  const router = express.Router();
  router.use(requireRole('ADVISOR'));

  // Danışmanın kendi slotları ve slottaki aktif görüşme
  router.get('/', handle(async (req, res) => {
    const slots = await prisma.availabilitySlot.findMany({
      where: { advisorId: req.user.id },
      include: {
        meetings: {
          where: { status: { in: ['BEKLEMEDE', 'ONAYLANDI'] } },
          select: { id: true, status: true, groupId: true, topic: true },
        },
      },
      orderBy: { startTime: 'asc' },
    });
    res.json(slots);
  }));

  // FR-07 / BR-05: en az 30 dk, geçmişe tanımlanamaz, çakışamaz (çakışma ve süre veritabanında da korunur)
  router.post('/', handle(async (req, res) => {
    const startTime = parseDate(req.body.startTime, 'Başlangıç zamanı');
    const endTime = parseDate(req.body.endTime, 'Bitiş zamanı');
    if (startTime <= new Date()) throw badRequest('Geçmiş bir zamana uygunluk tanımlanamaz (BR-05)');
    if (endTime <= startTime) throw badRequest('Bitiş zamanı başlangıç zamanından sonra olmalıdır');
    if (endTime - startTime < 30 * 60 * 1000) throw badRequest('Görüşme aralığı en az 30 dakika olmalıdır (BR-05)');

    const slot = await inTransaction(prisma, req.user.id, (tx) =>
      tx.availabilitySlot.create({ data: { advisorId: req.user.id, startTime, endTime } }));
    res.status(201).json({ ...slot, meetings: [] });
  }));

  return router;
}

function meetingRoutes({ prisma }) {
  const router = express.Router();

  const meetingId = (req) => requireId(req.params.id, 'Geçersiz görüşme numarası');

  // Görüşmeyi yükler ve kullanıcının bu görüşmeye erişimini doğrular (FR-16)
  async function loadMeeting(req) {
    const meeting = await prisma.meeting.findUnique({ where: { id: meetingId(req) }, include: meetingInclude });
    if (!meeting) throw notFound('Görüşme bulunamadı');
    await loadAccessibleGroup(prisma, req.user, meeting.groupId);
    if (req.user.role === 'ADVISOR' && meeting.slot.advisorId !== req.user.id) {
      throw forbidden('Bu görüşme size ait değil');
    }
    return meeting;
  }

  // FR-10: öğrenci grubunun, danışman kendi slotlarının görüşmelerini tarih sırasıyla görür
  router.get('/', handle(async (req, res) => {
    let where;
    if (req.user.role === 'STUDENT') {
      const groupId = await findStudentGroup(prisma, req.user.id);
      if (!groupId) return res.json([]);
      where = { groupId };
    } else {
      where = { slot: { advisorId: req.user.id } };
    }
    const meetings = await prisma.meeting.findMany({ where, include: meetingInclude });
    meetings.sort((a, b) => a.slot.startTime - b.slot.startTime);
    res.json(meetings);
  }));

  // FR-08: öğrenci danışmanının müsait slotu için talep oluşturur (BR-06, BR-07)
  router.post('/', requireRole('STUDENT'), handle(async (req, res) => {
    const groupId = await findStudentGroup(prisma, req.user.id);
    if (!groupId) throw conflict('Görüşme talebi için önce bir proje grubuna katılmalısınız');
    const slotId = requireId(req.body.slotId, 'Geçerli bir görüşme aralığı seçin');
    const topic = text(req.body.topic, { field: 'Görüşme konusu', required: true, max: 200 });

    const group = await prisma.projectGroup.findUnique({ where: { id: groupId } });
    if (!group.advisorId) throw conflict('Görüşme talebi için grubunuzun önce bir danışman seçmesi gerekir');
    const slot = await prisma.availabilitySlot.findUnique({ where: { id: slotId } });
    if (!slot || slot.advisorId !== group.advisorId) throw notFound('Görüşme aralığı bulunamadı');
    if (!isAtLeastTwoHoursAway(slot.startTime)) {
      throw badRequest('Görüşme saatine 2 saatten az kala yeni randevu oluşturulamaz (BR-07)');
    }

    const meeting = await inTransaction(prisma, req.user.id, async (tx) => {
      // BR-06: bekleyen talep slotu kilitler; eşzamanlı iki talepte yalnızca biri geçer
      const { count } = await tx.availabilitySlot.updateMany({
        where: { id: slotId, status: 'MUSAIT' },
        data: { status: 'BEKLEMEDE' },
      });
      if (!count) throw conflict('Bu görüşme aralığı artık müsait değil, lütfen başka bir saat seçin');
      const created = await tx.meeting.create({ data: { slotId, groupId, requestedBy: req.user.id, topic } });
      await audit(tx, req.user.id, 'meetings', created.id, 'CREATE', null, created.status);
      await notify(tx, [group.advisorId], 'MEETING_REQUEST', `Grup ${groupId} yeni görüşme talebi oluşturdu: ${topic}`);
      return tx.meeting.findUnique({ where: { id: created.id }, include: meetingInclude });
    });
    res.status(201).json(meeting);
  }));

  // Durum geçişi: görüşme + slot durumu tek transaction içinde güncellenir
  async function transition(req, meeting, { from, data, slotStatus, notifyIds, message }) {
    return inTransaction(prisma, req.user.id, async (tx) => {
      const { count } = await tx.meeting.updateMany({ where: { id: meeting.id, status: { in: from } }, data });
      if (!count) throw conflict('Görüşmenin durumu değişmiş, lütfen sayfayı yenileyin');
      if (slotStatus) await tx.availabilitySlot.update({ where: { id: meeting.slotId }, data: { status: slotStatus } });
      await notify(tx, notifyIds, 'MEETING_UPDATE', message);
      return tx.meeting.findUnique({ where: { id: meeting.id }, include: meetingInclude });
    });
  }

  const when = (m) => m.slot.startTime.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'medium', timeStyle: 'short' });

  // FR-09: onay → slot dolu; saati geçmiş talep onaylanamaz (reddedilebilir)
  router.post('/:id/approve', requireRole('ADVISOR'), handle(async (req, res) => {
    const meeting = await loadMeeting(req);
    if (meeting.status !== 'BEKLEMEDE') throw conflict('Yalnızca bekleyen talepler onaylanabilir');
    if (meeting.slot.startTime <= new Date()) {
      throw badRequest('Görüşme saati geçtiği için talep onaylanamaz; talebi gerekçe yazarak reddedebilirsiniz');
    }
    res.json(await transition(req, meeting, {
      from: ['BEKLEMEDE'],
      data: { status: 'ONAYLANDI' },
      slotStatus: 'DOLU',
      notifyIds: await groupMemberIds(prisma, meeting.groupId),
      message: `${when(meeting)} tarihli görüşme talebiniz onaylandı.`,
    }));
  }));

  // FR-09 / BR-08: gerekçeli ret → slot tekrar müsait
  router.post('/:id/reject', requireRole('ADVISOR'), handle(async (req, res) => {
    const meeting = await loadMeeting(req);
    const reason = text(req.body.reason, { field: 'Ret gerekçesi', required: true, max: 1000 });
    if (meeting.status !== 'BEKLEMEDE') throw conflict('Yalnızca bekleyen talepler reddedilebilir');
    res.json(await transition(req, meeting, {
      from: ['BEKLEMEDE'],
      data: { status: 'REDDEDILDI', rejectionReason: reason },
      slotStatus: 'MUSAIT',
      notifyIds: await groupMemberIds(prisma, meeting.groupId),
      message: `${when(meeting)} tarihli görüşme talebiniz reddedildi. Gerekçe: ${reason}`,
    }));
  }));

  // FR-10 / BR-09: öğrenci en geç 2 saat önce (gerekçe isteğe bağlı), danışman gerekçeyle her zaman iptal eder
  router.post('/:id/cancel', handle(async (req, res) => {
    const meeting = await loadMeeting(req);
    if (!['BEKLEMEDE', 'ONAYLANDI'].includes(meeting.status)) {
      throw conflict('Yalnızca bekleyen veya onaylanmış görüşmeler iptal edilebilir');
    }
    let reason;
    let notifyIds;
    if (req.user.role === 'STUDENT') {
      if (!isAtLeastTwoHoursAway(meeting.slot.startTime)) {
        throw badRequest('Görüşme saatine 2 saatten az kala iptal yapılamaz (BR-09)');
      }
      reason = text(req.body.reason, { field: 'İptal gerekçesi', max: 1000 }) || 'Öğrenci tarafından iptal edildi';
      notifyIds = [meeting.slot.advisorId];
    } else {
      reason = text(req.body.reason, { field: 'İptal gerekçesi', required: true, max: 1000 });
      notifyIds = await groupMemberIds(prisma, meeting.groupId);
    }
    res.json(await transition(req, meeting, {
      from: ['BEKLEMEDE', 'ONAYLANDI'],
      data: { status: 'IPTAL', cancelReason: reason },
      slotStatus: 'MUSAIT',
      notifyIds,
      message: `${when(meeting)} tarihli görüşme iptal edildi. Gerekçe: ${reason}`,
    }));
  }));

  // FR-10: görüşme saati geçtikten sonra danışman "Tamamlandı" işaretler ve grupla paylaşılan not ekler
  router.post('/:id/complete', requireRole('ADVISOR'), handle(async (req, res) => {
    const meeting = await loadMeeting(req);
    const note = text(req.body.note, { field: 'Görüşme notu', max: 2000 });
    if (meeting.status !== 'ONAYLANDI') throw conflict('Yalnızca onaylanmış görüşmeler tamamlanabilir');
    if (meeting.slot.startTime > new Date()) {
      throw badRequest('Görüşme saati gelmeden görüşme tamamlandı olarak işaretlenemez');
    }
    res.json(await transition(req, meeting, {
      from: ['ONAYLANDI'],
      data: { status: 'TAMAMLANDI', meetingNote: note },
      notifyIds: await groupMemberIds(prisma, meeting.groupId),
      message: `${when(meeting)} tarihli görüşme tamamlandı olarak işaretlendi.`,
    }));
  }));

  return router;
}

module.exports = { slotRoutes, meetingRoutes };
