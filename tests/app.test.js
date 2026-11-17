// Birim testleri — Node.js yerleşik test koşucusu (node --test)
// Veritabanı sahte (mock) bir istemciyle değiştirilir.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

async function withServer(deps, fn) {
  const app = createApp(deps);
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}

test('GET /api/health DB erişilebilirken 200 döner', async () => {
  const deps = { prisma: {}, checkConnection: async () => ({ db: 'proje_takip' }) };
  await withServer(deps, async (base) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok', database: 'proje_takip' });
  });
});

test('GET /api/health DB erişilemezken 503 döner', async () => {
  const deps = { prisma: {}, checkConnection: async () => { throw new Error('ECONNREFUSED'); } };
  await withServer(deps, async (base) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 503);
  });
});

test('GET /api/groups?advisorId=1 danışmana göre filtreler', async () => {
  let receivedArgs;
  const prisma = {
    projectGroup: {
      findMany: async (args) => { receivedArgs = args; return [{ id: 1 }]; },
    },
  };
  await withServer({ prisma, checkConnection: async () => ({}) }, async (base) => {
    const res = await fetch(`${base}/api/groups?advisorId=1`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), [{ id: 1 }]);
    assert.deepEqual(receivedArgs.where, { advisorId: 1 });
  });
});

test('Bilinmeyen adres 404 döner', async () => {
  await withServer({ prisma: {}, checkConnection: async () => ({}) }, async (base) => {
    const res = await fetch(`${base}/api/yok`);
    assert.equal(res.status, 404);
  });
});
