// Paketlemeden önce ana projedeki sunucu, veritabanı betikleri ve derlenmiş arayüzü
// desktop/app klasörüne kopyalar, Prisma istemcisini bu klasör için üretir.
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(__dirname, 'app');

const step = (msg) => console.log(`• ${msg}`);
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });

step('Arayüz derleniyor');
if (!fs.existsSync(path.join(ROOT, 'client', 'node_modules'))) run('npm install', path.join(ROOT, 'client'));
run('npm run build', path.join(ROOT, 'client'));

step('Dosyalar kopyalanıyor');
fs.rmSync(APP, { recursive: true, force: true });
const copies = [
  ['src', 'src'],
  ['database', 'database'],
  ['scripts/db.js', 'scripts/db.js'],
  ['prisma/schema.prisma', 'prisma/schema.prisma'],
  ['client/dist', 'client/dist'],
];
for (const [from, to] of copies) {
  fs.cpSync(path.join(ROOT, from), path.join(APP, to), { recursive: true });
}

step('Prisma istemcisi üretiliyor');
run(`npx prisma generate --schema "${path.join(APP, 'prisma', 'schema.prisma')}"`, __dirname);
step('Hazır');
