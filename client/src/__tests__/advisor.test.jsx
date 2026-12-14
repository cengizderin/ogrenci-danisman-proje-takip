import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ADVISOR, calls, mockFetch, renderAt, signIn } from './helpers.jsx';

afterEach(() => window.localStorage.clear());

const groupSummary = {
  id: 1,
  project: { title: 'Proje Takip' },
  members: [{ student: { id: 3, fullName: 'Ali Öğrenci' } }, { student: { id: 4, fullName: 'Zeynep Öğrenci' } }],
  summary: { pendingMeetings: 1, awaitingReview: 2, overdueTasks: 0 },
};

const submittedTask = {
  id: 2, title: 'ERD', description: '', dueDate: '2026-12-10T20:59:00Z', status: 'TESLIM_EDILDI', isOverdue: false,
  submissions: [{ id: 8, submissionNo: 1, description: 'ERD v1', submittedAt: '2026-12-11T10:00:00Z', isLate: true,
    submitter: { fullName: 'Ali Öğrenci' }, feedback: null }],
};

describe('Danışman paneli', () => {
  it('sorumlu olunan gruplar özet sayılarla listelenir (FR-06)', async () => {
    mockFetch({ ...signIn(ADVISOR), 'GET /api/groups': { body: [groupSummary] } });
    renderAt('/danisman');
    expect(await screen.findByRole('heading', { name: 'Proje Takip' })).toBeInTheDocument();
    expect(screen.getByText('Ali Öğrenci, Zeynep Öğrenci')).toBeInTheDocument();
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['1 bekleyen görüşme talebi', '2 inceleme bekleyen teslim', '0 gecikmiş görev']);
    expect(screen.getByRole('link', { name: 'Grubu Aç' })).toHaveAttribute('href', '/danisman/gruplar/1');
  });

  it('başka danışmanın grubu açılırsa yetki mesajı gösterilir (FR-16)', async () => {
    mockFetch({
      ...signIn(ADVISOR),
      'GET /api/groups/2': { status: 403, body: { message: 'Bu projeyi görüntüleme yetkiniz bulunmamaktadır' } },
      'GET /api/groups/2/tasks': { status: 403, body: { message: 'Bu projeyi görüntüleme yetkiniz bulunmamaktadır' } },
    });
    renderAt('/danisman/gruplar/2');
    expect(await screen.findByRole('alert')).toHaveTextContent('Bu projeyi görüntüleme yetkiniz bulunmamaktadır');
  });

  it('düzeltme isteğinde açıklama zorunludur; onay API\'ye gider (FR-14, BR-13)', async () => {
    const fetchMock = mockFetch({
      ...signIn(ADVISOR),
      'GET /api/groups/1': { body: { ...groupSummary, leaderId: 3, project: { title: 'Proje Takip' },
        members: [{ student: { id: 3, fullName: 'Ali Öğrenci', email: 'ali@std.maltepe.edu.tr' } }] } },
      'GET /api/groups/1/tasks': { body: [submittedTask] },
      'POST /api/submissions/8/feedback': (body) => ({ status: 201, body: { id: 1, ...body } }),
    });
    renderAt('/danisman/gruplar/1');
    fireEvent.click(await screen.findByRole('button', { name: 'Düzeltme İste' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Düzeltme isteğinde açıklama zorunludur');
    expect(calls(fetchMock, 'POST', '/api/submissions/8/feedback')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Onayla' }));
    await screen.findByText('ERD v1');
    const [[, options]] = calls(fetchMock, 'POST', '/api/submissions/8/feedback');
    expect(JSON.parse(options.body)).toEqual({ decision: 'APPROVED', comment: '' });
  });

  it('"İnceleme Bekleyenler" filtresi yalnızca teslim edilmiş görevleri gösterir (FR-12)', async () => {
    mockFetch({
      ...signIn(ADVISOR),
      'GET /api/groups/1': { body: { ...groupSummary, leaderId: 3, members: [] } },
      'GET /api/groups/1/tasks': { body: [submittedTask, { ...submittedTask, id: 3, title: 'Test planı', status: 'YAPILACAK', submissions: [] }] },
    });
    renderAt('/danisman/gruplar/1');
    expect(await screen.findByRole('heading', { name: 'Test planı' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'İnceleme Bekleyenler' }));
    expect(screen.queryByRole('heading', { name: 'Test planı' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ERD' })).toBeInTheDocument();
  });

  it('görüşme reddinde gerekçe zorunludur (FR-09, BR-08)', async () => {
    const fetchMock = mockFetch({
      ...signIn(ADVISOR),
      'GET /api/slots': { body: [] },
      'GET /api/meetings': { body: [{
        id: 2, status: 'BEKLEMEDE', topic: 'ERD incelemesi',
        slot: { startTime: '2026-12-20T07:00:00Z', endTime: '2026-12-20T07:30:00Z' },
        group: { id: 1, project: { title: 'Proje Takip' } }, requester: { fullName: 'Ali Öğrenci' },
      }] },
    });
    renderAt('/danisman/takvim');
    fireEvent.click(await screen.findByRole('button', { name: 'Reddet' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Reddet' }).at(-1));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ret gerekçesi zorunludur');
    expect(calls(fetchMock, 'POST', '/api/meetings/2/reject')).toHaveLength(0);
    expect(screen.getByText('Proje Takip · Talep eden: Ali Öğrenci')).toBeInTheDocument();
  });
});
