-- =====================================================================
-- Test verisi (seed) — Jira: AEBCD-146
-- 2 danışman, 4 öğrenci, 2 grup, örnek slot/görüşme, görev ve teslimler
-- Tüm kullanıcıların şifresi: Test1234!  (bcrypt — pgcrypto crypt/gen_salt('bf'))
-- Çalıştırma: psql "$DATABASE_URL" -f database/seed.sql
-- =====================================================================

BEGIN;

INSERT INTO users (id, email, password_hash, full_name, role) VALUES
 (1, 'emre.danisman@maltepe.edu.tr',  crypt('Test1234!', gen_salt('bf', 10)), 'Dr. Emre Danışman',  'ADVISOR'),
 (2, 'ayse.danisman@maltepe.edu.tr',  crypt('Test1234!', gen_salt('bf', 10)), 'Dr. Ayşe Danışman',  'ADVISOR'),
 (3, 'ali.ogrenci@std.maltepe.edu.tr',   crypt('Test1234!', gen_salt('bf', 10)), 'Ali Öğrenci',   'STUDENT'),
 (4, 'zeynep.ogrenci@std.maltepe.edu.tr',crypt('Test1234!', gen_salt('bf', 10)), 'Zeynep Öğrenci','STUDENT'),
 (5, 'mehmet.ogrenci@std.maltepe.edu.tr',crypt('Test1234!', gen_salt('bf', 10)), 'Mehmet Öğrenci','STUDENT'),
 (6, 'elif.ogrenci@std.maltepe.edu.tr',  crypt('Test1234!', gen_salt('bf', 10)), 'Elif Öğrenci',  'STUDENT');
SELECT setval('users_id_seq', (SELECT max(id) FROM users));

INSERT INTO project_groups (id, leader_id, advisor_id) VALUES
 (1, 3, 1),
 (2, 5, 2);
SELECT setval('project_groups_id_seq', (SELECT max(id) FROM project_groups));

INSERT INTO group_members (group_id, student_id) VALUES
 (1, 3), (1, 4),
 (2, 5);

INSERT INTO group_invitations (group_id, invited_email, token, status) VALUES
 (1, 'zeynep.ogrenci@std.maltepe.edu.tr', 'inv-tok-0001', 'ACCEPTED'),
 (2, 'elif.ogrenci@std.maltepe.edu.tr',   'inv-tok-0002', 'PENDING');

INSERT INTO projects (group_id, title, topic, description) VALUES
 (1, 'Akıllı Kampüs Otopark Sistemi', 'IoT', 'Sensörlerle boş park yeri takibi'),
 (2, 'Ders Programı Optimizasyonu',   'Optimizasyon', 'Genetik algoritma ile ders programı oluşturma');

-- Slotlar her zaman gelecekte kalsın diye now()'a göre oluşturulur (BR-05)
INSERT INTO availability_slots (id, advisor_id, start_time, end_time, status) VALUES
 (1, 1, date_trunc('hour', now()) + INTERVAL '1 day',                       date_trunc('hour', now()) + INTERVAL '1 day 30 minutes', 'DOLU'),
 (2, 1, date_trunc('hour', now()) + INTERVAL '1 day 1 hour',                date_trunc('hour', now()) + INTERVAL '1 day 1 hour 30 minutes', 'BEKLEMEDE'),
 (3, 2, date_trunc('hour', now()) + INTERVAL '2 days',                      date_trunc('hour', now()) + INTERVAL '2 days 45 minutes', 'MUSAIT');
SELECT setval('availability_slots_id_seq', (SELECT max(id) FROM availability_slots));

INSERT INTO meetings (slot_id, group_id, requested_by, topic, status) VALUES
 (1, 1, 3, 'Gereksinim dokümanı değerlendirmesi', 'ONAYLANDI'),
 (2, 1, 4, 'ERD geri bildirimi',                  'BEKLEMEDE');

INSERT INTO tasks (id, group_id, advisor_id, title, description, due_date) VALUES
 (1, 1, 1, 'SRS dokümanı',      'Gereksinim dokümanını hazırlayınız', now() + INTERVAL '7 days'),
 (2, 1, 1, 'ER diyagramı',      'ERD ve tablo listesini teslim ediniz', now() - INTERVAL '1 day'),
 (3, 2, 2, 'Literatür taraması','En az 5 kaynak',                     now() + INTERVAL '10 days');
SELECT setval('tasks_id_seq', (SELECT max(id) FROM tasks));

-- submission_no ve is_late tetikleyici ile hesaplanır (BR-15, BR-11)
INSERT INTO project_submissions (task_id, description, submitted_by) VALUES
 (1, 'SRS v1 teslim edildi', 3),
 (2, 'ERD v1 (geç teslim)', 4);

INSERT INTO feedbacks (submission_id, advisor_id, decision, comment) VALUES
 (1, 1, 'REVISION_REQUESTED', 'NFR bölümü eksik, düzeltiniz.');

INSERT INTO project_submissions (task_id, description, submitted_by) VALUES
 (1, 'SRS v2 — NFR bölümü eklendi', 3);

INSERT INTO feedbacks (submission_id, advisor_id, decision, comment) VALUES
 (3, 1, 'APPROVED', 'Onaylandı.');

INSERT INTO notifications (user_id, type, message) VALUES
 (3, 'FEEDBACK', 'SRS dokümanı teslimin onaylandı.'),
 (1, 'MEETING_REQUEST', 'Grup 1 yeni görüşme talebi oluşturdu.');

COMMIT;
