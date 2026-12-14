require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createApp } = require('./app');
const { getPrisma, checkConnection } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');

// JWT imzalama anahtarı .env'den okunur. Geliştirmede yoksa geçici bir anahtar üretilir
// (sunucu yeniden başlayınca oturumlar düşer); üretimde zorunludur.
function jwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET tanımlı değil (.env)');
  console.warn('Uyarı: JWT_SECRET tanımlı değil, geçici anahtar kullanılıyor (.env dosyasına ekleyin).');
  return crypto.randomBytes(32).toString('hex');
}

async function main() {
  const prisma = getPrisma();
  const info = await checkConnection(prisma);
  console.log(`Veritabanı bağlantısı başarılı: ${info.db}`);

  // npm run client:build çalıştırıldıysa arayüz de bu sunucudan sunulur
  const staticDir = fs.existsSync(path.join(CLIENT_DIST, 'index.html')) ? CLIENT_DIST : undefined;
  const app = createApp({ prisma, checkConnection, staticDir, jwtSecret: jwtSecret() });
  app.listen(PORT, () => console.log(`Sunucu http://localhost:${PORT} adresinde çalışıyor`));
}

main().catch((err) => {
  console.error('Uygulama başlatılamadı:', err.message);
  process.exit(1);
});
