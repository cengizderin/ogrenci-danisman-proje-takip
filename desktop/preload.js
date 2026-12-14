// Ayar ekranı ile ana süreç arasındaki köprü (yalnızca bu işlevler açılır)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kurulum', {
  mevcutAyarlar: () => ipcRenderer.invoke('ayarlar:oku'),
  baglan: (ayarlar) => ipcRenderer.invoke('ayarlar:baglan', ayarlar),
  veritabaniKur: (ayarlar) => ipcRenderer.invoke('ayarlar:kur', ayarlar),
  ilerleme: (fn) => ipcRenderer.on('kurulum:log', (_e, msg) => fn(msg)),
});
