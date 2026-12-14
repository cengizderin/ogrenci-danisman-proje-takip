import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ADVISOR, STUDENT, calls, mockFetch, renderAt, signIn } from './helpers.jsx';

afterEach(() => window.localStorage.clear());

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Giriş ve kayıt (FR-01, FR-02)', () => {
  it('oturum yoksa korunan sayfa giriş sayfasına yönlendirir', async () => {
    mockFetch({});
    renderAt('/ogrenci/gorevler');
    expect(await screen.findByRole('heading', { name: 'Giriş Yap' })).toBeInTheDocument();
  });

  it('danışman girişte kendi paneline yönlendirilir ve belirteç saklanır', async () => {
    const fetchMock = mockFetch({
      'POST /api/auth/login': { body: { token: 'jwt-1', user: ADVISOR, groupId: null, isLeader: false } },
      'GET /api/groups': { body: [] },
    });
    renderAt('/giris');
    fill('Kurumsal e-posta', 'emre@maltepe.edu.tr');
    fill('Şifre', 'Test1234!');
    fireEvent.click(screen.getByRole('button', { name: 'Giriş Yap' }));

    expect(await screen.findByRole('heading', { name: 'Sorumlu Olduğum Gruplar' })).toBeInTheDocument();
    expect(await screen.findByText('Henüz size atanmış grup bulunmamaktadır.')).toBeInTheDocument();
    expect(window.localStorage.getItem('pt_oturum')).toBe('jwt-1');
    // Sonraki istekler belirteçle gönderilir
    const [, options] = calls(fetchMock, 'GET', '/api/groups')[0];
    expect(options.headers.Authorization).toBe('Bearer jwt-1');
  });

  it('hatalı girişte sunucunun genel mesajı gösterilir', async () => {
    mockFetch({ 'POST /api/auth/login': { status: 401, body: { message: 'E-posta veya şifre hatalı' } } });
    renderAt('/giris');
    fill('Kurumsal e-posta', 'ali@std.maltepe.edu.tr');
    fill('Şifre', 'yanlis');
    fireEvent.click(screen.getByRole('button', { name: 'Giriş Yap' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-posta veya şifre hatalı');
  });

  it('kilitli hesap mesajı gösterilir (NFR-01)', async () => {
    const message = 'Hesabınız çok sayıda hatalı deneme nedeniyle 15 dakika kilitlendi';
    mockFetch({ 'POST /api/auth/login': { status: 423, body: { message } } });
    renderAt('/giris');
    fill('Kurumsal e-posta', 'ali@std.maltepe.edu.tr');
    fill('Şifre', 'yanlis');
    fireEvent.click(screen.getByRole('button', { name: 'Giriş Yap' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('kayıtta şifreler uyuşmazsa istek gönderilmez', async () => {
    const fetchMock = mockFetch({});
    renderAt('/kayit');
    fill('Ad soyad', 'Deniz Yeni');
    fill('Kurumsal e-posta', 'deniz@std.maltepe.edu.tr');
    fill('Şifre', 'abcd1234');
    fill('Şifre (tekrar)', 'abcd12345');
    fireEvent.click(screen.getByRole('button', { name: 'Kayıt Ol' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Şifreler birbiriyle aynı değil');
    expect(calls(fetchMock, 'POST', '/api/auth/register')).toHaveLength(0);
  });

  it('başarılı kayıt öğrenciyi grup oluşturma ekranına götürür', async () => {
    mockFetch({
      'POST /api/auth/register': { status: 201, body: { token: 'jwt-2', user: { ...STUDENT, id: 9 }, groupId: null, isLeader: false } },
      'GET /api/invitations': { body: [] },
    });
    renderAt('/kayit');
    fill('Ad soyad', 'Deniz Yeni');
    fill('Kurumsal e-posta', 'deniz@std.maltepe.edu.tr');
    fill('Şifre', 'abcd1234');
    fill('Şifre (tekrar)', 'abcd1234');
    fireEvent.click(screen.getByRole('button', { name: 'Kayıt Ol' }));
    expect(await screen.findByRole('heading', { name: 'Yeni Proje Grubu Oluştur' })).toBeInTheDocument();
    expect(await screen.findByText('Bekleyen grup davetiniz yok.')).toBeInTheDocument();
  });

  it('öğrenci danışman sayfasını açmaya çalışırsa kendi paneline döner', async () => {
    mockFetch({ ...signIn(STUDENT), 'GET /api/invitations': { body: [] } });
    renderAt('/danisman');
    expect(await screen.findByRole('heading', { name: 'Grubum' })).toBeInTheDocument();
  });

  it('oturum süresi dolunca giriş sayfasına dönülür ve mesaj gösterilir (FR-01 Senaryo 5)', async () => {
    const message = 'Oturumunuzun süresi doldu, lütfen tekrar giriş yapın';
    mockFetch({ 'GET /api/auth/me': { status: 401, body: { message } } });
    window.localStorage.setItem('pt_oturum', 'eski');
    renderAt('/ogrenci');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Giriş Yap' })).toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(window.localStorage.getItem('pt_oturum')).toBeNull();
  });
});
