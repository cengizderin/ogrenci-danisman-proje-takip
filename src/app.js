// Express uygulaması. Veritabanı istemcisi dışarıdan verilir (test edilebilirlik için).
const path = require('path');
const express = require('express');
const { HttpError, mapDbError } = require('./errors');
const { parseId } = require('./validation');
const { authenticate, requireRole } = require('./auth');
const { handle } = require('./routes/handle');
const { authRoutes } = require('./routes/auth');
const { groupRoutes, invitationRoutes } = require('./routes/groups');
const { slotRoutes, meetingRoutes } = require('./routes/meetings');
const { taskRoutes, submissionRoutes, notificationRoutes } = require('./routes/submissions');

// staticDir verilirse React arayüzünün derlenmiş hâli (client/dist) aynı sunucudan sunulur.
function createApp({ prisma, checkConnection, staticDir, jwtSecret }) {
  if (!jwtSecret) throw new Error('jwtSecret zorunludur');
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Sağlık kontrolü + DB bağlantı doğrulaması (oturum gerektirmez)
  app.get('/api/health', async (_req, res) => {
    try {
      const info = await checkConnection(prisma);
      res.json({ status: 'ok', database: info.db });
    } catch (err) {
      res.status(503).json({ status: 'error', message: 'Veritabanına bağlanılamadı' });
    }
  });

  const requireAuth = authenticate({ prisma, jwtSecret });
  const deps = { prisma, jwtSecret, requireAuth };

  // NFR-04: hiçbir rolde kayıt silme işlemi yoktur
  app.delete('/api/*', (_req, res) => res.status(405).json({ message: 'Kayıt silme işlemi desteklenmez (NFR-04)' }));

  app.use('/api/auth', authRoutes(deps));

  // Buradan sonraki tüm API uçları oturum ister (NFR-02: oturumsuz istek 401)
  app.use('/api', (req, res, next) => (req.path === '/health' ? next() : requireAuth(req, res, next)));

  // FR-04: grup liderinin seçebileceği danışmanlar
  app.get('/api/advisors', requireRole('STUDENT'), handle(async (_req, res) => {
    res.json(await prisma.user.findMany({
      where: { role: 'ADVISOR' },
      select: { id: true, fullName: true, email: true },
      orderBy: { fullName: 'asc' },
    }));
  }));

  app.use('/api/groups', groupRoutes(deps));
  app.use('/api/invitations', invitationRoutes(deps));
  app.use('/api/slots', slotRoutes(deps));
  app.use('/api/meetings', meetingRoutes(deps));
  app.use('/api/tasks', taskRoutes(deps));
  app.use('/api/submissions', submissionRoutes(deps));
  app.use('/api/notifications', notificationRoutes(deps));

  if (staticDir) {
    app.use(express.static(staticDir));
    // İstemci tarafı yönlendirme: /api dışındaki ve dosya uzantısı taşımayan GET istekleri
    // index.html'e düşer (olmayan bir .js/.css dosyası 404 döner).
    app.get(/^\/(?!api(\/|$))(?!.*\.[^/]+$).*/, (_req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }

  app.use((req, res) => res.status(404).json({ message: 'Bulunamadı' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'İstek gövdesi geçerli bir JSON değil' });
    if (err.type === 'entity.too.large') return res.status(413).json({ message: 'İstek gövdesi çok büyük' });

    const known = err instanceof HttpError ? err : mapDbError(err);
    if (known) return res.status(known.status).json({ message: known.message });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ message: 'Geçersiz istek' });

    console.error(err);
    res.status(500).json({ message: 'Sunucu hatası' });
  });

  return app;
}

module.exports = { createApp, parseId };
