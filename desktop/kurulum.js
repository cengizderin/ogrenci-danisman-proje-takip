// Veritabanı bağlantı ekranı
(() => {
  const form = document.getElementById('form');
  const hata = document.getElementById('hata');
  const kurulumKutusu = document.getElementById('kurulum');
  const log = document.getElementById('log');
  const buttons = [document.getElementById('baglan'), document.getElementById('kur')];

  const show = (el, text) => { el.textContent = text; el.hidden = !text; };
  const busy = (on) => buttons.forEach((b) => { b.disabled = on; });
  const values = () => Object.fromEntries(new FormData(form));

  const mesaj = new URLSearchParams(location.search).get('mesaj');
  if (mesaj) show(hata, mesaj);

  window.kurulum.mevcutAyarlar().then((cfg) => {
    if (!cfg) return;
    for (const key of ['host', 'port', 'user', 'database']) if (cfg[key]) form.elements[key].value = cfg[key];
  });
  window.kurulum.ilerleme((msg) => { log.hidden = false; log.textContent += `${msg}\n`; });

  async function act(fn) {
    busy(true);
    show(hata, '');
    try {
      const res = await fn(values());
      if (res.durum === 'hata') show(hata, res.mesaj);
      if (res.durum === 'kurulum-gerekli') {
        document.getElementById('kurulum-metni').textContent = res.veritabaniVar
          ? 'Bağlantı başarılı, ancak bu veritabanı boş. Tabloları kurup örnek verileri yükleyebilirim.'
          : 'Bağlantı başarılı, ancak bu adla bir veritabanı yok. Oluşturup örnek verileri yükleyebilirim.';
        kurulumKutusu.hidden = false;
      }
    } finally {
      busy(false);
    }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); act(window.kurulum.baglan); });
  document.getElementById('kur').addEventListener('click', () => { log.textContent = ''; act(window.kurulum.veritabaniKur); });
})();
