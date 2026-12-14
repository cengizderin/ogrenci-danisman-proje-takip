// Birim testleri — Node.js yerleşik test koşucusu (node --test)
// Veritabanı gerektirmez; veritabanı sahte (mock) bir istemciyle değiştirilir.
// Gerçek veritabanına karşı çalışan testler: tests/integration/
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

const JWT_SECRET = 'birim-testi';

async function withServer(deps, fn) {
  const app = createApp({ jwtSecret: JWT_SECRET, ...deps });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}

function withDist(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-dist-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<div id="root"></div>');
  return fn(dir).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

test('createApp JWT anahtarı olmadan başlatılamaz', () => {
  assert.throws(() => createApp({ prisma: {}, checkConnection: async () => ({}) }), /jwtSecret/);
});

test('GET /api/health DB erişilebilirken 200 döner (oturum gerekmez)', async () => {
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
    assert.equal((await fetch(`${base}/api/health`)).status, 503);
  });
});

test('korunan uçlar belirteçsiz 401 döner ve veritabanına gitmez', async () => {
  let touched = false;
  const prisma = new Proxy({}, { get: () => { touched = true; return {}; } });
  await withServer({ prisma, checkConnection: async () => ({}) }, async (base) => {
    for (const url of ['/api/groups', '/api/groups/1/tasks', '/api/meetings', '/api/notifications']) {
      const res = await fetch(`${base}${url}`);
      assert.equal(res.status, 401, url);
      assert.deepEqual(await res.json(), { message: 'Oturum açmanız gerekiyor' });
    }
  });
  assert.equal(touched, false);
});

test('DELETE istekleri 405 döner (NFR-04: silme yok)', async () => {
  await withServer({ prisma: {}, checkConnection: async () => ({}) }, async (base) => {
    assert.equal((await fetch(`${base}/api/submissions/1`, { method: 'DELETE' })).status, 405);
  });
});

test('Bozuk JSON gövdesi 500 değil 400 döner', async () => {
  await withServer({ prisma: {}, checkConnection: async () => ({}) }, async (base) => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bozuk',
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { message: 'İstek gövdesi geçerli bir JSON değil' });
  });
});

test('Veritabanı hatası 500 ve genel mesajla döner (iç ayrıntı sızmaz)', async () => {
  const prisma = { user: { findFirst: async () => { throw new Error('connection reset: gizli ayrıntı'); } } };
  const originalError = console.error;
  console.error = () => {};
  try {
    await withServer({ prisma, checkConnection: async () => ({}) }, async (base) => {
      const res = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'a@std.maltepe.edu.tr', password: 'x' }),
      });
      assert.equal(res.status, 500);
      assert.deepEqual(await res.json(), { message: 'Sunucu hatası' });
    });
  } finally {
    console.error = originalError;
  }
});

test('staticDir verildiğinde arayüz sayfaları index.html döner, /api 404 kalır', async () => {
  await withDist(async (dir) => {
    await withServer({ prisma: {}, checkConnection: async () => ({}), staticDir: dir }, async (base) => {
      const page = await fetch(`${base}/ogrenci/gorevler`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /id="root"/);
      assert.equal((await fetch(`${base}/api/health/yok`)).status, 401);
    });
  });
});

test('staticDir ile olmayan bir dosya (ör. /assets/yok.js) index.html değil 404 döner', async () => {
  await withDist(async (dir) => {
    await withServer({ prisma: {}, checkConnection: async () => ({}), staticDir: dir }, async (base) => {
      assert.equal((await fetch(`${base}/assets/yok.js`)).status, 404);
      assert.equal((await fetch(`${base}/giris`)).status, 200);
    });
  });
});
