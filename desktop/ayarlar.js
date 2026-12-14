// Bağlantı ayarları kullanıcının uygulama klasöründe (%APPDATA%\Proje Takip\ayarlar.json) saklanır.
// PostgreSQL şifresi Windows'un kullanıcıya özel şifrelemesiyle (DPAPI / safeStorage) korunur.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { app, safeStorage } = require('electron');

const file = () => path.join(app.getPath('userData'), 'ayarlar.json');

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'));
    const password = raw.passwordEnc
      ? safeStorage.decryptString(Buffer.from(raw.passwordEnc, 'base64'))
      : raw.password || '';
    return { ...raw, password, passwordEnc: undefined };
  } catch {
    return null;
  }
}

function save(cfg) {
  const current = load() || {};
  const data = {
    host: cfg.host,
    port: String(cfg.port),
    user: cfg.user,
    database: cfg.database,
    jwtSecret: current.jwtSecret || crypto.randomBytes(32).toString('hex'),
  };
  if (safeStorage.isEncryptionAvailable()) {
    data.passwordEnc = safeStorage.encryptString(cfg.password).toString('base64');
  } else {
    data.password = cfg.password;
  }
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(data, null, 2));
  return { ...data, password: cfg.password, passwordEnc: undefined };
}

function databaseUrl(cfg) {
  const user = encodeURIComponent(cfg.user);
  const password = encodeURIComponent(cfg.password);
  return `postgresql://${user}:${password}@${cfg.host}:${cfg.port}/${encodeURIComponent(cfg.database)}?schema=public`;
}

module.exports = { load, save, databaseUrl };
