require('dotenv').config();
const { createApp } = require('./app');
const { getPrisma, checkConnection } = require('./db');

const PORT = Number(process.env.PORT) || 3000;

async function main() {
  const prisma = getPrisma();
  const info = await checkConnection(prisma);
  console.log(`Veritabanı bağlantısı başarılı: ${info.db}`);

  const app = createApp({ prisma, checkConnection });
  app.listen(PORT, () => console.log(`Sunucu http://localhost:${PORT} adresinde çalışıyor`));
}

main().catch((err) => {
  console.error('Uygulama başlatılamadı:', err.message);
  process.exit(1);
});
