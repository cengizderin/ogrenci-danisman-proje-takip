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

test('staticDir verildiğinde arayüz sayfaları index.html döner, /api 404 kalır', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-dist-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<div id="root"></div>');
  try {
    await withServer({ prisma: {}, checkConnection: async () => ({}), staticDir: dir }, async (base) => {
      const page = await fetch(`${base}/gruplar/1/gorevler`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /id="root"/);
      const api = await fetch(`${base}/api/yok`);
      assert.equal(api.status, 404);
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------
// Girdi doğrulama ve hata yanıtları
// ---------------------------------------------------------------------
const { parseId } = require('../src/app');

// Görev ucu için sahte istemci: yalnızca 1 numaralı grup vardır.
function tasksPrisma(calls = {}) {
  return {
    projectGroup: {
      findUnique: async (args) => { calls.group = args; return args.where.id === 1 ? { id: 1 } : null; },
    },
    task: {
      findMany: async (args) => { calls.tasks = args; return [{ id: 10, groupId: 1 }]; },
    },
  };
}

test('parseId yalnızca pozitif tam sayıları kabul eder', () => {
  assert.equal(parseId('1'), 1);
  assert.equal(parseId('2147483647'), 2147483647);
  for (const bad of ['abc', '1.5', '-3', '0', '01', '1e2', ' 1', '', '2147483648', undefined, ['1', '2']]) {
    assert.equal(parseId(bad), null, `"${bad}" reddedilmeliydi`);
  }
});

test('GET /api/groups/1/tasks var olan grubun görevlerini döner', async () => {
  const calls = {};
  await withServer({ prisma: tasksPrisma(calls), checkConnection: async () => ({}) }, async (base) => {
    const res = await fetch(`${base}/api/groups/1/tasks`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), [{ id: 10, groupId: 1 }]);
    assert.deepEqual(calls.tasks.where, { groupId: 1 });
  });
});

test('GET /api/groups/:id/tasks sayı olmayan veya tam sayı olmayan id için 400 döner', async () => {
  const calls = {};
  await withServer({ prisma: tasksPrisma(calls), checkConnection: async () => ({}) }, async (base) => {
    for (const id of ['abc', '1.5', '-1', '0']) {
      const res = await fetch(`${base}/api/groups/${id}/tasks`);
      assert.equal(res.status, 400, `id=${id}`);
      assert.deepEqual(await res.json(), { message: 'Geçersiz grup numarası' });
    }
    assert.equal(calls.tasks, undefined, 'geçersiz id ile veritabanı sorgulanmamalı');
  });
});

test('GET /api/groups/999/tasks olmayan grup için 404 döner', async () => {
  const calls = {};
  await withServer({ prisma: tasksPrisma(calls), checkConnection: async () => ({}) }, async (base) => {
    const res = await fetch(`${base}/api/groups/999/tasks`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { message: 'Grup bulunamadı' });
    assert.equal(calls.tasks, undefined);
  });
});

test('GET /api/groups?advisorId=abc geçersiz danışman numarası için 400 döner', async () => {
  let called = false;
  const prisma = { projectGroup: { findMany: async () => { called = true; return []; } } };
  await withServer({ prisma, checkConnection: async () => ({}) }, async (base) => {
    for (const q of ['advisorId=abc', 'advisorId=1.5', 'advisorId=', 'advisorId=1&advisorId=2']) {
      const res = await fetch(`${base}/api/groups?${q}`);
      assert.equal(res.status, 400, q);
      assert.deepEqual(await res.json(), { message: 'Geçersiz danışman numarası' });
    }
    assert.equal(called, false);
  });
});

test('Bozuk JSON gövdesi 500 değil 400 döner', async () => {
  await withServer({ prisma: {}, checkConnection: async () => ({}) }, async (base) => {
    const res = await fetch(`${base}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bozuk',
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { message: 'İstek gövdesi geçerli bir JSON değil' });
  });
});

test('Veritabanı hatası 500 ve genel mesajla döner (iç ayrıntı sızmaz)', async () => {
  const prisma = { projectGroup: { findMany: async () => { throw new Error('connection reset: gizli ayrıntı'); } } };
  const originalError = console.error;
  console.error = () => {};
  try {
    await withServer({ prisma, checkConnection: async () => ({}) }, async (base) => {
      const res = await fetch(`${base}/api/groups`);
      assert.equal(res.status, 500);
      assert.deepEqual(await res.json(), { message: 'Sunucu hatası' });
    });
  } finally {
    console.error = originalError;
  }
});

test('staticDir ile olmayan bir dosya (ör. /assets/yok.js) index.html değil 404 döner', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-dist-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<div id="root"></div>');
  try {
    await withServer({ prisma: {}, checkConnection: async () => ({}), staticDir: dir }, async (base) => {
      assert.equal((await fetch(`${base}/assets/yok.js`)).status, 404);
      assert.equal((await fetch(`${base}/gruplar`)).status, 200);
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
