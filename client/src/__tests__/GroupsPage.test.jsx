import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockFetch, renderAt } from './helpers.jsx';

const groups = [
  {
    id: 1,
    leaderId: 3,
    status: 'ACTIVE',
    project: { title: 'Akıllı Kampüs Uygulaması' },
    advisor: { id: 1, fullName: 'Dr. Ayşe Yılmaz' },
    members: [
      { student: { id: 3, fullName: 'Ali Demir' } },
      { student: { id: 4, fullName: 'Zeynep Ak' } },
    ],
  },
  { id: 2, leaderId: 5, status: 'ACTIVE', project: null, advisor: null, members: [{ student: { id: 5, fullName: 'Can Öz' } }] },
];

describe('Gruplar sayfası', () => {
  it('grupları proje, üye, lider ve danışman bilgisiyle listeler', async () => {
    mockFetch({ '/api/groups': { body: groups } });
    renderAt('/gruplar');

    const row1 = (await screen.findByText('Akıllı Kampüs Uygulaması')).closest('tr');
    expect(within(row1).getByText('Dr. Ayşe Yılmaz')).toBeInTheDocument();
    expect(within(row1).getByText('Ali Demir')).toHaveTextContent('Lider');
    expect(within(row1).getByText('Zeynep Ak')).not.toHaveTextContent('Lider');

    const row2 = screen.getByText('#2').closest('tr');
    expect(within(row2).getByText('Proje girilmedi')).toBeInTheDocument();
    expect(within(row2).getByText('Atanmadı')).toBeInTheDocument(); // BR-04: danışman boş olabilir
  });

  it('grup yoksa boş durum mesajı gösterir', async () => {
    mockFetch({ '/api/groups': { body: [] } });
    renderAt('/gruplar');
    expect(await screen.findByText('Henüz grup yok.')).toBeInTheDocument();
  });

  it('sunucu hatasında hata mesajı gösterir', async () => {
    mockFetch({ '/api/groups': { status: 500, body: { message: 'Sunucu hatası' } } });
    renderAt('/gruplar');
    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucu hatası');
  });

  it('Görevler bağlantısı grubun görev sayfasını açar', async () => {
    mockFetch({ '/api/groups': { body: groups }, '/api/groups/1/tasks': { body: [] } });
    renderAt('/gruplar');
    const row1 = (await screen.findByText('Akıllı Kampüs Uygulaması')).closest('tr');
    await userEvent.click(within(row1).getByRole('link', { name: 'Görevler' }));
    expect(await screen.findByText('Bu gruba henüz görev atanmadı.')).toBeInTheDocument();
  });
});
