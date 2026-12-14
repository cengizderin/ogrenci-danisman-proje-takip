// Ortak yardımcılar: grup erişim kontrolü (FR-16 / BR-17), bildirim, denetim kaydı (NFR-07), transaction.
const { forbidden, notFound, mapDbError } = require('./errors');

const NO_ACCESS = 'Bu projeyi görüntüleme yetkiniz bulunmamaktadır';

// Öğrencinin üyesi olduğu grup (yoksa null)
async function findStudentGroup(db, studentId) {
  const membership = await db.groupMember.findUnique({ where: { studentId } });
  return membership ? membership.groupId : null;
}

// Grubu yükler ve kullanıcının erişim hakkını doğrular:
// öğrenci yalnızca kendi grubuna, danışman yalnızca sorumlu olduğu gruplara erişir.
async function loadAccessibleGroup(db, user, groupId) {
  const group = await db.projectGroup.findUnique({
    where: { id: groupId },
    include: { members: { select: { studentId: true } } },
  });
  if (!group) throw notFound('Grup bulunamadı');
  const allowed =
    user.role === 'ADVISOR'
      ? group.advisorId === user.id
      : group.members.some((m) => m.studentId === user.id);
  if (!allowed) throw forbidden(NO_ACCESS);
  return group;
}

// Görev → grup erişimi
async function loadAccessibleTask(db, user, taskId) {
  const task = await db.task.findUnique({ where: { id: taskId } });
  if (!task) throw notFound('Görev bulunamadı');
  await loadAccessibleGroup(db, user, task.groupId);
  return task;
}

// Uygulama içi bildirim (birden fazla kullanıcıya)
async function notify(db, userIds, type, message) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length) await db.notification.createMany({ data: ids.map((userId) => ({ userId, type, message })) });
}

async function groupMemberIds(db, groupId) {
  const members = await db.groupMember.findMany({ where: { groupId }, select: { studentId: true } });
  return members.map((m) => m.studentId);
}

// NFR-07: oluşturma işlemleri için açık denetim kaydı
// (durum değişiklikleri veritabanı tetikleyicisiyle, işlemi yapan kullanıcıyla birlikte kaydedilir)
function audit(db, userId, entityType, entityId, action, oldStatus = null, newStatus = null) {
  return db.auditLog.create({ data: { userId, entityType, entityId, action, oldStatus, newStatus } });
}

// Transaction: tetikleyicilerin denetim kaydına işlemi yapan kullanıcıyı yazabilmesi için
// app.user_id oturum değişkeni transaction süresince ayarlanır. Yarım kalan işlem kayıt bırakmaz (NFR-04).
async function inTransaction(prisma, userId, fn) {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${String(userId)}, true)`;
      return fn(tx);
    });
  } catch (err) {
    throw mapDbError(err) || err;
  }
}

module.exports = {
  NO_ACCESS,
  findStudentGroup,
  loadAccessibleGroup,
  loadAccessibleTask,
  notify,
  groupMemberIds,
  audit,
  inTransaction,
};
