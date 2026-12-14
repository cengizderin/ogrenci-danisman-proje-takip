#!/usr/bin/env node
// =====================================================================
// Veritabanı kurulum betiği — Windows / macOS / Linux
// .env dosyasındaki DATABASE_URL'i okur, psql'i bulur, veritabanı yoksa
// oluşturur ve SQL betiklerini sırayla çalıştırır. Şifre sorulmaz.
//
//   npm run db:setup   -> veritabanını oluştur + şema + test verisi + doğrulama
//   npm run db:reset   -> şema + test verisi (tüm veriyi sıfırlar)
//   npm run db:verify  -> yalnızca iş kuralı testleri
//   (db:schema ve db:seed tek tek çalıştırmak içindir; CI bunları kullanır)
// =====================================================================
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DB_DIR = path.join(ROOT, 'database');
let log = (msg) => console.log(msg);

// Hatalar fırlatılır; komut satırında main() yakalayıp çıkış kodu 1 ile biter.
// Masaüstü uygulaması aynı işlevleri içe aktarıp hata mesajını ekranda gösterir.
class DbScriptError extends Error {}

function fail(msg) {
  throw new DbScriptError(msg);
}

// --- .env oku (dotenv'e gerek kalmadan) --------------------------------
function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) {
    if (process.env.DATABASE_URL) return; // CI gibi ortamlarda değişken dışarıdan gelir
    fail('.env dosyası bulunamadı. Önce ".env.example" dosyasını ".env" adıyla kopyalayıp şifrenizi yazın.');
  }
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let value = m[2];
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    process.env[m[1]] = value;
  }
}

// --- DATABASE_URL'i parçala ---------------------------------------------
function parseDatabaseUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) fail('.env içinde DATABASE_URL tanımlı değil.');
  let url;
  try {
    url = new URL(raw);
  } catch {
    fail('DATABASE_URL okunamadı. Şifrede @ # / ? % gibi karakterler varsa README\'deki notu okuyun.');
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!database) fail('DATABASE_URL içinde veritabanı adı yok (ör. .../proje_takip).');
  return {
    host: url.hostname || 'localhost',
    port: url.port || '5432',
    user: decodeURIComponent(url.username || 'postgres'),
    password: decodeURIComponent(url.password || ''),
    database,
  };
}

// --- psql'i bul ---------------------------------------------------------
function findPsql() {
  const isWin = process.platform === 'win32';
  const exe = isWin ? 'psql.exe' : 'psql';

  // 1) PATH içinde mi?
  const probe = spawnSync(isWin ? 'where' : 'which', ['psql'], { encoding: 'utf8' });
  if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.split(/\r?\n/)[0].trim();

  // 2) Bilinen kurulum klasörleri (en yeni sürüm önce)
  const bases = isWin
    ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map((p) => path.join(p, 'PostgreSQL'))
    : ['/usr/lib/postgresql', '/opt/homebrew/opt', '/usr/local/opt', '/Library/PostgreSQL'];

  const candidates = [];
  for (const base of bases) {
    if (!fs.existsSync(base)) continue;
    for (const dir of fs.readdirSync(base)) {
      const bin = path.join(base, dir, 'bin', exe);
      if (fs.existsSync(bin)) candidates.push({ bin, version: parseFloat(dir.replace(/[^0-9.]/g, '')) || 0 });
    }
  }
  candidates.sort((a, b) => b.version - a.version);
  if (candidates.length) return candidates[0].bin;

  fail('psql bulunamadı. PostgreSQL kurulu mu? (https://www.postgresql.org/download/)');
}

// --- psql çalıştırıcı -----------------------------------------------------
function makeRunner(psql, cfg) {
  const env = {
    ...process.env,
    PGHOST: cfg.host,
    PGPORT: cfg.port,
    PGUSER: cfg.user,
    PGPASSWORD: cfg.password,
    PGCLIENTENCODING: 'UTF8',
    PAGER: '',
    PSQL_PAGER: '',
  };
  return function run(args, { capture = false, database = cfg.database } = {}) {
    const res = spawnSync(psql, ['-X', '-P', 'pager=off', '-v', 'ON_ERROR_STOP=1', '-d', database, ...args], {
      env,
      encoding: 'utf8',
      stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    });
    if (res.error) fail(`psql çalıştırılamadı: ${res.error.message}`);
    return res;
  };
}

function explainConnectionError(stderr = '') {
  if (/password authentication failed/i.test(stderr)) return 'PostgreSQL şifresi yanlış. .env içindeki DATABASE_URL şifresini kontrol edin.';
  if (/could not connect|Connection refused|connection to server/i.test(stderr)) return 'PostgreSQL sunucusuna bağlanılamadı. PostgreSQL servisi çalışıyor mu? (Windows: Hizmetler > postgresql-x64-18)';
  return stderr.trim();
}

function ensureDatabase(run, cfg) {
  const check = run(['-tAc', `SELECT 1 FROM pg_database WHERE datname = '${cfg.database.replace(/'/g, "''")}'`], {
    capture: true,
    database: 'postgres',
  });
  if (check.status !== 0) fail(explainConnectionError(check.stderr));
  if (check.stdout.trim() === '1') {
    log(`✓ "${cfg.database}" veritabanı zaten var`);
    return;
  }
  const create = run(['-qc', `CREATE DATABASE "${cfg.database.replace(/"/g, '""')}"`], { capture: true, database: 'postgres' });
  if (create.status !== 0) fail(explainConnectionError(create.stderr));
  log(`✓ "${cfg.database}" veritabanı oluşturuldu`);
}

function runFile(run, file, label, { quiet = true, capture = false } = {}) {
  const args = ['-f', path.join(DB_DIR, file)];
  if (quiet) args.unshift('-q', '-o', process.platform === 'win32' ? 'NUL' : '/dev/null');
  const res = run(args, { capture });
  if (res.status !== 0) {
    const detail = res.stderr ? `\n${res.stderr.trim().split(/\r?\n/).slice(-3).join('\n')}` : '';
    fail(`${label} başarısız (${file}).${detail || ' Yukarıdaki hata mesajına bakın.'}`);
  }
  log(`✓ ${label}`);
}

// --- masaüstü uygulaması için -------------------------------------------------
// cfg: { host, port, user, password, database }. Veritabanının ve şemanın durumunu döndürür.
function inspectDatabase(cfg) {
  const run = makeRunner(findPsql(), cfg);
  const check = run(['-tAc', `SELECT 1 FROM pg_database WHERE datname = '${cfg.database.replace(/'/g, "''")}'`], {
    capture: true,
    database: 'postgres',
  });
  if (check.status !== 0) fail(explainConnectionError(check.stderr));
  if (check.stdout.trim() !== '1') return { exists: false, hasSchema: false };
  const schema = run(['-tAc', "SELECT to_regclass('public.users') IS NOT NULL"], { capture: true });
  if (schema.status !== 0) fail(explainConnectionError(schema.stderr));
  return { exists: true, hasSchema: schema.stdout.trim() === 't' };
}

// Veritabanını (yoksa) oluşturur, şemayı ve örnek veriyi kurar. Mevcut veri silinir.
function installDatabase(cfg, onLog = () => {}) {
  const previous = log;
  log = onLog;
  try {
    const run = makeRunner(findPsql(), cfg);
    ensureDatabase(run, cfg);
    runFile(run, 'schema.sql', 'Şema kuruldu', { capture: true });
    runFile(run, 'seed.sql', 'Örnek veriler yüklendi', { capture: true });
  } finally {
    log = previous;
  }
}

module.exports = { inspectDatabase, installDatabase, DbScriptError };

// --- ana akış --------------------------------------------------------------
function main() {
  const command = process.argv[2] || 'setup';
  const commands = ['setup', 'reset', 'verify', 'schema', 'seed'];
  if (!commands.includes(command)) fail(`Bilinmeyen komut: ${command} (${commands.join(' | ')})`);

  loadEnv();
  const cfg = parseDatabaseUrl();
  const psql = findPsql();
  const run = makeRunner(psql, cfg);

  console.log(`psql: ${psql}`);
  console.log(`Bağlantı: ${cfg.user}@${cfg.host}:${cfg.port}/${cfg.database}\n`);

  if (command === 'setup') ensureDatabase(run, cfg);
  if (['setup', 'reset', 'schema'].includes(command)) {
    runFile(run, 'schema.sql', 'Şema kuruldu (12 tablo, kısıtlar, tetikleyiciler)');
  }
  if (['setup', 'reset', 'seed'].includes(command)) {
    runFile(run, 'seed.sql', 'Test verisi yüklendi (2 danışman, 4 öğrenci, 2 grup)');
  }
  if (command === 'setup' || command === 'verify') {
    console.log('\n--- İş kuralı testleri ---');
    runFile(run, 'verify.sql', 'İş kuralı testleri geçti', { quiet: false });
  }

  console.log('\nTamam! Uygulamayı başlatmak için: npm start');
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    if (!(err instanceof DbScriptError)) throw err;
    console.error(`\n[HATA] ${err.message}\n`);
    process.exit(1);
  }
}
