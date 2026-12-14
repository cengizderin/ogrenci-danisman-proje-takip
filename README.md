# Öğrenci–Danışman Görüşme ve Proje Takip Sistemi

SE 342 Software Validation and Testing — dönem projesi
**Ekip:** Alpay Erduran, Bıra Cengiz Derin
**Jira:** [AEBCD](https://alpayerduran.atlassian.net/jira/software/projects/AEBCD/boards/2/backlog)

Öğrenci grupları ile danışmanlar arasındaki görüşme planlama, görev atama, teslim ve geri bildirim süreçlerini tek bir ortamda yöneten web uygulaması.

## Teknoloji

| Katman | Seçim |
|---|---|
| Çalışma ortamı | Node.js 22.12+ (CI: Node 24) |
| Web çatısı | Express 4 |
| ORM / modeller | Prisma 5 (DB-first) |
| Arayüz | React 19 + Vite (`client/`), React Router |
| Veritabanı | PostgreSQL 14+ |
| Test | `node --test` (API birim), Vitest + Testing Library (arayüz), `database/verify.sql` (iş kuralı / DB testleri) |
| CI | GitHub Actions (`.github/workflows/ci.yml`) |

## Klasör yapısı

```
client/         # React arayüzü (Vite)
  src/pages/    # Ana sayfa, Gruplar, Grup görevleri ve teslim geçmişi
  src/__tests__/# Arayüz testleri (Vitest)
database/
  schema.sql    # DDL: 12 tablo, enum'lar, CHECK/UNIQUE/EXCLUDE kısıtları, tetikleyiciler
  seed.sql      # Test verisi: 2 danışman, 4 öğrenci, 2 grup, görüşme, görev, teslim
  verify.sql    # 14 iş kuralı testi (her biri reddedilmeli)
scripts/
  db.js         # Platformdan bağımsız DB kurulum betiği (npm run db:setup)
prisma/
  schema.prisma # 12 model + 7 enum (ERD ile birebir)
src/
  app.js        # Express uygulaması (/api/health, /api/groups, /api/groups/:id/tasks)
  db.js         # Prisma istemcisi ve DB bağlantı kontrolü
  server.js     # Giriş noktası
tests/          # Birim testleri
docs/           # LLM kullanım günlüğü
```

## Kurulum

Gereksinimler: Node.js 22.12+ ve PostgreSQL 14+ (Windows'ta varsayılan kurulum yeterli; `psql` PATH'te olmasa da bulunur).

1. `.env.example` dosyasını `.env` adıyla kopyalayın; `SIFRENIZ` yerine PostgreSQL şifrenizi, `JWT_SECRET` için de uzun rastgele bir metin yazın.
2. Terminalde (VS Code terminali, PowerShell, macOS/Linux terminali):

```bash
npm install          # paketler + prisma generate
npm run db:setup     # veritabanını oluşturur, şema + test verisi + 14 iş kuralı testi
npm test             # birim + entegrasyon testleri (entegrasyon: <veritabanı>_test kopyasında)
npm start            # http://localhost:3000/api/health
```

### Arayüz (React)

```bash
npm run client:install   # arayüz paketlerini kurar (ilk seferde)
npm run dev              # 1. terminal: API → http://localhost:3000
npm run client:dev       # 2. terminal: arayüz → http://localhost:5173 (/api istekleri 3000'e yönlendirilir)
npm run client:test      # arayüz testleri
```

`npm run client:build` sonrası `npm start` arayüzü de http://localhost:3000 adresinden sunar.

| Komut | Ne yapar |
|---|---|
| `npm run db:setup` | Veritabanı yoksa oluşturur, şemayı ve test verisini kurar, iş kuralı testlerini çalıştırır |
| `npm run db:reset` | Şemayı ve test verisini sıfırdan kurar (**tüm veri silinir**) |
| `npm run db:verify` | Yalnızca iş kuralı testlerini çalıştırır |

Seed kullanıcılarının şifresi: `Test1234!`

| Kullanıcı | Rol | Durum |
|---|---|---|
| emre.danisman@maltepe.edu.tr | Danışman | Grup 1'in danışmanı |
| ayse.danisman@maltepe.edu.tr | Danışman | Grup 2'nin danışmanı |
| ali.ogrenci@std.maltepe.edu.tr | Öğrenci | Grup 1 lideri |
| zeynep.ogrenci@std.maltepe.edu.tr | Öğrenci | Grup 1 üyesi |
| mehmet.ogrenci@std.maltepe.edu.tr | Öğrenci | Grup 2 lideri |
| elif.ogrenci@std.maltepe.edu.tr | Öğrenci | Grupsuz, Grup 2'den bekleyen daveti var |

### Testler

| Komut | Kapsam |
|---|---|
| `npm run test:unit` | Veritabanı gerektirmeyen birim testleri (sınır değerler, doğrulama, hata eşleme) |
| `npm run test:integration` | Gerçek PostgreSQL'e karşı API testleri: FR-01…FR-16, iş kuralları ve yetki matrisi |
| `npm run client:test` | Arayüz bileşen testleri (Vitest + Testing Library) |

Entegrasyon testleri geliştirme verinizi bozmaz: `DATABASE_URL`'deki veritabanının `_test` ekli kopyasını (ör. `proje_takip_test`) her test dosyasında sıfırdan kurar.

### Notlar

- Grup davetleri uygulama içi bildirimle iletilir; gerçek e-posta gönderilmez.
- Yerelde HTTPS yoktur; yayına alınırken bir ters vekil (ör. Nginx) ile TLS eklenmelidir (NFR-02).
- Oturum süresi 60 dakikadır; 5 hatalı girişten sonra hesap 15 dakika kilitlenir (NFR-01).

> Not: Git Bash (MINGW64) içinde `psql` şifre sorusunu gösteremez; `npm run db:*` komutları şifreyi `.env`'den okuduğu için bu sorundan etkilenmez.

## Masaüstü uygulaması (Windows, internetsiz)

`desktop/` klasörü uygulamayı Electron ile kurulabilir bir Windows programına çevirir. Sunucu yalnızca bilgisayarın içinden erişilebilir (127.0.0.1); internet gerekmez. Veriler bilgisayardaki PostgreSQL'de durur, bu yüzden PostgreSQL kurulu ve çalışır olmalıdır.

```bash
cd desktop
npm install
npm start        # geliştirme modunda açar
npm run dist     # desktop/dist/ProjeTakip-Kurulum-<sürüm>.exe kurulum dosyasını üretir
```

- İlk açılışta "Veritabanı Bağlantısı" ekranı PostgreSQL bilgilerini sorar. Şifre `%APPDATA%\Proje Takip\ayarlar.json` içinde Windows tarafından şifrelenerek saklanır.
- Veritabanı yoksa ya da boşsa uygulama şemayı ve örnek verileri kurmayı önerir; dolu bir veritabanının verisini silmez.
- Bağlantı ayarları sonradan **Uygulama → Veritabanı bağlantısı…** menüsünden değiştirilebilir.
- Kurulum dosyası imzasız olduğu için Windows SmartScreen uyarı verebilir: **Ek bilgi → Yine de çalıştır**.

## Veri modeli (ERD → tablolar)

| Tablo | Prisma modeli | Öne çıkan kurallar |
|---|---|---|
| users | User | Kurumsal e-posta (BR-18), bcrypt (NFR-01), hesap kilitleme alanları |
| project_groups | ProjectGroup | Lider öğrenci (BR-03), danışman null olabilir (BR-04) |
| group_members | GroupMember | En fazla 2 üye (BR-01), öğrenci tek grupta (BR-02) |
| group_invitations | GroupInvitation | Benzersiz token, aynı kişiye tek bekleyen davet |
| projects | Project | Grup başına tek proje |
| availability_slots | AvailabilitySlot | ≥30 dk, geçmişe tanımlanamaz (BR-05), çakışma yasak |
| meetings | Meeting | Red gerekçesi zorunlu (BR-08), slot başına tek aktif talep |
| tasks | Task | Başlık zorunlu (BR-10) |
| project_submissions | ProjectSubmission | Teslim no (BR-15), geç teslim (BR-11), açıklama ≤2000 (BR-12), onaylı teslim kilitli (BR-14), teslim eden grup üyesi (BR-16) |
| feedbacks | Feedback | Düzeltme isteğinde açıklama zorunlu (BR-13) |
| notifications | Notification | — |
| audit_logs | AuditLog | Durum değişiklikleri otomatik kaydedilir (NFR-07) |

## Git iş akışı ve Jira entegrasyonu

Commit mesajlarında ve dal adlarında Jira bilet anahtarı kullanılır; böylece GitHub for Jira uygulaması commit/PR'ları ilgili biletin **Geliştirme** panelinde gösterir.

```
git checkout -b AEBCD-157-prisma-modelleri
git commit -m "AEBCD-157 Prisma modelleri eklendi"
```

## Sprint geçmişi

| Sprint | Konu |
|---|---|
| Sprint 1 | Gereksinim analizi |
| Sprint 2 | Diyagram ve tasarım |
| Sprint 3 | Veritabanı |
| **Sprint 4** | **Proje oluşturma, DB bağlantısı, modeller, GitHub entegrasyonu** |
