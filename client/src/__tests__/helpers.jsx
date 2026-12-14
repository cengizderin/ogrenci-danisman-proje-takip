import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from '../App.jsx';

// fetch'i sahte yanıtlarla değiştirir: { '/api/groups': { status, body } }
export function mockFetch(routes) {
  const fn = vi.fn(async (url) => {
    const route = routes[url];
    if (!route) return { ok: false, status: 404, json: async () => ({ message: 'Bulunamadı' }) };
    const status = route.status ?? 200;
    return { ok: status < 400, status, json: async () => route.body };
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
