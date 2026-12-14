// Express uygulaması. Veritabanı istemcisi dışarıdan verilir (test edilebilirlik için).
const path = require('path');
const express = require('express');

const MAX_INT = 2147483647; // PostgreSQL INTEGER üst sınırı

// Kimlik (id) parametresi: yalnızca pozitif tam sayı kabul edilir ("abc", "1.5", "-3", "01e2" reddedilir)
function parseId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return id <= MAX_INT ? id : null;
}

function badRequest(res, message) {
  return res.status(400).json({ message });
}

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
      let where = {};
      if (req.query.advisorId !== undefined) {
        const advisorId = parseId(req.query.advisorId);
        if (advisorId === null) return badRequest(res, 'Geçersiz danışman numarası');
        where = { advisorId };
      }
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
      const groupId = parseId(req.params.id);
      if (groupId === null) return badRequest(res, 'Geçersiz grup numarası');

      const group = await prisma.projectGroup.findUnique({ where: { id: groupId }, select: { id: true } });
      if (!group) return res.status(404).json({ message: 'Grup bulunamadı' });

      const tasks = await prisma.task.findMany({
        where: { groupId },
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
    // İstemci tarafı yönlendirme: /api dışındaki ve dosya uzantısı taşımayan GET istekleri
    // index.html'e düşer (olmayan bir .js/.css dosyası 404 döner).
    app.get(/^\/(?!api(\/|$))(?!.*\.[^/]+$).*/, (_req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }

  app.use((req, res) => res.status(404).json({ message: 'Bulunamadı' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    // İstemci kaynaklı hatalar (ör. bozuk JSON gövdesi) 4xx olarak döner
    if (err.type === 'entity.parse.failed') return badRequest(res, 'İstek gövdesi geçerli bir JSON değil');
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ message: 'Geçersiz istek' });

    console.error(err);
    res.status(500).json({ message: 'Sunucu hatası' });
  });

  return app;
}

module.exports = { createApp, parseId };
