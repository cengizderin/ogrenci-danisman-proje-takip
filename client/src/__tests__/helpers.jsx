import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from '../App.jsx';

// fetch'i sahte yanıtlarla değiştirir. Anahtar: "GET /api/groups" (sorgu metni yok sayılır).
// Değer { status, body } ya da isteğin gövdesini alıp bunu döndüren bir fonksiyon olabilir.
export function mockFetch(routes) {
  const fn = vi.fn(async (url, options = {}) => {
    const method = options.method || 'GET';
    const path = url.split('?')[0];
    let route = routes[`${method} ${path}`];
    if (typeof route === 'function') route = route(options.body ? JSON.parse(options.body) : undefined);
    if (!route && method === 'GET' && path === '/api/notifications') route = { body: { items: [], unread: 0 } };
    if (!route) return { ok: false, status: 404, json: async () => ({ message: 'Bulunamadı' }) };
    const status = route.status ?? 200;
    return { ok: status < 400, status, json: async () => route.body };
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export const STUDENT = { id: 3, fullName: 'Ali Öğrenci', email: 'ali@std.maltepe.edu.tr', role: 'STUDENT' };
export const ADVISOR = { id: 1, fullName: 'Dr. Emre Danışman', email: 'emre@maltepe.edu.tr', role: 'ADVISOR' };

// Oturum açmış kullanıcıyı taklit eder
export function signIn(user, { groupId = null, isLeader = false } = {}) {
  window.localStorage.setItem('pt_oturum', 'sahte-belirtec');
  return { 'GET /api/auth/me': { body: { user, groupId, isLeader } } };
}

export function calls(fetchMock, method, path) {
  return fetchMock.mock.calls.filter(([url, o = {}]) => url.split('?')[0] === path && (o.method || 'GET') === method);
}

export function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
