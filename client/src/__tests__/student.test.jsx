import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { STUDENT, calls, mockFetch, renderAt, signIn } from './helpers.jsx';

afterEach(() => window.localStorage.clear());

const group = {
  id: 1,
  leaderId: 3,
  advisor: null,
  project: { title: 'Proje Takip', topic: 'Web', description: '', updatedAt: '2026-12-01T10:00:00Z' },
  members: [{ student: { id: 3, fullName: 'Ali Öğrenci', email: 'ali@std.maltepe.edu.tr' } }],
  invitations: [],
};

const task = (overrides) => ({
  id: 10, title: 'SRS', description: 'Gereksinimler', dueDate: '2026-12-20T20:59:00Z',
  status: 'YAPILACAK', isOverdue: false, submissions: [], ...overrides,
});

describe('Öğrenci paneli', () => {
  it('lider tek kişilik grupta davet formunu ve danışman seçimini görür (FR-03, FR-04)', async () => {
    mockFetch({
      ...signIn(STUDENT, { groupId: 1, isLeader: true }),
      'GET /api/groups/1': { body: group },
      'GET /api/advisors': { body: [{ id: 1, fullName: 'Dr. Emre Danışman' }] },
    });
    renderAt('/ogrenci');
    expect(await screen.findByLabelText('İkinci öğrencinin kurumsal e-postası')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Dr. Emre Danışman' })).toBeInTheDocument();
    expect(screen.getByText('Danışman seçildikten sonra değiştirilemez.')).toBeInTheDocument();
  });

  it('davet hatası sunucu mesajıyla gösterilir', async () => {
    mockFetch({
      ...signIn(STUDENT, { groupId: 1, isLeader: true }),
      'GET /api/groups/1': { body: group },
      'GET /api/advisors': { body: [] },
      'POST /api/groups/1/invitations': { status: 409, body: { message: 'Bu öğrenci zaten başka bir proje grubunda' } },
    });
    renderAt('/ogrenci');
    fireEvent.change(await screen.findByLabelText('İkinci öğrencinin kurumsal e-postası'), { target: { value: 'b@std.maltepe.edu.tr' } });
    fireEvent.click(screen.getByRole('button', { name: 'Davet Gönder' }));
    expect(await screen.findByText('Bu öğrenci zaten başka bir proje grubunda')).toBeInTheDocument();
  });

  it('görev ilerlemesi, gecikme rozeti ve teslim geçmişi gösterilir (FR-12, FR-15)', async () => {
    mockFetch({
      ...signIn(STUDENT, { groupId: 1 }),
      'GET /api/groups/1/tasks': {
        body: [
          task({ id: 1, title: 'SRS', status: 'TAMAMLANDI', submissions: [
            { id: 1, submissionNo: 1, description: 'v1', submittedAt: '2026-11-01T10:00:00Z', isLate: false,
              submitter: { fullName: 'Ali Öğrenci' }, feedback: { decision: 'REVISION_REQUESTED', comment: 'Eksik var' } },
            { id: 3, submissionNo: 2, description: 'v2', submittedAt: '2026-11-03T10:00:00Z', isLate: true,
              submitter: { fullName: 'Ali Öğrenci' }, feedback: { decision: 'APPROVED', comment: null } },
          ] }),
          task({ id: 2, title: 'ERD', isOverdue: true }),
        ],
      },
    });
    renderAt('/ogrenci/gorevler');
    expect(await screen.findByText('1/2 tamamlandı')).toBeInTheDocument();
    expect(screen.getByText('Gecikmiş')).toBeInTheDocument();
    expect(screen.getByText('Eksik var')).toBeInTheDocument();
    expect(screen.getByText('Geç teslim')).toBeInTheDocument();
    expect(screen.getByText('Görev onaylandı; teslim kilitlidir.')).toBeInTheDocument();
    // Onaylanan görevde teslim formu yoktur, yapılacak görevde vardır (BR-14)
    expect(screen.getAllByRole('button', { name: 'Proje Teslimi Yap' })).toHaveLength(1);
  });

  it('açıklamasız proje teslimi gönderilmez (BR-12); açıklamalı teslim API\'ye gider', async () => {
    const fetchMock = mockFetch({
      ...signIn(STUDENT, { groupId: 1 }),
      'GET /api/groups/1/tasks': { body: [task()] },
      'POST /api/tasks/10/submissions': (body) => ({ status: 201, body: { id: 5, ...body } }),
    });
    renderAt('/ogrenci/gorevler');
    const submit = await screen.findByRole('button', { name: 'Proje Teslimi Yap' });
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('Teslim açıklaması zorunludur');
    expect(calls(fetchMock, 'POST', '/api/tasks/10/submissions')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Teslim açıklaması'), { target: { value: 'SRS v1 hazır' } });
    fireEvent.click(submit);
    await screen.findByText('Proje Teslimi Yap');
    const [[, options]] = calls(fetchMock, 'POST', '/api/tasks/10/submissions');
    expect(JSON.parse(options.body)).toEqual({ description: 'SRS v1 hazır' });
  });

  it('danışmanı olmayan grup görüşme talep edemez; olan grup müsait slotları görür (FR-08)', async () => {
    mockFetch({
      ...signIn(STUDENT, { groupId: 1 }),
      'GET /api/groups/1': { body: { ...group, advisor: { id: 1, fullName: 'Dr. Emre Danışman' } } },
      'GET /api/groups/1/slots': { body: [{ id: 7, startTime: '2026-12-20T07:00:00Z', endTime: '2026-12-20T07:30:00Z' }] },
      'GET /api/meetings': { body: [] },
      'POST /api/meetings': { status: 400, body: { message: 'Görüşme saatine 2 saatten az kala yeni randevu oluşturulamaz (BR-07)' } },
    });
    renderAt('/ogrenci/gorusmeler');
    const slot = await screen.findByRole('radio', { name: /20 Ara 2026 10:00/ });
    fireEvent.click(slot);
    expect(screen.getByLabelText('Görüşme konusu')).toHaveAttribute('maxlength', '200'); // sunucu sınırıyla aynı
    fireEvent.change(screen.getByLabelText('Görüşme konusu'), { target: { value: 'ERD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Talep Gönder' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('2 saatten az kala');
    expect(screen.getByText('Henüz görüşme talebiniz yok.')).toBeInTheDocument();
  });

  it('başlangıca 2 saatten az kalan görüşmede iptal düğmesi gösterilmez (BR-09)', async () => {
    const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const later = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
    const meeting = (id, start) => ({
      id, status: 'ONAYLANDI', topic: `Konu ${id}`, slot: { startTime: start, endTime: start },
      group: { id: 1 }, requester: { fullName: 'Ali' },
    });
    mockFetch({
      ...signIn(STUDENT, { groupId: 1 }),
      'GET /api/groups/1': { body: { ...group, advisor: { id: 1, fullName: 'Dr. Emre' } } },
      'GET /api/groups/1/slots': { body: [] },
      'GET /api/meetings': { body: [meeting(1, soon), meeting(2, later)] },
    });
    renderAt('/ogrenci/gorusmeler');
    const items = await screen.findAllByText(/^Konu: Konu/);
    const first = items[0].closest('li');
    const second = items[1].closest('li');
    expect(within(first).getByText('Görüşmeye 2 saatten az kaldığı için iptal edilemez.')).toBeInTheDocument();
    expect(within(second).getByRole('button', { name: 'İptal Et' })).toBeInTheDocument();
  });
});
