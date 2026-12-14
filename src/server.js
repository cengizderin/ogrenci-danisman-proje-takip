require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createApp } = require('./app');
const { getPrisma, checkConnection } = require('./db');

const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');

// JWT imzalama anahtarı .env'den okunur. Geliştirmede yoksa geçici bir anahtar üretilir
// (sunucu yeniden başlayınca oturumlar düşer); üretimde zorunludur.
function jwtSecretFromEnv() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET tanımlı değil (.env)');
  console.warn('Uyarı: JWT_SECRET tanımlı değil, geçici anahtar kullanılıyor (.env dosyasına ekleyin).');
  return crypto.randomBytes(32).toString('hex');
}

// Sunucuyu başlatır; masaüstü uygulaması da bunu kullanır.
// port 0 verilirse boş bir port seçilir. Dönen nesnede gerçek port ve kapatma işlevi vardır.
async function startServer({ port = 3000, host, jwtSecret = jwtSecretFromEnv() } = {}) {
  const prisma = getPrisma();
  const info = await checkConnection(prisma);

  // npm run client:build çalıştırıldıysa arayüz de bu sunucudan sunulur
  const staticDir = fs.existsSync(path.join(CLIENT_DIST, 'index.html')) ? CLIENT_DIST : undefined;
  const app = createApp({ prisma, checkConnection, staticDir, jwtSecret });

  const server = await new Promise((resolve, reject) => {
    const s = app.listen(port, host, () => resolve(s));
    s.once('error', reject);
  });
  return {
    database: info.db,
    port: server.address().port,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await prisma.$disconnect();
    },
  };
}

module.exports = { startServer };

if (require.main === module) {
  startServer({ port: Number(process.env.PORT) || 3000 })
    .then(({ database, port }) => {
      console.log(`Veritabanı bağlantısı başarılı: ${database}`);
      console.log(`Sunucu http://localhost:${port} adresinde çalışıyor`);
    })
    .catch((err) => {
      console.error('Uygulama başlatılamadı:', err.message);
      process.exit(1);
    });
}
