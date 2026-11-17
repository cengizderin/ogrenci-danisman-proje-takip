-- =====================================================================
-- Öğrenci–Danışman Görüşme ve Proje Takip Sistemi
-- Veritabanı şema betiği (DDL) — PostgreSQL 14+
-- Kaynak: AEBCD-85 ERD (05_erd.png) | Jira: AEBCD-143 / AEBCD-144 / AEBCD-145
-- Çalıştırma: psql "$DATABASE_URL" -f database/schema.sql
-- =====================================================================

BEGIN;

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

CREATE EXTENSION IF NOT EXISTS pgcrypto;    -- bcrypt (NFR-01) için seed'de kullanılır
CREATE EXTENSION IF NOT EXISTS btree_gist;  -- slot çakışması exclusion constraint'i için

-- ---------------------------------------------------------------------
-- ENUM tipleri
-- ---------------------------------------------------------------------
CREATE TYPE user_role          AS ENUM ('STUDENT', 'ADVISOR');
CREATE TYPE group_status       AS ENUM ('ACTIVE', 'PASSIVE');
CREATE TYPE invitation_status  AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');
CREATE TYPE slot_status        AS ENUM ('MUSAIT', 'BEKLEMEDE', 'DOLU');
CREATE TYPE meeting_status     AS ENUM ('BEKLEMEDE', 'ONAYLANDI', 'REDDEDILDI', 'IPTAL', 'TAMAMLANDI');
CREATE TYPE task_status        AS ENUM ('YAPILACAK', 'TESLIM_EDILDI', 'DUZELTME_BEKLIYOR', 'TAMAMLANDI');
CREATE TYPE feedback_decision  AS ENUM ('APPROVED', 'REVISION_REQUESTED');

-- ---------------------------------------------------------------------
-- USERS
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id                  SERIAL PRIMARY KEY,
    email               VARCHAR(255) NOT NULL UNIQUE,
    password_hash       VARCHAR(255) NOT NULL,             -- bcrypt (NFR-01)
    full_name           VARCHAR(150) NOT NULL,
    role                user_role    NOT NULL,
    failed_login_count  INT          NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
    locked_until        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- BR-18: yalnızca kurumsal e-posta
    CONSTRAINT chk_users_kurumsal_eposta CHECK (email ~* '^[^@\s]+@([a-z0-9-]+\.)*maltepe\.edu\.tr$')
);

-- ---------------------------------------------------------------------
-- PROJECT_GROUPS
-- ---------------------------------------------------------------------
CREATE TABLE project_groups (
    id          SERIAL PRIMARY KEY,
    leader_id   INT          NOT NULL REFERENCES users(id) ON DELETE RESTRICT,   -- BR-03
    advisor_id  INT          REFERENCES users(id) ON DELETE SET NULL,           -- BR-04: null olabilir
    status      group_status NOT NULL DEFAULT 'ACTIVE',
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_project_groups_advisor ON project_groups(advisor_id);

-- ---------------------------------------------------------------------
-- GROUP_MEMBERS  (BR-01: en fazla 2 kişi, BR-02: öğrenci tek aktif grupta)
-- ---------------------------------------------------------------------
CREATE TABLE group_members (
    group_id    INT         NOT NULL REFERENCES project_groups(id) ON DELETE CASCADE,
    student_id  INT         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, student_id),
    CONSTRAINT uq_group_members_student UNIQUE (student_id)                     -- BR-02
);

-- ---------------------------------------------------------------------
-- GROUP_INVITATIONS
-- ---------------------------------------------------------------------
CREATE TABLE group_invitations (
    id             SERIAL PRIMARY KEY,
    group_id       INT               NOT NULL REFERENCES project_groups(id) ON DELETE CASCADE,
    invited_email  VARCHAR(255)      NOT NULL,
    token          VARCHAR(64)       NOT NULL UNIQUE,
    status         invitation_status NOT NULL DEFAULT 'PENDING',
    created_at     TIMESTAMPTZ       NOT NULL DEFAULT now()
);
-- Aynı gruba aynı kişiye birden fazla bekleyen davet olamaz
CREATE UNIQUE INDEX uq_invitation_pending ON group_invitations(group_id, lower(invited_email))
    WHERE status = 'PENDING';

-- ---------------------------------------------------------------------
-- PROJECTS  (her grubun tek projesi)
-- ---------------------------------------------------------------------
CREATE TABLE projects (
    id           SERIAL PRIMARY KEY,
    group_id     INT          NOT NULL UNIQUE REFERENCES project_groups(id) ON DELETE CASCADE,
    title        VARCHAR(200) NOT NULL CHECK (length(trim(title)) > 0),
    topic        VARCHAR(200),
    description  TEXT,
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- AVAILABILITY_SLOTS  (BR-05: ≥30 dk, geçmiş olamaz; çakışma yok)
-- ---------------------------------------------------------------------
CREATE TABLE availability_slots (
    id          SERIAL PRIMARY KEY,
    advisor_id  INT         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_time  TIMESTAMPTZ NOT NULL,
    end_time    TIMESTAMPTZ NOT NULL,
    status      slot_status NOT NULL DEFAULT 'MUSAIT',
    CONSTRAINT chk_slot_min_30dk CHECK (end_time >= start_time + INTERVAL '30 minutes'),
    -- Aynı danışmanın slotları zaman olarak çakışamaz
    CONSTRAINT ex_slot_cakisma EXCLUDE USING gist (
        advisor_id WITH =,
        tstzrange(start_time, end_time, '[)') WITH &&
    )
);

-- ---------------------------------------------------------------------
-- MEETINGS
-- ---------------------------------------------------------------------
CREATE TABLE meetings (
    id                SERIAL PRIMARY KEY,
    slot_id           INT            NOT NULL REFERENCES availability_slots(id) ON DELETE RESTRICT,
    group_id          INT            NOT NULL REFERENCES project_groups(id) ON DELETE CASCADE,
    requested_by      INT            NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    topic             VARCHAR(200),
    status            meeting_status NOT NULL DEFAULT 'BEKLEMEDE',
    rejection_reason  TEXT,
    cancel_reason     TEXT,
    meeting_note      TEXT,
    created_at        TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ    NOT NULL DEFAULT now(),
    -- BR-08: reddedilen talep için gerekçe zorunlu
    CONSTRAINT chk_meeting_red_gerekce CHECK (
        status <> 'REDDEDILDI' OR (rejection_reason IS NOT NULL AND length(trim(rejection_reason)) > 0)
    ),
    CONSTRAINT chk_meeting_iptal_gerekce CHECK (
        status <> 'IPTAL' OR (cancel_reason IS NOT NULL AND length(trim(cancel_reason)) > 0)
    )
);
-- Bir slot için aynı anda yalnızca bir aktif (bekleyen/onaylı) görüşme olabilir
CREATE UNIQUE INDEX uq_meeting_aktif_slot ON meetings(slot_id)
    WHERE status IN ('BEKLEMEDE', 'ONAYLANDI');
CREATE INDEX idx_meetings_group ON meetings(group_id);

-- ---------------------------------------------------------------------
-- TASKS  (BR-10: başlık zorunlu)
-- ---------------------------------------------------------------------
CREATE TABLE tasks (
    id           SERIAL PRIMARY KEY,
    group_id     INT          NOT NULL REFERENCES project_groups(id) ON DELETE CASCADE,
    advisor_id   INT          NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title        VARCHAR(200) NOT NULL CHECK (length(trim(title)) > 0),
    description  TEXT,
    due_date     TIMESTAMPTZ  NOT NULL,
    status       task_status  NOT NULL DEFAULT 'YAPILACAK',
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_tasks_group ON tasks(group_id);

-- ---------------------------------------------------------------------
-- PROJECT_SUBMISSIONS  (BR-11 geç teslim, BR-12 açıklama, BR-15 teslim no, BR-16 teslim eden)
-- ---------------------------------------------------------------------
CREATE TABLE project_submissions (
    id             SERIAL PRIMARY KEY,
    task_id        INT           NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    submission_no  INT           NOT NULL CHECK (submission_no >= 1),
    description    VARCHAR(2000) NOT NULL CHECK (length(trim(description)) > 0),   -- BR-12
    submitted_by   INT           NOT NULL REFERENCES users(id) ON DELETE RESTRICT,  -- BR-16
    submitted_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
    is_late        BOOLEAN       NOT NULL DEFAULT false,                            -- BR-11
    CONSTRAINT uq_submission_no UNIQUE (task_id, submission_no)                     -- BR-15
);

-- ---------------------------------------------------------------------
-- FEEDBACKS  (BR-13: düzeltme isteğinde açıklama zorunlu)
-- ---------------------------------------------------------------------
CREATE TABLE feedbacks (
    id             SERIAL PRIMARY KEY,
    submission_id  INT               NOT NULL UNIQUE REFERENCES project_submissions(id) ON DELETE CASCADE,
    advisor_id     INT               NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    decision       feedback_decision NOT NULL,
    comment        TEXT,
    created_at     TIMESTAMPTZ       NOT NULL DEFAULT now(),
    CONSTRAINT chk_feedback_duzeltme_aciklama CHECK (
        decision <> 'REVISION_REQUESTED' OR (comment IS NOT NULL AND length(trim(comment)) > 0)
    )
);

-- ---------------------------------------------------------------------
-- NOTIFICATIONS
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
    id          SERIAL PRIMARY KEY,
    user_id     INT          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        VARCHAR(50)  NOT NULL,
    message     TEXT         NOT NULL,
    is_read     BOOLEAN      NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user_unread ON notifications(user_id) WHERE is_read = false;

-- ---------------------------------------------------------------------
-- AUDIT_LOGS  (NFR-07: durum değişiklikleri kayıt altına alınır)
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
    id           SERIAL PRIMARY KEY,
    user_id      INT          REFERENCES users(id) ON DELETE SET NULL,
    entity_type  VARCHAR(50)  NOT NULL,
    entity_id    INT          NOT NULL,
    action       VARCHAR(50)  NOT NULL,
    old_status   VARCHAR(50),
    new_status   VARCHAR(50),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);

-- =====================================================================
-- TETİKLEYİCİLER (CHECK ile ifade edilemeyen iş kuralları)
-- =====================================================================

-- Rol doğrulama yardımcı fonksiyonu
CREATE FUNCTION fn_assert_role(p_user INT, p_role user_role, p_msg TEXT) RETURNS void AS $$
BEGIN
    IF p_user IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = p_user AND role = p_role) THEN
        RAISE EXCEPTION '%', p_msg USING ERRCODE = 'check_violation';
    END IF;
END $$ LANGUAGE plpgsql;

-- project_groups: lider öğrenci, danışman ADVISOR olmalı
CREATE FUNCTION trg_project_groups_roles() RETURNS trigger AS $$
BEGIN
    PERFORM fn_assert_role(NEW.leader_id,  'STUDENT', 'BR-03: Grup lideri öğrenci olmalıdır');
    PERFORM fn_assert_role(NEW.advisor_id, 'ADVISOR', 'BR-04: Grup danışmanı ADVISOR rolünde olmalıdır');
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_project_groups_roles BEFORE INSERT OR UPDATE ON project_groups
    FOR EACH ROW EXECUTE FUNCTION trg_project_groups_roles();

-- group_members: üye öğrenci olmalı + BR-01 (en fazla 2 kişi)
CREATE FUNCTION trg_group_members_limit() RETURNS trigger AS $$
BEGIN
    PERFORM fn_assert_role(NEW.student_id, 'STUDENT', 'Grup üyesi öğrenci olmalıdır');
    -- Eşzamanlı eklemelerde sınırın aşılmaması için grup satırı kilitlenir
    PERFORM 1 FROM project_groups WHERE id = NEW.group_id FOR UPDATE;
    IF (SELECT count(*) FROM group_members WHERE group_id = NEW.group_id) >= 2 THEN
        RAISE EXCEPTION 'BR-01: Bir grupta en fazla 2 öğrenci bulunabilir' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_group_members_limit BEFORE INSERT ON group_members
    FOR EACH ROW EXECUTE FUNCTION trg_group_members_limit();

-- availability_slots: danışman rolü + BR-05 (geçmiş zamana slot açılamaz)
CREATE FUNCTION trg_slots_check() RETURNS trigger AS $$
BEGIN
    PERFORM fn_assert_role(NEW.advisor_id, 'ADVISOR', 'Slotu yalnızca danışman tanımlayabilir');
    IF TG_OP = 'INSERT' AND NEW.start_time < now() THEN
        RAISE EXCEPTION 'BR-05: Geçmiş bir zamana görüşme slotu tanımlanamaz' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_slots_check BEFORE INSERT OR UPDATE ON availability_slots
    FOR EACH ROW EXECUTE FUNCTION trg_slots_check();

-- tasks: atayan danışman olmalı
CREATE FUNCTION trg_tasks_roles() RETURNS trigger AS $$
BEGIN
    PERFORM fn_assert_role(NEW.advisor_id, 'ADVISOR', 'Görevi yalnızca danışman atayabilir');
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_tasks_roles BEFORE INSERT OR UPDATE ON tasks
    FOR EACH ROW EXECUTE FUNCTION trg_tasks_roles();

-- project_submissions: BR-15 sıra no otomatik, BR-11 geç teslim, BR-16 teslim eden grup üyesi
CREATE FUNCTION trg_submissions_before() RETURNS trigger AS $$
DECLARE
    v_due   TIMESTAMPTZ;
    v_group INT;
BEGIN
    SELECT due_date, group_id INTO v_due, v_group FROM tasks WHERE id = NEW.task_id FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = v_group AND student_id = NEW.submitted_by) THEN
        RAISE EXCEPTION 'BR-16: Teslimi yalnızca görevin ait olduğu grubun üyesi yapabilir' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.submission_no IS NULL THEN
        SELECT COALESCE(max(submission_no), 0) + 1 INTO NEW.submission_no
          FROM project_submissions WHERE task_id = NEW.task_id;
    END IF;
    NEW.is_late := NEW.submitted_at > v_due;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_submissions_before BEFORE INSERT ON project_submissions
    FOR EACH ROW EXECUTE FUNCTION trg_submissions_before();

-- BR-14: Onaylanmış (APPROVED) bir teslim değiştirilemez / silinemez
CREATE FUNCTION trg_submissions_locked() RETURNS trigger AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM feedbacks WHERE submission_id = OLD.id AND decision = 'APPROVED') THEN
        RAISE EXCEPTION 'BR-14: Onaylanmış teslim değiştirilemez' USING ERRCODE = 'check_violation';
    END IF;
    RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_submissions_locked BEFORE UPDATE OR DELETE ON project_submissions
    FOR EACH ROW EXECUTE FUNCTION trg_submissions_locked();

-- feedbacks: danışman rolü + görev durumunu güncelle
CREATE FUNCTION trg_feedbacks_after() RETURNS trigger AS $$
BEGIN
    UPDATE tasks t
       SET status = CASE NEW.decision WHEN 'APPROVED' THEN 'TAMAMLANDI'::task_status
                                      ELSE 'DUZELTME_BEKLIYOR'::task_status END
      FROM project_submissions s
     WHERE s.id = NEW.submission_id AND t.id = s.task_id;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE FUNCTION trg_feedbacks_before() RETURNS trigger AS $$
BEGIN
    PERFORM fn_assert_role(NEW.advisor_id, 'ADVISOR', 'Geri bildirimi yalnızca danışman verebilir');
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_feedbacks_before BEFORE INSERT OR UPDATE ON feedbacks
    FOR EACH ROW EXECUTE FUNCTION trg_feedbacks_before();
CREATE TRIGGER t_feedbacks_after AFTER INSERT ON feedbacks
    FOR EACH ROW EXECUTE FUNCTION trg_feedbacks_after();

-- Teslim yapılınca görev TESLIM_EDILDI olur
CREATE FUNCTION trg_submissions_after() RETURNS trigger AS $$
BEGIN
    UPDATE tasks SET status = 'TESLIM_EDILDI' WHERE id = NEW.task_id;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_submissions_after AFTER INSERT ON project_submissions
    FOR EACH ROW EXECUTE FUNCTION trg_submissions_after();

-- NFR-07: Görüşme ve görev durum değişikliklerini audit_logs'a yaz
CREATE FUNCTION trg_audit_status() RETURNS trigger AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO audit_logs(user_id, entity_type, entity_id, action, old_status, new_status)
        VALUES (NULLIF(current_setting('app.user_id', true), '')::INT,
                TG_TABLE_NAME, NEW.id, 'STATUS_CHANGE', OLD.status::TEXT, NEW.status::TEXT);
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_audit_meetings AFTER UPDATE ON meetings
    FOR EACH ROW EXECUTE FUNCTION trg_audit_status();
CREATE TRIGGER t_audit_tasks AFTER UPDATE ON tasks
    FOR EACH ROW EXECUTE FUNCTION trg_audit_status();

-- updated_at otomatik
CREATE FUNCTION trg_touch_updated_at() RETURNS trigger AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER t_meetings_touch BEFORE UPDATE ON meetings
    FOR EACH ROW EXECUTE FUNCTION trg_touch_updated_at();
CREATE TRIGGER t_projects_touch BEFORE UPDATE ON projects
    FOR EACH ROW EXECUTE FUNCTION trg_touch_updated_at();

COMMIT;
