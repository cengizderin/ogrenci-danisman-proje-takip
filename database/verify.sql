-- =====================================================================
-- Doğrulama sorguları — Jira: AEBCD-145 / AEBCD-147
-- Her test kendi SAVEPOINT'inde çalışır; beklenen hata gelmezse betik başarısız olur.
-- Çalıştırma: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/verify.sql
-- =====================================================================

\echo '--- Tablo sayısı (beklenen 12) ---'
SELECT count(*) AS tablo_sayisi FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE';

\echo '--- Kayıt sayıları ---'
SELECT 'users' t, count(*) FROM users UNION ALL
SELECT 'project_groups', count(*) FROM project_groups UNION ALL
SELECT 'group_members', count(*) FROM group_members UNION ALL
SELECT 'tasks', count(*) FROM tasks UNION ALL
SELECT 'project_submissions', count(*) FROM project_submissions UNION ALL
SELECT 'feedbacks', count(*) FROM feedbacks UNION ALL
SELECT 'audit_logs', count(*) FROM audit_logs;

CREATE OR REPLACE FUNCTION pg_temp.expect_fail(p_name TEXT, p_sql TEXT) RETURNS TEXT AS $$
BEGIN
    BEGIN
        EXECUTE p_sql;
    EXCEPTION WHEN OTHERS THEN
        RETURN 'GEÇTİ  ' || p_name || '  -> ' || SQLERRM;
    END;
    RAISE EXCEPTION 'KALDI  % (hata bekleniyordu ama işlem başarılı oldu)', p_name;
END $$ LANGUAGE plpgsql;

\echo '--- İş kuralı testleri (hepsi reddedilmeli) ---'
SELECT pg_temp.expect_fail('BR-01 3. üye eklenemez',
  $q$INSERT INTO group_members(group_id, student_id) VALUES (1, 6)$q$);
SELECT pg_temp.expect_fail('BR-02 öğrenci ikinci gruba giremez',
  $q$INSERT INTO group_members(group_id, student_id) VALUES (2, 4)$q$);
SELECT pg_temp.expect_fail('BR-03 lider danışman olamaz',
  $q$INSERT INTO project_groups(leader_id) VALUES (1)$q$);
SELECT pg_temp.expect_fail('BR-05 30 dk altı slot',
  $q$INSERT INTO availability_slots(advisor_id, start_time, end_time) VALUES (2, now()+interval '3 day', now()+interval '3 day 10 minutes')$q$);
SELECT pg_temp.expect_fail('BR-05 geçmiş slot',
  $q$INSERT INTO availability_slots(advisor_id, start_time, end_time) VALUES (2, now()-interval '1 day', now()-interval '1 day'+interval '1 hour')$q$);
SELECT pg_temp.expect_fail('Slot çakışması',
  $q$INSERT INTO availability_slots(advisor_id, start_time, end_time) SELECT 1, start_time + interval '10 minutes', end_time + interval '30 minutes' FROM availability_slots WHERE id = 1$q$);
SELECT pg_temp.expect_fail('BR-08 gerekçesiz red',
  $q$UPDATE meetings SET status='REDDEDILDI' WHERE id = 2$q$);
SELECT pg_temp.expect_fail('BR-10 boş görev başlığı',
  $q$INSERT INTO tasks(group_id, advisor_id, title, due_date) VALUES (1, 1, '  ', now())$q$);
SELECT pg_temp.expect_fail('BR-12 boş teslim açıklaması',
  $q$INSERT INTO project_submissions(task_id, description, submitted_by) VALUES (3, '', 5)$q$);
SELECT pg_temp.expect_fail('BR-13 açıklamasız düzeltme isteği',
  $q$INSERT INTO feedbacks(submission_id, advisor_id, decision) VALUES (2, 1, 'REVISION_REQUESTED')$q$);
SELECT pg_temp.expect_fail('BR-14 onaylı teslim değiştirilemez',
  $q$UPDATE project_submissions SET description='değişti' WHERE id = 3$q$);
SELECT pg_temp.expect_fail('BR-15 aynı teslim no tekrar edemez',
  $q$INSERT INTO project_submissions(task_id, submission_no, description, submitted_by) VALUES (1, 1, 'x', 3)$q$);
SELECT pg_temp.expect_fail('BR-16 başka grubun öğrencisi teslim yapamaz',
  $q$INSERT INTO project_submissions(task_id, description, submitted_by) VALUES (1, 'x', 5)$q$);
SELECT pg_temp.expect_fail('BR-18 kurumsal olmayan e-posta',
  $q$INSERT INTO users(email, password_hash, full_name, role) VALUES ('x@gmail.com', 'h', 'X', 'STUDENT')$q$);

\echo '--- Tetikleyici sonuçları ---'
SELECT task_id, submission_no, is_late, description FROM project_submissions ORDER BY id;
SELECT id, title, status FROM tasks ORDER BY id;
SELECT entity_type, entity_id, old_status, new_status FROM audit_logs ORDER BY id;
SELECT email, left(password_hash, 7) AS bcrypt_prefix FROM users ORDER BY id LIMIT 2;
