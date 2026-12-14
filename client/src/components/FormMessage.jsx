// Form sonucu: hata (kırmızı) veya başarı (yeşil) mesajı
export default function FormMessage({ error, success }) {
  if (error) return <p className="alert" role="alert">{error}</p>;
  if (success) return <p className="ok" role="status">{success}</p>;
  return null;
}
