// Yükleniyor / hata durumlarını tek yerde gösterir; veri hazırsa children çizilir.
export default function AsyncState({ loading, error, children }) {
  if (loading) return <p className="muted" role="status">Yükleniyor…</p>;
  if (error) return <p className="alert" role="alert">{error.message}</p>;
  return children;
}
