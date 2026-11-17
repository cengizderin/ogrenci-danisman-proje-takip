// Prisma istemcisi — tek örnek (singleton)
const { PrismaClient } = require('@prisma/client');

let prisma;

function getPrisma() {
  if (!prisma) {
    prisma = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['query', 'warn', 'error'] : ['error'],
    });
  }
  return prisma;
}

async function checkConnection(client = getPrisma()) {
  const rows = await client.$queryRaw`SELECT current_database() AS db, version() AS version`;
  return rows[0];
}

module.exports = { getPrisma, checkConnection };
