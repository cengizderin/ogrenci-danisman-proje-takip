import { Link } from 'react-router-dom';
import { useApi } from '../useApi.js';

function SystemStatus() {
  const { loading, error, data } = useApi('/health');
  if (loading) return <p className="muted" role="status">Sistem durumu kontrol ediliyor…</p>;
  if (error) {
    return (
      <p className="alert" role="alert">
        Sunucuya veya veritabanına ulaşılamıyor: {error.message}
      </p>
    );
  }
  return (
    <p className="ok" role="status">
      Sistem çalışıyor · Veritabanı: <strong>{data.database}</strong>
    </p>
  );
}

const MODULES = [
  { title: 'Grup ve Proje', text: 'Grup oluşturma, üye daveti, danışman ataması ve proje bilgileri.' },
  { title: 'Görüşme', text: 'Danışman müsaitlik saatleri, görüşme talebi, onay ve red.' },
  { title: 'Görev ve Proje Teslimi', text: 'Görev atama, proje teslimi, teslim geçmişi ve geri bildirim.' },
];

export default function HomePage() {
  return (
    <section>
      <h1>Hoş geldiniz</h1>
      <SystemStatus />
      <div className="cards">
        {MODULES.map((m) => (
          <article key={m.title} className="card">
            <h2>{m.title}</h2>
            <p>{m.text}</p>
          </article>
        ))}
      </div>
      <p>
        <Link className="button" to="/gruplar">Grupları görüntüle</Link>
      </p>
    </section>
  );
}
