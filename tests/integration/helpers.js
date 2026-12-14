// Entegrasyon testi yardımcıları: gerçek PostgreSQL'e karşı çalışır.
// Geliştirme verisini bozmamak için DATABASE_URL'deki veritabanının "_test" ekli kopyası kullanılır
// (ör. proje_takip → proje_takip_test). Her test dosyası başında şema + test verisi yeniden kurulur.
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
require('dotenv').config({ path: path.join(ROOT, '.env') });

const PASSWORD = 'Test1234!'; // seed.sql'deki tüm kullanıcıların şifresi
const JWT_SECRET = 'entegrasyon-testi-anahtari';

// Seed kullanıcıları
const USERS = {
  emre: 'emre.danisman@maltepe.edu.tr',     // id 1, danışman — Grup 1
  ayse: 'ayse.danisman@maltepe.edu.tr',     // id 2, danışman — Grup 2
  ali: 'ali.ogrenci@std.maltepe.edu.tr',    // id 3, Grup 1 lideri
  zeynep: 'zeynep.ogrenci@std.maltepe.edu.tr', // id 4, Grup 1 üyesi
  mehmet: 'mehmet.ogrenci@std.maltepe.edu.tr', // id 5, Grup 2 lideri (tek kişi)
  elif: 'elif.ogrenci@std.maltepe.edu.tr',  // id 6, grubu yok; Grup 2'den bekleyen daveti var
};

function testDatabaseUrl() {
  if (!process.env.DATABASE_URL) return null;
  const url = new URL(process.env.DATABASE_URL);
  const name = decodeURIComponent(url.pathname.replace(/^\//, ''));
  url.pathname = `/${name.endsWith('_test') ? name : `${name}_test`}`;
  return url.toString();
}

const TEST_DB_URL = testDatabaseUrl();
const SKIP = TEST_DB_URL ? false : 'DATABASE_URL tanımlı değil (.env) — entegrasyon testleri atlandı';

function resetDatabase() {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'db.js'), 'setup'], {
    env: { ...process.env, DATABASE_URL: TEST_DB_URL },
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`Test veritabanı kurulamadı:\n${res.stdout}\n${res.stderr}`);
}

// Veritabanını sıfırlar, uygulamayı rastgele bir portta başlatır
async function startApp() {
  resetDatabase();
  const { PrismaClient } = require('@prisma/client');
  const { createApp } = require('../../src/app');
  const { checkConnection } = require('../../src/db');
  const prisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
  const app = createApp({ prisma, checkConnection, jwtSecret: JWT_SECRET });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function api(method, url, { token, body } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: res.status, body: json };
  }

  const tokens = {};
  async function login(who) {
    if (tokens[who]) return tokens[who];
    const res = await api('POST', '/api/auth/login', { body: { email: USERS[who], password: PASSWORD } });
    if (res.status !== 200) throw new Error(`${who} giriş yapamadı: ${res.status} ${JSON.stringify(res.body)}`);
    tokens[who] = res.body.token;
    return tokens[who];
  }

  // Belirli bir kullanıcı adına istek
  const as = async (who, method, url, body) => api(method, url, { token: await login(who), body });

  async function close() {
    server.close();
    await prisma.$disconnect();
  }

  return { base, prisma, api, login, as, close };
}

const inHours = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();

module.exports = { startApp, SKIP, USERS, PASSWORD, JWT_SECRET, inHours };
