// Prisma istemcisi — tek örnek (singleton)
const { PrismaClient } = require('@prisma/client');

let prisma;

function getPrisma() {
  if (!prisma) {
    prisma = new PrismaClient({
      log: process.env.PRISMA_LOG_QUERIES === '1' ? ['query', 'warn', 'error'] : ['warn', 'error'],
    });
  }
  return prisma;
}

async function checkConnection(client = getPrisma()) {
  const rows = await client.$queryRaw`SELECT current_database() AS db, version() AS version`;
  return rows[0];
}

module.exports = { getPrisma, checkConnection };
