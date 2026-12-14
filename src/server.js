require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { createApp } = require('./app');
const { getPrisma, checkConnection } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');

async function main() {
  const prisma = getPrisma();
  const info = await checkConnection(prisma);
  console.log(`Veritabanı bağlantısı başarılı: ${info.db}`);

  // npm run client:build çalıştırıldıysa arayüz de bu sunucudan sunulur
  const staticDir = fs.existsSync(path.join(CLIENT_DIST, 'index.html')) ? CLIENT_DIST : undefined;
  const app = createApp({ prisma, checkConnection, staticDir });
  app.listen(PORT, () => console.log(`Sunucu http://localhost:${PORT} adresinde çalışıyor`));
}

main().catch((err) => {
  console.error('Uygulama başlatılamadı:', err.message);
  process.exit(1);
});
