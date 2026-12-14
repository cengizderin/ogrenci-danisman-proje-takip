// Express API istemcisi. Oturum belirteci (JWT) her isteğe eklenir.
// Hata durumunda sunucunun mesajını taşıyan bir Error fırlatır.
const TOKEN_KEY = 'pt_oturum';

export const tokenStore = {
  get: () => window.localStorage.getItem(TOKEN_KEY),
  set: (token) => window.localStorage.setItem(TOKEN_KEY, token),
  clear: () => window.localStorage.removeItem(TOKEN_KEY),
};

export async function request(method, path, body) {
  const token = tokenStore.get();
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error(data?.message || `İstek başarısız oldu (${res.status})`);
    err.status = res.status;
    // Oturum süresi dolduysa (FR-01 Senaryo 5) giriş sayfasına dönülür
    if (res.status === 401 && token) {
      tokenStore.clear();
      window.dispatchEvent(new CustomEvent('oturum-bitti', { detail: err.message }));
    }
    throw err;
  }
  return data;
}

export const apiGet = (path) => request('GET', path);
export const apiPost = (path, body = {}) => request('POST', path, body);
export const apiPut = (path, body = {}) => request('PUT', path, body);
