# LLM Kullanım Günlüğü

Ders yönergesi gereği kullanılan LLM araçları, amaçları ve yapılan önemli düzeltmeler burada tutulur (Jira: AEBCD-82).

| Tarih | Sprint | Araç | Kullanım amacı | İnceleme / yapılan düzeltmeler |
|---|---|---|---|---|
| 17.11.2026 | Sprint 4 | Claude (Anthropic) | ERD'den (AEBCD-85) PostgreSQL DDL, seed ve doğrulama betiği; Prisma modelleri; Express iskeleti; CI iş akışı | Tablolar ERD ile tek tek karşılaştırıldı. CHECK ile ifade edilemeyen kurallar (BR-01 2 kişi sınırı, BR-05 geçmiş slot, BR-14 onaylı teslim kilidi, BR-16) tetikleyiciye taşındı. `verify.sql` ile 14 iş kuralı testi çalıştırılıp hepsinin reddedildiği görüldü. |

## Ekip tarafından doğrulanacaklar

- [ ] BR numaralarının SRS'teki tanımlarla birebir eşleştiği kontrol edilecek
- [ ] Kurumsal e-posta deseni (`*maltepe.edu.tr`) BR-18 ile karşılaştırılacak
