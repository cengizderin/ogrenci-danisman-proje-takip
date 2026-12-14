// Express API istemcisi. Hata durumunda sunucunun mesajını taşıyan bir Error fırlatır.
export async function apiGet(path) {
  const res = await fetch(`/api${path}`, { headers: { Accept: 'application/json' } });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = new Error(body?.message || `İstek başarısız oldu (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return body;
}
