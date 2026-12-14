// Express uygulaması. Veritabanı istemcisi dışarıdan verilir (test edilebilirlik için).
const path = require('path');
const express = require('express');

// staticDir verilirse React arayüzünün derlenmiş hâli (client/dist) aynı sunucudan sunulur.
function createApp({ prisma, checkConnection, staticDir }) {
  const app = express();
  app.use(express.json());

  // Sağlık kontrolü + DB bağlantı doğrulaması
  app.get('/api/health', async (_req, res) => {
    try {
      const info = await checkConnection(prisma);
      res.json({ status: 'ok', database: info.db });
    } catch (err) {
      res.status(503).json({ status: 'error', message: 'Veritabanına bağlanılamadı' });
    }
  });

  // Gruplar: üyeler, danışman ve proje bilgisiyle (FR-05 / FR-06 için temel)
  app.get('/api/groups', async (req, res, next) => {
    try {
      const where = req.query.advisorId ? { advisorId: Number(req.query.advisorId) } : {};
      const groups = await prisma.projectGroup.findMany({
        where,
        include: {
          project: true,
          advisor: { select: { id: true, fullName: true, email: true } },
          members: { include: { student: { select: { id: true, fullName: true, email: true } } } },
        },
        orderBy: { id: 'asc' },
      });
      res.json(groups);
    } catch (err) {
      next(err);
    }
  });

  // Bir grubun görevleri ve teslim geçmişi (FR-12 için temel)
  app.get('/api/groups/:id/tasks', async (req, res, next) => {
    try {
      const tasks = await prisma.task.findMany({
        where: { groupId: Number(req.params.id) },
        include: { submissions: { include: { feedback: true }, orderBy: { submissionNo: 'asc' } } },
        orderBy: { dueDate: 'asc' },
      });
      res.json(tasks);
    } catch (err) {
      next(err);
    }
  });

  if (staticDir) {
    app.use(express.static(staticDir));
    // İstemci tarafı yönlendirme: /api dışındaki GET istekleri index.html'e düşer
    app.get(/^\/(?!api(\/|$)).*/, (_req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }

  app.use((req, res) => res.status(404).json({ message: 'Bulunamadı' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ message: 'Sunucu hatası' });
  });

  return app;
}

module.exports = { createApp };
