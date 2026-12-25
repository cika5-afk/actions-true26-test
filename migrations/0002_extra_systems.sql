-- ระบบที่ Actions เดิมเพิ่ม ธ.ค. 2569 (ภารกิจครูพิเศษ ห้องสะอาด คุณลักษณะ 8 ประการ เยี่ยมบ้าน ยกเลิกคะแนนเป็น 0)
-- ตรงกับ UPGRADE_SQL ใน src/extra.js (ฐานที่ติดตั้งจากหน้า Cloudflare อัปเกรดเองตอนเปิดหน้า)
CREATE TABLE IF NOT EXISTS clean_checks (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER NOT NULL, on_date TEXT NOT NULL, classroom_id INTEGER NOT NULL, slot INTEGER NOT NULL, half TEXT NOT NULL CHECK (half IN ('am','pm')), teacher_id INTEGER NOT NULL, level INTEGER NOT NULL CHECK (level BETWEEN 0 AND 2), present_count INTEGER, paid INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (classroom_id, on_date, slot));
CREATE INDEX IF NOT EXISTS idx_clean_checks_room ON clean_checks(classroom_id, on_date);
CREATE TABLE IF NOT EXISTS clean_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER NOT NULL, on_date TEXT NOT NULL, classroom_id INTEGER NOT NULL, half TEXT NOT NULL, student_id INTEGER NOT NULL, teacher_id INTEGER, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (classroom_id, on_date, half));
CREATE TABLE IF NOT EXISTS clean_weeks (week TEXT PRIMARY KEY, classroom_id INTEGER, pct REAL, checks INTEGER, very INTEGER, students INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS quest_awards (week TEXT NOT NULL, teacher_id INTEGER NOT NULL, student_id INTEGER NOT NULL, log_id INTEGER, points INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (week, teacher_id, student_id));
CREATE TABLE IF NOT EXISTS trait_evals (term_id INTEGER NOT NULL, student_id INTEGER NOT NULL, scores TEXT NOT NULL, levels TEXT NOT NULL, overall INTEGER NOT NULL, suggested TEXT, prev TEXT, round INTEGER NOT NULL DEFAULT 1, saved_by INTEGER, saved_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (term_id, student_id));
CREATE TABLE IF NOT EXISTS home_places (student_id INTEGER PRIMARY KEY, lat REAL NOT NULL, lng REAL NOT NULL, note TEXT, consent INTEGER NOT NULL DEFAULT 0, set_by INTEGER, set_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS home_visits (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER NOT NULL, student_id INTEGER NOT NULL, visited_on TEXT NOT NULL, visited_by INTEGER NOT NULL, lat REAL, lng REAL, note TEXT, photo_key TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_home_visits_student ON home_visits(student_id);
ALTER TABLE good_logs ADD COLUMN orig_points INTEGER;
ALTER TABLE good_logs ADD COLUMN zero_note TEXT;
ALTER TABLE attendance_marks ADD COLUMN client_ts INTEGER;
