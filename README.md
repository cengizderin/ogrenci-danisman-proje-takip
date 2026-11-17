# Öğrenci–Danışman Görüşme ve Proje Takip Sistemi

SE 342 Software Validation and Testing — dönem projesi
**Ekip:** Alpay Erduran, Bıra Cengiz Derin
**Jira:** [AEBCD](https://alpayerduran.atlassian.net/jira/software/projects/AEBCD/boards/2/backlog)

Öğrenci grupları ile danışmanlar arasındaki görüşme planlama, görev atama, teslim ve geri bildirim süreçlerini tek bir ortamda yöneten web uygulaması.

## Teknoloji

| Katman | Seçim |
|---|---|
| Çalışma ortamı | Node.js 20+ |
| Web çatısı | Express 4 |
| ORM / modeller | Prisma 5 (DB-first) |
| Veritabanı | PostgreSQL 14+ |
| Test | `node --test` (birim), `database/verify.sql` (iş kuralı / DB testleri) |
| CI | GitHub Actions (`.github/workflows/ci.yml`) |

## Klasör yapısı

```
database/
  schema.sql    # DDL: 12 tablo, enum'lar, CHECK/UNIQUE/EXCLUDE kısıtları, tetikleyiciler
  seed.sql      # Test verisi: 2 danışman, 4 öğrenci, 2 grup, görüşme, görev, teslim
  verify.sql    # 14 iş kuralı testi (her biri reddedilmeli)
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

```bash
git clone https://github.com/cengizderin/ogrenci-danisman-proje-takip.git
cd ogrenci-danisman-proje-takip
cp .env.example .env                  # DATABASE_URL'i düzenleyin
createdb proje_takip                  # veya pgAdmin ile oluşturun
npm install                           # prisma generate otomatik çalışır
npm run db:reset                      # schema.sql + seed.sql
npm run db:verify                     # iş kuralı testleri
npm test                              # birim testleri
npm start                             # http://localhost:3000/api/health
```

Seed kullanıcılarının şifresi: `Test1234!`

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
