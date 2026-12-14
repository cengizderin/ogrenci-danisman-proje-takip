import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockFetch, renderAt } from './helpers.jsx';

const tasks = [
  {
    id: 10,
    title: 'Gereksinim dokümanı',
    description: 'SRS taslağını hazırlayın.',
    dueDate: '2026-11-20T20:59:00.000Z',
    status: 'TAMAMLANDI',
    submissions: [
      {
        id: 1, submissionNo: 1, description: 'İlk sürüm.', submittedAt: '2026-11-19T10:00:00.000Z', isLate: false,
        feedback: { decision: 'REVISION_REQUESTED', comment: 'Kullanım senaryolarını ekleyin.' },
      },
      {
        id: 2, submissionNo: 2, description: 'Düzeltilmiş sürüm.', submittedAt: '2026-11-21T09:00:00.000Z', isLate: true,
        feedback: { decision: 'APPROVED', comment: null },
      },
    ],
  },
  { id: 11, title: 'Use case diyagramı', description: null, dueDate: '2026-12-01T20:59:00.000Z', status: 'YAPILACAK', submissions: [] },
];

describe('Grup görevleri sayfası', () => {
  it('görev durumunu ve proje teslim geçmişini sırasıyla gösterir', async () => {
    mockFetch({ '/api/groups/1/tasks': { body: tasks } });
    renderAt('/gruplar/1/gorevler');

    const task = (await screen.findByText('Gereksinim dokümanı')).closest('article');
    expect(within(task).getByText('Tamamlandı')).toBeInTheDocument();

    const items = within(task).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('1. teslim');
    expect(items[0]).toHaveTextContent('Düzeltme istendi');
    expect(items[0]).toHaveTextContent('Kullanım senaryolarını ekleyin.');
    expect(items[0]).not.toHaveTextContent('Geç teslim');
    expect(items[1]).toHaveTextContent('2. teslim');
    expect(items[1]).toHaveTextContent('Geç teslim'); // BR-11
    expect(items[1]).toHaveTextContent('Onaylandı');
  });

  it('teslimi olmayan görevde bilgi mesajı gösterir', async () => {
    mockFetch({ '/api/groups/1/tasks': { body: tasks } });
    renderAt('/gruplar/1/gorevler');
    const task = (await screen.findByText('Use case diyagramı')).closest('article');
    expect(within(task).getByText('Yapılacak')).toBeInTheDocument();
    expect(within(task).getByText('Henüz proje teslimi yapılmadı.')).toBeInTheDocument();
  });

  it('olmayan grup için sunucunun "Grup bulunamadı" mesajını gösterir', async () => {
    mockFetch({ '/api/groups/999/tasks': { status: 404, body: { message: 'Grup bulunamadı' } } });
    renderAt('/gruplar/999/gorevler');
    expect(await screen.findByRole('alert')).toHaveTextContent('Grup bulunamadı');
    expect(screen.queryByText('Bu gruba henüz görev atanmadı.')).not.toBeInTheDocument();
  });

  it('geçersiz grup numarasında "Geçersiz grup numarası" mesajını gösterir', async () => {
    mockFetch({ '/api/groups/abc/tasks': { status: 400, body: { message: 'Geçersiz grup numarası' } } });
    renderAt('/gruplar/abc/gorevler');
    expect(await screen.findByRole('alert')).toHaveTextContent('Geçersiz grup numarası');
  });
});
