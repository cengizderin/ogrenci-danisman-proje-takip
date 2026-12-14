// FR-13 proje teslimi, FR-14 değerlendirme ve geri bildirim, FR-15 teslim geçmişi, bildirimler.
// İş kuralları: BR-11, BR-12, BR-13, BR-14, BR-15, BR-19. NFR-04: teslim tek transaction'da yapılır.
const express = require('express');
const { badRequest, conflict, notFound } = require('../errors');
const { requireRole } = require('../auth');
const { requireId, text } = require('../validation');
const { loadAccessibleGroup, loadAccessibleTask, notify, groupMemberIds, audit, inTransaction } = require('../context');
const { handle } = require('./handle');

const submissionInclude = {
  feedback: true,
  submitter: { select: { id: true, fullName: true } },
  task: { select: { id: true, title: true, groupId: true, dueDate: true, status: true } },
};

function taskRoutes({ prisma }) {
  const router = express.Router();

  router.get('/:id', handle(async (req, res) => {
    const task = await loadAccessibleTask(prisma, req.user, requireId(req.params.id, 'Geçersiz görev numarası'));
    const submissions = await prisma.projectSubmission.findMany({
      where: { taskId: task.id },
      include: { feedback: true, submitter: { select: { id: true, fullName: true } } },
      orderBy: { submissionNo: 'asc' },
    });
    res.json({ ...task, submissions });
  }));

  // FR-13: gruptaki herhangi bir üye teslim açıklamasıyla proje teslimi yapar (BR-12, BR-19)
  router.post('/:id/submissions', requireRole('STUDENT'), handle(async (req, res) => {
    const task = await loadAccessibleTask(prisma, req.user, requireId(req.params.id, 'Geçersiz görev numarası'));
    if (typeof req.body.description !== 'string' || !req.body.description.trim()) {
      throw badRequest('Teslim açıklaması zorunludur (BR-12)');
    }
    const description = text(req.body.description, { field: 'Teslim açıklaması', required: true, max: 2000 });

    const submission = await inTransaction(prisma, req.user.id, async (tx) => {
      // Görev satırı kilitlenir: aynı anda yapılan iki teslim aynı durumu görmez
      const [current] = await tx.$queryRaw`SELECT status::text AS status FROM tasks WHERE id = ${task.id} FOR UPDATE`;
      if (current.status === 'TAMAMLANDI') throw conflict('Onaylanan görev için yeni proje teslimi yapılamaz (BR-14)');
      if (current.status === 'TESLIM_EDILDI') {
        throw conflict('Son teslim danışman incelemesini bekliyor; yeni teslim yalnızca düzeltme istendiğinde yapılabilir (BR-15)');
      }
      // BR-15: teslim numarası, görev satırı kilitliyken bir öncekinin devamı olarak verilir.
      // BR-11: geç teslim bilgisi veritabanı tetikleyicisinde sunucu saatiyle hesaplanır (NFR-08).
      const last = await tx.projectSubmission.aggregate({ where: { taskId: task.id }, _max: { submissionNo: true } });
      const created = await tx.projectSubmission.create({
        data: {
          taskId: task.id,
          submissionNo: (last._max.submissionNo ?? 0) + 1,
          description,
          submittedBy: req.user.id,
        },
      });
      await audit(tx, req.user.id, 'project_submissions', created.id, 'CREATE', null, `TESLIM_${created.submissionNo}`);
      const group = await tx.projectGroup.findUnique({ where: { id: task.groupId } });
      await notify(tx, [group.advisorId], 'SUBMISSION',
        `Grup ${task.groupId} "${task.title}" görevi için ${created.submissionNo}. proje teslimini yaptı${created.isLate ? ' (geç teslim)' : ''}.`);
      return tx.projectSubmission.findUnique({ where: { id: created.id }, include: submissionInclude });
    });
    res.status(201).json(submission);
  }));

  return router;
}

function submissionRoutes({ prisma }) {
  const router = express.Router();

  async function loadSubmission(req) {
    const id = requireId(req.params.id, 'Geçersiz teslim numarası');
    const submission = await prisma.projectSubmission.findUnique({ where: { id }, include: submissionInclude });
    if (!submission) throw notFound('Teslim bulunamadı');
    await loadAccessibleGroup(prisma, req.user, submission.task.groupId); // FR-16 Senaryo 3
    return submission;
  }

  router.get('/:id', handle(async (req, res) => {
    res.json(await loadSubmission(req));
  }));

  // FR-14: danışman onaylar veya düzeltme ister (BR-13); onaylanan teslim kilitlenir (BR-14)
  router.post('/:id/feedback', requireRole('ADVISOR'), handle(async (req, res) => {
    const submission = await loadSubmission(req);
    const decision = req.body.decision;
    if (!['APPROVED', 'REVISION_REQUESTED'].includes(decision)) {
      throw badRequest('Karar "Onayla" (APPROVED) veya "Düzeltme İste" (REVISION_REQUESTED) olmalıdır');
    }
    const comment = text(req.body.comment, {
      field: 'Geri bildirim açıklaması',
      required: decision === 'REVISION_REQUESTED',
      max: 2000,
    });
    if (submission.feedback) throw conflict('Bu teslim zaten değerlendirilmiş');

    const latest = await prisma.projectSubmission.findFirst({
      where: { taskId: submission.taskId },
      orderBy: { submissionNo: 'desc' },
    });
    if (latest.id !== submission.id) throw conflict('Yalnızca görevin en son teslimi değerlendirilebilir');

    const result = await inTransaction(prisma, req.user.id, async (tx) => {
      // Görev durumu (Tamamlandı / Düzeltme Bekliyor) tetikleyiciyle güncellenir ve denetim kaydına yazılır
      const feedback = await tx.feedback.create({
        data: { submissionId: submission.id, advisorId: req.user.id, decision, comment },
      });
      await audit(tx, req.user.id, 'feedbacks', feedback.id, 'CREATE', null, decision);
      const label = decision === 'APPROVED' ? 'onaylandı' : 'için düzeltme istendi';
      await notify(tx, await groupMemberIds(tx, submission.task.groupId), 'FEEDBACK',
        `"${submission.task.title}" görevindeki ${submission.submissionNo}. teslim ${label}.`);
      return tx.projectSubmission.findUnique({ where: { id: submission.id }, include: submissionInclude });
    });
    res.status(201).json(result);
  }));

  return router;
}

function notificationRoutes({ prisma }) {
  const router = express.Router();

  router.get('/', handle(async (req, res) => {
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
      prisma.notification.count({ where: { userId: req.user.id, isRead: false } }),
    ]);
    res.json({ items, unread });
  }));

  router.post('/read-all', handle(async (req, res) => {
    await prisma.notification.updateMany({ where: { userId: req.user.id, isRead: false }, data: { isRead: true } });
    res.json({ unread: 0 });
  }));

  return router;
}

module.exports = { taskRoutes, submissionRoutes, notificationRoutes };
