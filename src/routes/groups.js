// FR-02 grup oluşturma, FR-03 davet, FR-04 danışman seçimi, FR-05 proje bilgisi, FR-06 danışmanın grupları,
// FR-11/FR-12 görev atama ve görüntüleme. Erişim: FR-16 / BR-17.
const crypto = require('crypto');
const express = require('express');
const { badRequest, conflict, forbidden, notFound } = require('../errors');
const { requireRole } = require('../auth');
const {
  requireId,
  text,
  normalizeEmail,
  isCorporateEmail,
  parseDate,
  isTaskOverdue,
  TWO_HOURS_MS,
} = require('../validation');
const {
  findStudentGroup,
  loadAccessibleGroup,
  notify,
  groupMemberIds,
  audit,
  inTransaction,
} = require('../context');
const { handle } = require('./handle');

const userSelect = { select: { id: true, fullName: true, email: true } };

const groupInclude = {
  project: true,
  leader: userSelect,
  advisor: userSelect,
  members: { include: { student: userSelect }, orderBy: { joinedAt: 'asc' } },
};

const groupId = (req) => requireId(req.params.id, 'Geçersiz grup numarası');

function projectFields(body) {
  return {
    title: text(body.title, { field: 'Proje başlığı', required: true, max: 200 }),
    topic: text(body.topic, { field: 'Proje konusu', max: 200 }),
    description: text(body.description, { field: 'Proje açıklaması', max: 5000 }),
  };
}

// Görevler + teslim geçmişi (FR-12, FR-15); gecikme bilgisi sunucu saatine göre hesaplanır
async function tasksWithHistory(db, where) {
  const tasks = await db.task.findMany({
    where,
    include: {
      submissions: {
        include: { feedback: true, submitter: { select: { id: true, fullName: true } } },
        orderBy: { submissionNo: 'asc' },
      },
    },
    orderBy: { dueDate: 'asc' },
  });
  const now = new Date();
  return tasks.map((t) => ({ ...t, isOverdue: isTaskOverdue(t, now) }));
}

function groupRoutes({ prisma }) {
  const router = express.Router();

  // Öğrenci: kendi grubu (0 veya 1 kayıt). Danışman: sorumlu olduğu gruplar + özet sayılar (FR-06).
  router.get('/', handle(async (req, res) => {
    if (req.user.role === 'STUDENT') {
      const id = await findStudentGroup(prisma, req.user.id);
      if (!id) return res.json([]);
      return res.json([await prisma.projectGroup.findUnique({ where: { id }, include: groupInclude })]);
    }

    const groups = await prisma.projectGroup.findMany({
      where: { advisorId: req.user.id },
      include: groupInclude,
      orderBy: { id: 'asc' },
    });
    const ids = groups.map((g) => g.id);
    const now = new Date();
    const [pendingMeetings, awaitingReview, overdue] = await Promise.all([
      prisma.meeting.groupBy({ by: ['groupId'], where: { groupId: { in: ids }, status: 'BEKLEMEDE' }, _count: true }),
      prisma.task.groupBy({ by: ['groupId'], where: { groupId: { in: ids }, status: 'TESLIM_EDILDI' }, _count: true }),
      prisma.task.groupBy({ by: ['groupId'], where: { groupId: { in: ids }, status: 'YAPILACAK', dueDate: { lt: now } }, _count: true }),
    ]);
    const count = (rows, id) => rows.find((r) => r.groupId === id)?._count ?? 0;
    res.json(groups.map((g) => ({
      ...g,
      summary: {
        pendingMeetings: count(pendingMeetings, g.id),
        awaitingReview: count(awaitingReview, g.id),
        overdueTasks: count(overdue, g.id),
      },
    })));
  }));

  // FR-02: öğrenci grup oluşturur, kurucu grup lideri olur (BR-02, BR-03)
  router.post('/', requireRole('STUDENT'), handle(async (req, res) => {
    const project = projectFields(req.body);
    const group = await inTransaction(prisma, req.user.id, async (tx) => {
      if (await findStudentGroup(tx, req.user.id)) throw conflict('Zaten aktif bir proje grubunuz bulunmaktadır');
      const created = await tx.projectGroup.create({ data: { leaderId: req.user.id } });
      await tx.groupMember.create({ data: { groupId: created.id, studentId: req.user.id } });
      await tx.project.create({ data: { groupId: created.id, ...project } });
      // Öğrenci artık bir grupta olduğu için bekleyen diğer davetleri geçersiz olur
      await tx.groupInvitation.updateMany({
        where: { invitedEmail: { equals: req.user.email, mode: 'insensitive' }, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });
      await audit(tx, req.user.id, 'project_groups', created.id, 'CREATE', null, 'ACTIVE');
      return tx.projectGroup.findUnique({ where: { id: created.id }, include: groupInclude });
    });
    res.status(201).json(group);
  }));

  router.get('/:id', handle(async (req, res) => {
    const id = groupId(req);
    await loadAccessibleGroup(prisma, req.user, id);
    const group = await prisma.projectGroup.findUnique({
      where: { id },
      include: {
        ...groupInclude,
        invitations: req.user.role === 'STUDENT'
          ? { where: { status: 'PENDING' }, select: { id: true, invitedEmail: true, createdAt: true } }
          : false,
      },
    });
    res.json(group);
  }));

  // FR-05: proje bilgisini grubun her iki üyesi günceller; danışman yalnızca görüntüler (BR-03)
  router.put('/:id/project', requireRole('STUDENT'), handle(async (req, res) => {
    const id = groupId(req);
    await loadAccessibleGroup(prisma, req.user, id);
    const data = projectFields(req.body);
    const project = await prisma.project.upsert({
      where: { groupId: id },
      update: { ...data, updatedAt: new Date() },
      create: { groupId: id, ...data },
    });
    res.json(project);
  }));

  // FR-04: grup lideri danışman seçer; atandıktan sonra grup tarafından değiştirilemez (BR-04)
  router.put('/:id/advisor', requireRole('STUDENT'), handle(async (req, res) => {
    const id = groupId(req);
    const group = await loadAccessibleGroup(prisma, req.user, id);
    if (group.leaderId !== req.user.id) throw forbidden('Danışmanı yalnızca grup lideri seçebilir');
    if (group.advisorId) throw conflict('Grubun danışmanı zaten atanmış; danışman değiştirilemez (BR-04)');
    const advisorId = requireId(req.body.advisorId, 'Geçerli bir danışman seçin');
    const advisor = await prisma.user.findUnique({ where: { id: advisorId } });
    if (!advisor || advisor.role !== 'ADVISOR') throw badRequest('Seçilen kişi danışman değil');

    const updated = await inTransaction(prisma, req.user.id, async (tx) => {
      // Eşzamanlı iki seçimde yalnızca ilki geçerli olur
      const { count } = await tx.projectGroup.updateMany({ where: { id, advisorId: null }, data: { advisorId } });
      if (!count) throw conflict('Grubun danışmanı zaten atanmış; danışman değiştirilemez (BR-04)');
      await audit(tx, req.user.id, 'project_groups', id, 'ADVISOR_ASSIGNED', null, String(advisorId));
      await notify(tx, [advisorId], 'GROUP_ASSIGNED', `Grup ${id} sizi danışman olarak seçti.`);
      return tx.projectGroup.findUnique({ where: { id }, include: groupInclude });
    });
    res.json(updated);
  }));

  // FR-03: grup lideri ikinci öğrenciyi davet eder; grup en fazla 2 kişidir (BR-01)
  router.post('/:id/invitations', requireRole('STUDENT'), handle(async (req, res) => {
    const id = groupId(req);
    const group = await loadAccessibleGroup(prisma, req.user, id);
    if (group.leaderId !== req.user.id) throw forbidden('Davet göndermeyi yalnızca grup lideri yapabilir');
    if (group.members.length >= 2) throw conflict('Proje grupları en fazla 2 kişiden oluşabilir (BR-01)');

    const email = normalizeEmail(req.body.email);
    if (!isCorporateEmail(email)) throw badRequest('Yalnızca kurumsal e-posta adresine (maltepe.edu.tr) davet gönderilebilir');
    if (email === req.user.email.toLowerCase()) throw badRequest('Kendinizi davet edemezsiniz');

    const invitee = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
    if (invitee?.role === 'ADVISOR') throw badRequest('Danışmanlar gruba üye olarak davet edilemez');
    if (invitee && (await findStudentGroup(prisma, invitee.id))) {
      throw conflict('Bu öğrencinin zaten aktif bir proje grubu var (BR-02)');
    }

    const invitation = await inTransaction(prisma, req.user.id, async (tx) => {
      const created = await tx.groupInvitation.create({
        data: { groupId: id, invitedEmail: email, token: crypto.randomBytes(24).toString('hex') },
        select: { id: true, groupId: true, invitedEmail: true, status: true, createdAt: true },
      });
      if (invitee) await notify(tx, [invitee.id], 'GROUP_INVITATION', `${req.user.fullName} sizi proje grubuna davet etti.`);
      return created;
    });
    res.status(201).json(invitation);
  }));

  // FR-08 için: grubun danışmanının talep edilebilir slotları (müsait ve başlangıca ≥ 2 saat)
  router.get('/:id/slots', handle(async (req, res) => {
    const id = groupId(req);
    const group = await loadAccessibleGroup(prisma, req.user, id);
    if (!group.advisorId) return res.json([]);
    const slots = await prisma.availabilitySlot.findMany({
      where: {
        advisorId: group.advisorId,
        status: 'MUSAIT',
        startTime: { gte: new Date(Date.now() + TWO_HOURS_MS) },
      },
      orderBy: { startTime: 'asc' },
    });
    res.json(slots);
  }));

  // FR-12: görevler; ?filter=review → yalnızca inceleme bekleyenler (Teslim Edildi)
  router.get('/:id/tasks', handle(async (req, res) => {
    const id = groupId(req);
    await loadAccessibleGroup(prisma, req.user, id);
    const where = { groupId: id };
    if (req.query.filter === 'review') where.status = 'TESLIM_EDILDI';
    res.json(await tasksWithHistory(prisma, where));
  }));

  // FR-11: danışman sorumlu olduğu gruba görev atar (BR-10)
  router.post('/:id/tasks', requireRole('ADVISOR'), handle(async (req, res) => {
    const id = groupId(req);
    await loadAccessibleGroup(prisma, req.user, id);
    const title = text(req.body.title, { field: 'Görev başlığı', required: true, max: 200 });
    const description = text(req.body.description, { field: 'Görev açıklaması', max: 5000 });
    const dueDate = parseDate(req.body.dueDate, 'Son teslim tarihi');
    if (dueDate <= new Date()) throw badRequest('Son teslim tarihi geçmiş bir zaman olamaz (BR-10)');

    const task = await inTransaction(prisma, req.user.id, async (tx) => {
      const created = await tx.task.create({ data: { groupId: id, advisorId: req.user.id, title, description, dueDate } });
      await audit(tx, req.user.id, 'tasks', created.id, 'CREATE', null, created.status);
      await notify(tx, await groupMemberIds(tx, id), 'TASK_ASSIGNED', `Yeni görev atandı: ${title}`);
      return created;
    });
    res.status(201).json({ ...task, submissions: [], isOverdue: false });
  }));

  return router;
}

// Davet edilen öğrencinin davetleri: listeleme, kabul, ret
function invitationRoutes({ prisma }) {
  const router = express.Router();
  router.use(requireRole('STUDENT'));

  const myInvitation = async (req) => {
    const id = requireId(req.params.id, 'Geçersiz davet numarası');
    const invitation = await prisma.groupInvitation.findUnique({ where: { id } });
    if (!invitation || invitation.invitedEmail.toLowerCase() !== req.user.email.toLowerCase()) {
      throw notFound('Davet bulunamadı');
    }
    if (invitation.status !== 'PENDING') throw conflict('Bu davet daha önce yanıtlanmış');
    return invitation;
  };

  router.get('/', handle(async (req, res) => {
    const invitations = await prisma.groupInvitation.findMany({
      where: { invitedEmail: { equals: req.user.email, mode: 'insensitive' }, status: 'PENDING' },
      select: {
        id: true,
        createdAt: true,
        group: { select: { id: true, leader: userSelect, project: { select: { title: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(invitations);
  }));

  router.post('/:id/accept', handle(async (req, res) => {
    const invitation = await myInvitation(req);
    const result = await inTransaction(prisma, req.user.id, async (tx) => {
      if (await findStudentGroup(tx, req.user.id)) throw conflict('Zaten aktif bir proje grubunuz bulunmaktadır (BR-02)');
      // BR-01 (en fazla 2 üye) veritabanı tetikleyicisiyle de korunur
      await tx.groupMember.create({ data: { groupId: invitation.groupId, studentId: req.user.id } });
      await tx.groupInvitation.update({ where: { id: invitation.id }, data: { status: 'ACCEPTED' } });
      await tx.groupInvitation.updateMany({
        where: { invitedEmail: { equals: req.user.email, mode: 'insensitive' }, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });
      const group = await tx.projectGroup.findUnique({ where: { id: invitation.groupId } });
      await notify(tx, [group.leaderId], 'INVITATION_ACCEPTED', `${req.user.fullName} grup davetinizi kabul etti.`);
      return { groupId: invitation.groupId };
    });
    res.json(result);
  }));

  router.post('/:id/reject', handle(async (req, res) => {
    const invitation = await myInvitation(req);
    await inTransaction(prisma, req.user.id, async (tx) => {
      await tx.groupInvitation.update({ where: { id: invitation.id }, data: { status: 'REJECTED' } });
      const group = await tx.projectGroup.findUnique({ where: { id: invitation.groupId } });
      await notify(tx, [group.leaderId], 'INVITATION_REJECTED', `${req.user.fullName} grup davetinizi reddetti.`);
    });
    res.json({ status: 'REJECTED' });
  }));

  return router;
}

module.exports = { groupRoutes, invitationRoutes, tasksWithHistory };
