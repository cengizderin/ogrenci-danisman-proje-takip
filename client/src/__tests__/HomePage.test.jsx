import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockFetch, renderAt } from './helpers.jsx';

describe('Ana sayfa', () => {
  it('API ve veritabanı çalışırken sistem durumunu gösterir', async () => {
    mockFetch({ '/api/health': { body: { status: 'ok', database: 'proje_takip' } } });
    renderAt('/');
    expect(await screen.findByText('proje_takip')).toBeInTheDocument();
    expect(screen.getByText(/Sistem çalışıyor/)).toBeInTheDocument();
  });

  it('veritabanına ulaşılamazsa hata mesajı gösterir', async () => {
    mockFetch({ '/api/health': { status: 503, body: { status: 'error', message: 'Veritabanına bağlanılamadı' } } });
    renderAt('/');
    expect(await screen.findByRole('alert')).toHaveTextContent('Veritabanına bağlanılamadı');
  });
});
