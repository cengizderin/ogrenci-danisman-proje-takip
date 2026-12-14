// Proje Takip — masaüstü uygulaması (Electron)
// Sunucu yalnızca bu bilgisayardan erişilebilir (127.0.0.1) ve internet gerektirmez.
// Veriler bilgisayardaki PostgreSQL'de durur.
const path = require('node:path');
const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const ayarlar = require('./ayarlar');

const APP_DIR = path.join(__dirname, 'app');
const { inspectDatabase, installDatabase } = require(path.join(APP_DIR, 'scripts', 'db.js'));

let server = null;
let mainWindow = null;
let setupWindow = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = mainWindow || setupWindow;
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

function cleanConfig(input) {
  return {
    host: String(input.host || 'localhost').trim(),
    port: String(input.port || '5432').trim(),
    user: String(input.user || 'postgres').trim(),
    password: String(input.password ?? ''),
    database: String(input.database || 'proje_takip').trim(),
  };
}

async function startServer(cfg) {
  process.env.DATABASE_URL = ayarlar.databaseUrl(cfg);
  process.env.NODE_ENV = 'production';
  const { startServer: start } = require(path.join(APP_DIR, 'src', 'server.js'));
  server = await start({ port: 0, host: '127.0.0.1', jwtSecret: cfg.jwtSecret });
  return server;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 360,
    title: 'Proje Takip',
    backgroundColor: '#f5f7fb',
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  const origin = `http://127.0.0.1:${server.port}`;
  mainWindow.loadURL(`${origin}/`);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  // Uygulama dışına gezinme engellenir; dış bağlantılar varsayılan tarayıcıda açılır
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(origin)) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(origin)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function openSetupWindow(message) {
  if (setupWindow) {
    setupWindow.focus();
    return;
  }
  setupWindow = new BrowserWindow({
    width: 520,
    height: 700,
    resizable: false,
    title: 'Proje Takip — Veritabanı Bağlantısı',
    backgroundColor: '#f5f7fb',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  setupWindow.setMenuBarVisibility(false);
  setupWindow.loadFile(path.join(__dirname, 'kurulum.html'), { query: message ? { mesaj: message } : {} });
  setupWindow.on('closed', () => {
    setupWindow = null;
    if (!mainWindow) app.quit();
  });
}

// Ayar ekranından gelen bağlantıyı dener; başarılıysa kaydeder ve uygulamayı açar
async function connect(input) {
  const cfg = cleanConfig(input);
  const state = inspectDatabase(cfg);
  if (!state.hasSchema) return { durum: 'kurulum-gerekli', veritabaniVar: state.exists };

  const saved = ayarlar.save(cfg);
  if (server) {
    // Ayarlar değiştiyse uygulama yeni bağlantıyla yeniden başlar
    app.relaunch();
    app.exit(0);
    return { durum: 'tamam' };
  }
  await startServer(saved);
  createMainWindow();
  setupWindow?.destroy();
  setupWindow = null;
  return { durum: 'tamam' };
}

function wrap(fn) {
  return async (_event, input) => {
    try {
      return await fn(input);
    } catch (err) {
      return { durum: 'hata', mesaj: err.message };
    }
  };
}

ipcMain.handle('ayarlar:oku', () => {
  const cfg = ayarlar.load();
  return cfg ? { ...cfg, password: '', jwtSecret: undefined } : null;
});
ipcMain.handle('ayarlar:baglan', wrap(connect));
// Yalnızca şeması olmayan (boş ya da hiç olmayan) veritabanına kurulum yapılır; mevcut veri silinmez
ipcMain.handle('ayarlar:kur', wrap(async (input) => {
  const cfg = cleanConfig(input);
  if (inspectDatabase(cfg).hasSchema) return connect(cfg);
  installDatabase(cfg, (msg) => setupWindow?.webContents.send('kurulum:log', msg));
  return connect(cfg);
}));

function buildMenu() {
  const template = [
    {
      label: 'Uygulama',
      submenu: [
        { label: 'Veritabanı bağlantısı…', click: () => openSetupWindow() },
        { label: 'Yenile', accelerator: 'F5', click: () => mainWindow?.webContents.reload() },
        { type: 'separator' },
        { label: 'Çıkış', accelerator: 'Alt+F4', click: () => app.quit() },
      ],
    },
    {
      label: 'Görünüm',
      submenu: [
        { label: 'Yakınlaştır', role: 'zoomIn' },
        { label: 'Uzaklaştır', role: 'zoomOut' },
        { label: 'Gerçek boyut', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Tam ekran', role: 'togglefullscreen' },
        { label: 'Geliştirici araçları', role: 'toggleDevTools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  buildMenu();
  const cfg = ayarlar.load();
  if (!cfg) {
    openSetupWindow();
    return;
  }
  try {
    const state = inspectDatabase(cfg);
    if (!state.hasSchema) throw new Error('Kayıtlı veritabanı boş ya da bulunamadı. Bağlantı bilgilerini kontrol edin.');
    await startServer(cfg);
    createMainWindow();
  } catch (err) {
    openSetupWindow(err.message);
  }
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  server?.close().catch(() => {});
});
