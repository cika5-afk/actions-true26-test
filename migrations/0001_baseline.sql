-- ActionsTrue26 รุ่น 0.6 — โครงฐานข้อมูลชุดเดียว (หนึ่งโรงเรียน หนึ่งฐาน D1)
-- รวมจาก migration 0001–0013 ของรุ่น 0.5.5 และยุบตารางที่ซ้ำ/ไม่ได้ใช้ (83 → 60 ตาราง)
-- กติกา: ตั้งแต่รุ่นนี้ไป เพิ่มไฟล์ใหม่ใน migrations/ เท่านั้น ห้ามแก้ไฟล์ที่ออกไปแล้ว
--        ห้ามลบหรือเปลี่ยนชื่อคอลัมน์ในรุ่นเดียวกับที่โค้ดเลิกใช้
-- วันที่เก็บเป็น TEXT แบบ ISO (YYYY-MM-DD) เวลาเป็น datetime('now') แบบ UTC แสดงเป็น พ.ศ. ที่หน้าจอ

-- =====================================================================================
-- ระบบ
-- =====================================================================================
-- ค่าตั้งทุกชนิดอยู่ที่เดียว (แทน app_meta, site_kv, rule_sets เดิม)
--   meta.*            ข้อมูลการติดตั้ง (ขั้นตั้งค่า รุ่นที่ติดตั้ง แคชรุ่นใหม่)
--   site.*            ค่าตั้งหน้าเว็บไซต์โรงเรียน
--   rules.<เทอม>.<ชนิด> กติกาความดี/สาย/กักแถวต่อภาคเรียน
--   อื่น ๆ            ค่าตั้งโรงเรียน (school, website, heart, backup ...)
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,          -- JSON
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by INTEGER
);
CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL DEFAULT (datetime('now')),
  user_id    INTEGER,
  action     TEXT NOT NULL,          -- เช่น settings.update, attendance.mark
  entity     TEXT,
  entity_id  TEXT,
  before     TEXT,                   -- JSON
  after      TEXT                    -- JSON
);
CREATE TABLE error_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      TEXT NOT NULL DEFAULT (datetime('now')),
  route   TEXT,
  message TEXT                       -- ห้ามมีข้อมูลนักเรียน (ตัดก่อนบันทึก)
);
-- กันส่งซ้ำ (เช็คชื่อออฟไลน์ ให้ความดีแบบกลุ่ม)
CREATE TABLE applied_ops (
  op_id      TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- ไฟล์ทุกชนิดเก็บใน R2 ฐานเก็บแค่ key
CREATE TABLE files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  r2_key TEXT NOT NULL UNIQUE, filename TEXT NOT NULL, mime TEXT, size INTEGER,
  entity TEXT NOT NULL, entity_id TEXT NOT NULL,
  uploaded_by INTEGER REFERENCES users(id),
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT,
  entity     TEXT, entity_id TEXT,
  from_user  INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  read_at    TEXT
);

-- =====================================================================================
-- ผู้ใช้ เข้าระบบ สิทธิ์
-- =====================================================================================
CREATE TABLE users (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  kind         TEXT NOT NULL CHECK (kind IN ('staff','student','guardian')),
  display_name TEXT NOT NULL,
  email        TEXT UNIQUE COLLATE NOCASE,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','invited','disabled')),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE auth_identities (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  provider    TEXT NOT NULL CHECK (provider IN ('password','google','line','microsoft')),
  subject     TEXT NOT NULL,         -- password: email/รหัส, google: sub
  secret      TEXT,                  -- password: pbkdf2$iter$salt$hash
  must_change INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (provider, subject)
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,       -- เก็บเฉพาะ hash ของ token
  user_id    INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE TABLE invites (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
CREATE TABLE login_attempts (
  key TEXT NOT NULL,                 -- email หรือ ip
  at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE roles (
  key   TEXT PRIMARY KEY,
  label TEXT NOT NULL
);
-- ขอบเขตของหัวหน้ากลุ่มสาระ = กลุ่มสาระใน staff_profiles.group_code (ไม่ต้องมีตารางขอบเขตแยก)
CREATE TABLE user_roles (
  user_id    INTEGER NOT NULL REFERENCES users(id),
  role_key   TEXT NOT NULL REFERENCES roles(key),
  PRIMARY KEY (user_id, role_key)
);

-- =====================================================================================
-- บุคลากร (รวมข้อมูลงานบุคคลไว้ในแถวเดียวกับโปรไฟล์ แทน staff_hr)
-- =====================================================================================
CREATE TABLE subject_groups (
  code       TEXT PRIMARY KEY,
  label      TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  flag_day   INTEGER CHECK (flag_day BETWEEN 1 AND 5)   -- วันเวรหน้าเสาธง (1 = จันทร์)
);
CREATE TABLE staff_profiles (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id),
  staff_code    TEXT UNIQUE COLLATE NOCASE,
  position      TEXT,                -- ตำแหน่ง (ผู้อำนวยการ รองผู้อำนวยการ ครู ...)
  group_code    TEXT REFERENCES subject_groups(code),
  phone         TEXT,
  photo_url     TEXT,
  site_order    INTEGER,             -- ลำดับบนหน้าเว็บโรงเรียน
  employment    TEXT,                -- ข้าราชการครู/พนักงานราชการ/ครูอัตราจ้าง ...
  academic_rank TEXT,                -- วิทยฐานะ
  position_no   TEXT,
  qualification TEXT,
  major         TEXT,
  division      TEXT,                -- ฝ่าย/กลุ่มงาน
  hr_status     TEXT NOT NULL DEFAULT 'active' CHECK (hr_status IN ('active','moved','retired','left','died')),
  hr_effective_on TEXT,              -- มีผลวันที่ (ย้าย/เกษียณ/ลาออก)
  hr_updated_by INTEGER REFERENCES users(id),
  hr_updated_at TEXT
);

-- =====================================================================================
-- ปฏิทิน
-- =====================================================================================
CREATE TABLE academic_terms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  year_be     INTEGER NOT NULL,      -- ปีการศึกษา พ.ศ.
  term_no     INTEGER NOT NULL CHECK (term_no IN (1,2,3)),
  starts_on   TEXT NOT NULL,         -- YYYY-MM-DD
  ends_on     TEXT NOT NULL,
  is_current  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (year_be, term_no)
);
CREATE TABLE holidays (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id    INTEGER NOT NULL REFERENCES academic_terms(id),
  on_date    TEXT NOT NULL,
  ends_on    TEXT,
  label      TEXT NOT NULL,
  scope_kind TEXT NOT NULL DEFAULT 'all' CHECK (scope_kind IN ('all','grade','classroom')),
  scope_ref  TEXT,
  source     TEXT,
  UNIQUE (term_id, on_date)
);
CREATE TABLE period_slots (
  term_id  INTEGER NOT NULL REFERENCES academic_terms(id),
  slot     INTEGER NOT NULL CHECK (slot BETWEEN 0 AND 12), -- 0 = เข้าแถว
  label    TEXT NOT NULL,
  starts   TEXT NOT NULL,            -- HH:MM
  ends     TEXT NOT NULL,
  PRIMARY KEY (term_id, slot)
);

-- =====================================================================================
-- ชั้นเรียน นักเรียน ทะเบียน
-- =====================================================================================
CREATE TABLE grade_levels (
  code       TEXT PRIMARY KEY,       -- เช่น P1, M4, K2
  label      TEXT NOT NULL,          -- เช่น ป.1, ม.4
  stage      TEXT NOT NULL CHECK (stage IN ('kindergarten','primary','lower_secondary','upper_secondary')),
  sort_order INTEGER NOT NULL
);
CREATE TABLE classrooms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id     INTEGER NOT NULL REFERENCES academic_terms(id),
  grade_code  TEXT NOT NULL REFERENCES grade_levels(code),
  room_no     INTEGER NOT NULL,
  label       TEXT NOT NULL,         -- เช่น ม.4/2
  UNIQUE (term_id, grade_code, room_no)
);
CREATE TABLE classroom_teachers (
  classroom_id INTEGER NOT NULL REFERENCES classrooms(id),
  user_id      INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (classroom_id, user_id)
);
CREATE TABLE students (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  student_code     TEXT NOT NULL UNIQUE, -- เลขประจำตัวนักเรียน
  prefix           TEXT,
  first_name       TEXT NOT NULL,
  last_name        TEXT NOT NULL,
  gender           TEXT CHECK (gender IN ('M','F') OR gender IS NULL),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','moved','graduated','left')),
  user_id          INTEGER REFERENCES users(id),
  -- นักเรียนแก้เองได้: ชื่อเล่น รูป คติประจำใจ กิจกรรมเครื่องแบบ เบอร์ อีเมล
  nickname         TEXT,
  photo_url        TEXT,
  motto            TEXT,
  uniform_activity TEXT,
  phone            TEXT,
  email            TEXT,
  -- รูปผ่านการตรวจของครูที่ปรึกษา (ได้ความดี +10 ครั้งเดียว หลังจากนี้แก้รูปเองไม่ได้)
  photo_ok_by      INTEGER REFERENCES users(id),
  photo_ok_at      TEXT
);
CREATE TABLE enrollments (
  student_id   INTEGER NOT NULL REFERENCES students(id),
  term_id      INTEGER NOT NULL REFERENCES academic_terms(id),
  classroom_id INTEGER NOT NULL REFERENCES classrooms(id),
  number       INTEGER,              -- เลขที่
  PRIMARY KEY (student_id, term_id)
);
CREATE TABLE guardians (
  student_id INTEGER NOT NULL REFERENCES students(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  relation   TEXT,
  PRIMARY KEY (student_id, user_id)
);
-- ข้อมูล DMC (อ่อนไหว) แยกตารางเพื่อคุมสิทธิ์: ทะเบียน/ผู้บริหารเห็นทั้งหมด แนะแนวเห็นเลขบัตร 4 ตัวท้าย
-- ครูที่ปรึกษาเห็นเฉพาะห้องตัวเอง ครูอื่นเห็นแค่ตัวเลขรวม
CREATE TABLE student_records (
  student_id  INTEGER PRIMARY KEY REFERENCES students(id),
  birth_date  TEXT,
  data        TEXT NOT NULL,         -- JSON ฟิลด์ DMC (เข้ารหัสด้วย APP_SECRET)
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  imported_by INTEGER REFERENCES users(id)
);
-- บันทึกดูแลช่วยเหลือนักเรียน + เยี่ยมบ้าน (แทน home_visits)
CREATE TABLE student_notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id    INTEGER NOT NULL REFERENCES academic_terms(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  kind       TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note','visit')),
  on_date    TEXT NOT NULL,
  method     TEXT, detail TEXT, result TEXT,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- =====================================================================================
-- เช็คชื่อ (นักเรียน + ครู)
-- =====================================================================================
CREATE TABLE attendance_codes (
  code       INTEGER PRIMARY KEY,
  label      TEXT NOT NULL,
  short      TEXT NOT NULL,
  counts_as  TEXT NOT NULL CHECK (counts_as IN ('present','absent','late','leave')),
  enabled    INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE attendance_sessions (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  classroom_id       INTEGER NOT NULL REFERENCES classrooms(id),
  on_date            TEXT NOT NULL,
  slot               INTEGER NOT NULL,     -- 0 = เข้าแถว, 1-12 = คาบ
  taken_by           INTEGER REFERENCES users(id),
  taken_at           TEXT NOT NULL DEFAULT (datetime('now')),
  timetable_entry_id INTEGER REFERENCES timetable_entries(id),
  substitution_id    INTEGER,
  UNIQUE (classroom_id, on_date, slot)
);
CREATE TABLE attendance_marks (
  session_id   INTEGER NOT NULL REFERENCES attendance_sessions(id),
  student_id   INTEGER NOT NULL REFERENCES students(id),
  code         INTEGER NOT NULL REFERENCES attendance_codes(code),
  note         TEXT,
  marked_by    INTEGER REFERENCES users(id),
  marked_at    TEXT NOT NULL DEFAULT (datetime('now')),
  client_op_id TEXT,
  PRIMARY KEY (session_id, student_id)
);
-- ครูเข้าแถว / มาสาย / ลา / ไปราชการ และปฏิทินผู้บริหารอยู่-ไม่อยู่ (ธุรการลงรายเดือน)
CREATE TABLE staff_attendance (
  term_id     INTEGER REFERENCES academic_terms(id),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  on_date     TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('present','late','absent','leave','official')),
  at_time     TEXT,                  -- HH:MM (มาสาย)
  note        TEXT,
  request_id  INTEGER,               -- requests(id) ใบลา/คำสั่งที่ทำให้เกิดแถวนี้
  recorded_by INTEGER REFERENCES users(id),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, on_date)
);

-- =====================================================================================
-- ตารางสอน สอนแทน
-- =====================================================================================
CREATE TABLE subjects (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id    INTEGER NOT NULL REFERENCES academic_terms(id),
  code       TEXT NOT NULL,          -- รหัสวิชา เช่น ค21102 หรือชื่อกิจกรรม
  name       TEXT NOT NULL,
  grade_code TEXT REFERENCES grade_levels(code),
  periods    INTEGER,                -- คาบ/สัปดาห์ตามหลักสูตร
  UNIQUE (term_id, code)
);
CREATE TABLE timetable_entries (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id      INTEGER NOT NULL REFERENCES academic_terms(id),
  weekday      INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),  -- 1 = จันทร์
  slot         INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 12),
  classroom_id INTEGER NOT NULL REFERENCES classrooms(id),
  subject_id   INTEGER REFERENCES subjects(id),
  teacher_id   INTEGER REFERENCES users(id),
  place        TEXT,                 -- ห้อง/สถานที่ ถ้าไม่ใช่ห้องประจำ
  UNIQUE (term_id, weekday, slot, classroom_id, teacher_id)
);
CREATE TABLE substitutions (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id            INTEGER NOT NULL REFERENCES academic_terms(id),
  on_date            TEXT NOT NULL,
  timetable_entry_id INTEGER NOT NULL REFERENCES timetable_entries(id),
  owner_id           INTEGER NOT NULL REFERENCES users(id),
  substitute_id      INTEGER NOT NULL REFERENCES users(id),
  request_id         INTEGER REFERENCES requests(id),     -- ใบลาที่ทำให้ต้องสอนแทน
  source             TEXT NOT NULL CHECK (source IN ('assigned','self')),
  status             TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','taught','cancelled')),
  assigned_by        INTEGER REFERENCES users(id),
  note               TEXT,
  seen_at            TEXT,
  cancelled_by       INTEGER REFERENCES users(id),
  cancelled_at       TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (owner_id <> substitute_id)
);

-- =====================================================================================
-- คำร้องทุกชนิด: ยื่น → ผ่านขั้นอนุมัติตามชนิด (แทน leave_requests, leave_steps,
-- student_leave_requests, club_moves, staff_orders, staff_order_members)
--   staff_leave   ครูลา/ไปราชการ: หัวหน้ากลุ่มสาระรับทราบ → รอง ผอ. เห็นชอบ → ผอ. อนุมัติ (ข้ามขั้นที่ไม่มีคน)
--   student_leave ใบลานักเรียน: ครูประจำชั้นอนุมัติ → หน้าเช็คชื่อขึ้น "ลา" เอง
--   exit          ขอออกนอกโรงเรียน: ครูประจำชั้นอนุมัติ → ประตูกด ออกแล้ว/กลับแล้ว
--   club_move     ขอย้ายชุมนุม: ครูชุมนุมปลายทาง/งานชุมนุมอนุมัติ
--   flag_booking  จองกิจกรรมหน้าเสาธง: ฝ่ายกิจการนักเรียนอนุมัติ (สูงสุด 2 ต่อวัน)
--   travel        คำสั่งไปราชการ: ผู้บริหารลงนาม → สร้างแถวไปราชการให้ทุกคนในคำสั่ง
-- =====================================================================================
CREATE TABLE requests (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id    INTEGER NOT NULL REFERENCES academic_terms(id),
  kind       TEXT NOT NULL CHECK (kind IN ('staff_leave','student_leave','exit','club_move','flag_booking','travel')),
  user_id    INTEGER REFERENCES users(id),        -- ครูผู้ลา / ผู้จอง / ผู้ออกคำสั่ง
  student_id INTEGER REFERENCES students(id),     -- คำร้องของนักเรียน
  leave_kind TEXT CHECK (leave_kind IN ('personal','sick','official','other') OR leave_kind IS NULL),
  subject    TEXT NOT NULL,                       -- เรื่อง / เหตุผล
  starts_on  TEXT NOT NULL,
  ends_on    TEXT NOT NULL,
  slot_from  INTEGER, slot_to INTEGER,            -- NULL = ทั้งวัน
  ref_id     INTEGER,                             -- club_move: ชุมนุมปลายทาง
  data       TEXT,                                -- JSON ส่วนเฉพาะชนิด (ค่าใช้จ่ายไปราชการ เวลาออก-กลับ ฯลฯ)
  status     TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','acknowledged','endorsed','approved','rejected','cancelled','out','returned')),
  note       TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT,
  CHECK (ends_on >= starts_on)
);
CREATE TABLE request_steps (
  request_id INTEGER NOT NULL REFERENCES requests(id),
  step       TEXT NOT NULL,                       -- acknowledge | endorse | approve | out | returned
  decided_by INTEGER NOT NULL REFERENCES users(id),
  decision   TEXT NOT NULL CHECK (decision IN ('yes','no')),
  comment    TEXT,
  decided_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (request_id, step)
);
-- คนในคำสั่งไปราชการ
CREATE TABLE request_people (
  request_id INTEGER NOT NULL REFERENCES requests(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  duty       TEXT,
  PRIMARY KEY (request_id, user_id)
);

-- =====================================================================================
-- ความดี ประตู วินัย ธนาคารขยะ
-- =====================================================================================
CREATE TABLE good_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  kind           TEXT NOT NULL CHECK (kind IN ('P','N')),   -- P = ความดี, N = หักคะแนน
  label          TEXT NOT NULL,
  points         INTEGER NOT NULL,
  icon           TEXT NOT NULL DEFAULT 'star',
  needs_approval INTEGER NOT NULL DEFAULT 0,
  enabled        INTEGER NOT NULL DEFAULT 1,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  legacy_code    TEXT,
  category       TEXT NOT NULL DEFAULT 'general'
    CHECK (category IN ('general','meditation','waste','attendance','dress','photo')),
  points_min     INTEGER,
  points_max     INTEGER
);
CREATE TABLE good_logs (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id          INTEGER NOT NULL REFERENCES academic_terms(id),
  student_id       INTEGER NOT NULL REFERENCES students(id),
  item_id          INTEGER REFERENCES good_items(id),
  label            TEXT NOT NULL,      -- ชื่อรายการ ณ ตอนบันทึก (แก้รายการภายหลังไม่กระทบประวัติ)
  points           INTEGER NOT NULL,
  note             TEXT,
  on_date          TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','pending','void')),
  given_by         INTEGER REFERENCES users(id),
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_by      INTEGER REFERENCES users(id),
  reviewed_at      TEXT,
  source           TEXT NOT NULL DEFAULT 'teacher',   -- teacher | qr | gate | dress | addon | waste | system
  backdate_reason  TEXT,
  evidence_file_id INTEGER
);
CREATE TABLE gate_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id     INTEGER NOT NULL REFERENCES academic_terms(id),
  student_id  INTEGER NOT NULL REFERENCES students(id),
  on_date     TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('late','detention')),
  at_time     TEXT NOT NULL,          -- HH:MM เวลาไทย
  recorded_by INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, on_date, kind)
);
-- เคสสาย/กักแถวซ้ำ (N22): ครบ X ครั้งต่อเดือน ฝ่ายวินัยตรวจก่อนหักคะแนน
CREATE TABLE discipline_cases (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id     INTEGER NOT NULL REFERENCES academic_terms(id),
  student_id  INTEGER NOT NULL REFERENCES students(id),
  month       TEXT NOT NULL,                 -- YYYY-MM
  rule        TEXT NOT NULL DEFAULT 'N22',
  times       INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','dismissed')),
  good_log_id INTEGER REFERENCES good_logs(id),
  note        TEXT,
  decided_by  INTEGER REFERENCES users(id),
  decided_at  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (term_id, student_id, month, rule)
);
-- ส่งกำลังใจ: ครูถึงครู และนักเรียน "ขอบคุณครู"
CREATE TABLE teacher_cheers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  from_user  INTEGER NOT NULL REFERENCES users(id),
  to_user    INTEGER NOT NULL REFERENCES users(id),
  message    TEXT,
  on_date    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (from_user, to_user, on_date),
  CHECK (from_user <> to_user)
);
-- ธนาคารขยะ (ไม่มีเงินเกี่ยวข้อง): ฝากเป็นคะแนนความดี และบันทึกการบริจาค/ส่งมอบให้ผู้รับซื้อ
CREATE TABLE waste_items (
  code            TEXT PRIMARY KEY,
  label           TEXT NOT NULL,
  unit            TEXT NOT NULL,
  points_per_unit REAL NOT NULL,
  enabled         INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE waste_tx (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id      INTEGER NOT NULL REFERENCES academic_terms(id),
  kind         TEXT NOT NULL DEFAULT 'deposit' CHECK (kind IN ('deposit','handover')),
  student_id   INTEGER REFERENCES students(id),      -- deposit เท่านั้น
  receiver     TEXT,                                 -- handover: ผู้รับ
  on_date      TEXT NOT NULL,
  points       INTEGER NOT NULL DEFAULT 0,           -- deposit: คะแนนที่จะได้
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected')),
  recorded_by  INTEGER REFERENCES users(id),
  confirmed_by INTEGER REFERENCES users(id),
  confirmed_at TEXT,
  good_log_id  INTEGER REFERENCES good_logs(id),
  note         TEXT,
  CHECK ((kind = 'deposit') = (student_id IS NOT NULL))
);
CREATE TABLE waste_tx_items (
  tx_id     INTEGER NOT NULL REFERENCES waste_tx(id),
  item_code TEXT NOT NULL REFERENCES waste_items(code),
  qty       REAL NOT NULL,
  PRIMARY KEY (tx_id, item_code)
);

-- =====================================================================================
-- ชุมนุม (สมัคร ย้าย เช็คชื่อรายครั้ง ประเมิน ผ/มผ)
-- =====================================================================================
CREATE TABLE clubs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id     INTEGER NOT NULL REFERENCES academic_terms(id),
  name        TEXT NOT NULL,
  advisor_id  INTEGER NOT NULL REFERENCES users(id),
  capacity    INTEGER NOT NULL DEFAULT 25,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  UNIQUE (term_id, name)
);
CREATE TABLE club_members (
  term_id    INTEGER NOT NULL REFERENCES academic_terms(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  joined_at  TEXT NOT NULL DEFAULT (datetime('now')),
  joined_by  INTEGER REFERENCES users(id),
  result     TEXT CHECK (result IN ('pass','fail') OR result IS NULL),   -- ผ / มผ
  PRIMARY KEY (term_id, student_id)                       -- 1 คน 1 ชุมนุมต่อเทอม
);
CREATE TABLE club_sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  on_date    TEXT NOT NULL,
  topic      TEXT,
  taken_by   INTEGER REFERENCES users(id),
  taken_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (club_id, on_date)
);
CREATE TABLE club_marks (
  session_id INTEGER NOT NULL REFERENCES club_sessions(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  present    INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (session_id, student_id)
);

-- =====================================================================================
-- คะแนน ปพ.5 / Eclassroom
-- =====================================================================================
CREATE TABLE courses (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id       INTEGER NOT NULL REFERENCES academic_terms(id),
  subject_id    INTEGER NOT NULL REFERENCES subjects(id),
  classroom_id  INTEGER NOT NULL REFERENCES classrooms(id),
  teacher_id    INTEGER REFERENCES users(id),              -- ครูผู้สอนหลัก (คนแรกในตารางสอน)
  kind          TEXT NOT NULL DEFAULT 'basic' CHECK (kind IN ('basic','additional','activity')),
  credits       REAL,
  hours         INTEGER,
  show_students INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','endorsed','approved')),
  status_note   TEXT,
  submitted_by  INTEGER REFERENCES users(id), submitted_at TEXT,
  endorsed_by   INTEGER REFERENCES users(id), endorsed_at  TEXT,
  approved_by   INTEGER REFERENCES users(id), approved_at  TEXT,
  UNIQUE (term_id, subject_id, classroom_id)
);
CREATE TABLE score_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  part       TEXT NOT NULL CHECK (part IN ('before_mid','mid','after_mid','final')),
  label      TEXT NOT NULL,
  max_score  REAL NOT NULL CHECK (max_score > 0),
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE scores (
  item_id    INTEGER NOT NULL REFERENCES score_items(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  score      REAL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (item_id, student_id)
);
CREATE TABLE course_results (
  course_id       INTEGER NOT NULL REFERENCES courses(id),
  student_id      INTEGER NOT NULL REFERENCES students(id),
  traits          TEXT,                                     -- JSON [8 ตัวเลข 0–3]
  rtw             INTEGER CHECK (rtw BETWEEN 0 AND 3),
  incomplete      INTEGER NOT NULL DEFAULT 0,               -- 1 = ร
  total           REAL,
  grade           TEXT,                                     -- 4 3.5 … 0 ร มส ผ มผ
  att_pct         REAL,
  fix_grade       TEXT,                                     -- ผลหลังแก้ 0/ร/มส
  fix_note        TEXT,
  fix_status      TEXT CHECK (fix_status IN ('pending','approved','rejected')),
  fix_by          INTEGER REFERENCES users(id), fix_at TEXT,
  fix_reviewed_by INTEGER REFERENCES users(id),
  PRIMARY KEY (course_id, student_id)
);

-- =====================================================================================
-- ข่าว E-Office แชท
-- =====================================================================================
CREATE TABLE news (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  category        TEXT NOT NULL,
  title           TEXT NOT NULL,
  body            TEXT,
  doc_no          TEXT, doc_date TEXT,
  audience        TEXT NOT NULL DEFAULT 'staff' CHECK (audience IN ('staff','public','both')),
  recipients_only INTEGER NOT NULL DEFAULT 0,
  must_ack        INTEGER NOT NULL DEFAULT 0,
  pinned          INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','archived')),
  source          TEXT,                                     -- manual | eoffice_import | site
  source_ref      TEXT,
  views           INTEGER NOT NULL DEFAULT 0,
  created_by      INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT,
  -- ฉบับบนเว็บไซต์: เจ้าหน้าที่เว็บตรวจก่อนขึ้น ฉบับเดิมยังแสดงระหว่างรอตรวจฉบับแก้
  web_status      TEXT CHECK (web_status IN ('pending','approved','returned')),
  web_note        TEXT,
  web_title       TEXT,
  web_body        TEXT,
  web_summary     TEXT,
  web_image       TEXT,
  web_date        TEXT,
  web_at          TEXT,
  web_by          INTEGER REFERENCES users(id),
  web_views       INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE news_recipients (
  news_id  INTEGER NOT NULL REFERENCES news(id),
  user_id  INTEGER NOT NULL REFERENCES users(id),
  acked_at TEXT,
  PRIMARY KEY (news_id, user_id)
);
CREATE TABLE chat_rooms (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  kind            TEXT NOT NULL CHECK (kind IN ('staff','group','direct','homeroom')),
  name            TEXT,
  classroom_id    INTEGER REFERENCES classrooms(id),
  direct_key      TEXT UNIQUE,              -- direct: 'idเล็ก:idใหญ่'
  created_by      INTEGER REFERENCES users(id),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  last_message_at TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE chat_members (
  room_id      INTEGER NOT NULL REFERENCES chat_rooms(id),
  user_id      INTEGER NOT NULL REFERENCES users(id),
  role         TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member','reader')),
  last_read_id INTEGER NOT NULL DEFAULT 0,
  joined_at    TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (room_id, user_id)
);
CREATE TABLE chat_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id    INTEGER NOT NULL REFERENCES chat_rooms(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  body       TEXT,
  to_user_id INTEGER REFERENCES users(id),  -- homeroom: ครูตอบผู้ปกครองคนเดียว
  reply_to   INTEGER REFERENCES chat_messages(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

-- =====================================================================================
-- เว็บไซต์โรงเรียน (แบบเดิม: แต่ละแท็บของชีตเดิม = แถวใน site_rows)
-- แทน site_pages, site_menu, site_items, site_kv
-- =====================================================================================
CREATE TABLE site_rows (
  id         TEXT PRIMARY KEY,
  sheet      TEXT NOT NULL,                  -- Menu Pages Slides Links Awards Activities ...
  data       TEXT NOT NULL,                  -- JSON ของฟิลด์ตาม SCHEMA
  ord        INTEGER,
  status     TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE site_revisions (                -- ประวัติแก้หน้าเว็บ (25 ฉบับล่าสุดต่อหน้า)
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (datetime('now')),
  kind TEXT NOT NULL, ref TEXT NOT NULL, title TEXT, content TEXT, by_user INTEGER
);
CREATE TABLE site_formdata (                 -- คำตอบแบบฟอร์มในหน้าเว็บ
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (datetime('now')),
  page_id TEXT NOT NULL, page TEXT, form TEXT, fkey TEXT NOT NULL, data TEXT
);
CREATE TABLE site_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sender_name TEXT NOT NULL, sender_contact TEXT,
  body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','read','closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE site_visits (on_date TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0);

-- =====================================================================================
-- ระบบเสริม (เช่น พลังสมาธิ Samadio, สลิปเงินเดือน) — กติกาให้คะแนนอยู่ใน addons.config
-- =====================================================================================
CREATE TABLE addons (
  key          TEXT PRIMARY KEY,              -- เช่น samathi, slip
  name         TEXT NOT NULL,
  secret_enc   TEXT NOT NULL,                 -- กุญแจลงนามเหตุการณ์ (เข้ารหัสด้วย APP_SECRET)
  minors_mode  TEXT NOT NULL DEFAULT 'school_activity' CHECK (minors_mode IN ('school_activity','guardian_consent')),
  audience     TEXT NOT NULL DEFAULT 'student',
  app_url      TEXT,
  config       TEXT,                          -- JSON เช่น {"rules":[{"event":"meditation.completed","min_seconds":600,"item_id":16,"points":2,"daily_cap":1}]}
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  installed_by INTEGER REFERENCES users(id),
  installed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE addon_links (
  addon_key  TEXT NOT NULL REFERENCES addons(key),
  student_id INTEGER NOT NULL REFERENCES students(id),
  pseudo_id  TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (addon_key, student_id)
);
CREATE TABLE consents (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  addon_key  TEXT NOT NULL REFERENCES addons(key),
  student_id INTEGER NOT NULL REFERENCES students(id),
  state      TEXT NOT NULL CHECK (state IN ('on','off')),
  set_by     INTEGER NOT NULL REFERENCES users(id),
  set_role   TEXT NOT NULL CHECK (set_role IN ('school','guardian','student')),
  set_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
-- เหตุการณ์ที่รับจากระบบเสริม (กันส่งซ้ำ + สถิติ): seconds/stillness ใช้กับสมาธิ
CREATE TABLE inbound_events (
  addon_key   TEXT NOT NULL,
  event_id    TEXT NOT NULL,
  type        TEXT NOT NULL,
  student_id  INTEGER REFERENCES students(id),
  seconds     INTEGER,
  stillness   REAL,
  good_log_id INTEGER REFERENCES good_logs(id),
  result      TEXT,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (addon_key, event_id)
);

-- =====================================================================================
-- ดัชนี
-- =====================================================================================
CREATE INDEX idx_audit_at ON audit_log(at);
CREATE INDEX idx_error_at ON error_log(at);
CREATE INDEX idx_files_entity ON files(entity, entity_id);
CREATE INDEX idx_notif_user ON notifications(user_id, read_at);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_login_attempts ON login_attempts(key, at);
CREATE INDEX idx_enroll_class ON enrollments(classroom_id);
CREATE INDEX idx_notes_student ON student_notes(student_id, on_date);
CREATE INDEX idx_att_sess_date ON attendance_sessions(on_date);
CREATE INDEX idx_att_marks_student ON attendance_marks(student_id, session_id);
CREATE INDEX idx_staff_att_date ON staff_attendance(on_date);
CREATE INDEX idx_tt_teacher ON timetable_entries(term_id, teacher_id, weekday);
CREATE INDEX idx_tt_class ON timetable_entries(term_id, classroom_id, weekday);
CREATE UNIQUE INDEX uq_tt_noteacher ON timetable_entries(term_id, weekday, slot, classroom_id) WHERE teacher_id IS NULL;
CREATE UNIQUE INDEX uq_sub_active ON substitutions(on_date, timetable_entry_id) WHERE status <> 'cancelled';
CREATE INDEX idx_sub_substitute ON substitutions(substitute_id, on_date);
CREATE INDEX idx_req_kind ON requests(kind, status, starts_on);
CREATE INDEX idx_req_user ON requests(user_id, starts_on);
CREATE INDEX idx_req_student ON requests(student_id, starts_on);
CREATE INDEX idx_req_people ON request_people(user_id);
CREATE INDEX idx_good_student ON good_logs(term_id, student_id, status);
CREATE INDEX idx_good_date ON good_logs(on_date);
CREATE INDEX idx_good_giver ON good_logs(given_by, on_date);
CREATE INDEX idx_gate_date ON gate_logs(on_date);
CREATE INDEX idx_teacher_cheers_to ON teacher_cheers(to_user, on_date);
CREATE INDEX idx_waste_student ON waste_tx(student_id, on_date);
CREATE INDEX idx_club_members_club ON club_members(club_id);
CREATE INDEX idx_courses_teacher ON courses(term_id, teacher_id);
CREATE INDEX idx_courses_status ON courses(term_id, status);
CREATE INDEX idx_score_items_course ON score_items(course_id);
CREATE INDEX idx_course_results_fix ON course_results(fix_status);
CREATE INDEX idx_news_list ON news(status, audience, created_at);
CREATE INDEX idx_news_web ON news(web_status, web_at);
CREATE UNIQUE INDEX ux_chat_room_class ON chat_rooms(kind, classroom_id);
CREATE INDEX idx_chat_members_user ON chat_members(user_id);
CREATE INDEX idx_chat_messages_room ON chat_messages(room_id, id);
CREATE INDEX idx_chat_messages_user ON chat_messages(user_id, created_at);
CREATE INDEX idx_site_rows ON site_rows(sheet, ord);
CREATE INDEX idx_site_rev ON site_revisions(ref, id);
CREATE INDEX idx_site_form ON site_formdata(page_id, fkey);
CREATE INDEX idx_consents ON consents(addon_key, student_id, id);
CREATE INDEX idx_inbound_student ON inbound_events(addon_key, student_id, received_at);

-- =====================================================================================
-- VIEW แทนชีตสรุปเดิม (scoretotals ฯลฯ) — คำนวณตอนอ่าน ไม่มีตารางสรุปให้ค้าง
-- =====================================================================================
CREATE VIEW v_good_totals AS
SELECT term_id, student_id,
       SUM(CASE WHEN points > 0 THEN points ELSE 0 END) AS points_pos,
       SUM(CASE WHEN points < 0 THEN points ELSE 0 END) AS points_neg,
       SUM(points) AS points_net, COUNT(*) AS n
FROM good_logs WHERE status = 'ok' GROUP BY term_id, student_id;
CREATE VIEW v_attendance_by_student AS
SELECT c.term_id, m.student_id, (s.slot = 0) AS is_lineup, m.code, COUNT(*) AS n
FROM attendance_marks m
JOIN attendance_sessions s ON s.id = m.session_id
JOIN classrooms c ON c.id = s.classroom_id
GROUP BY c.term_id, m.student_id, is_lineup, m.code;
CREATE VIEW v_gate_monthly AS
SELECT term_id, student_id, substr(on_date,1,7) AS month, kind, COUNT(*) AS n
FROM gate_logs GROUP BY term_id, student_id, month, kind;

-- ระเบียบโรงเรียน: ครูลากิจ/ไปราชการ ต้องให้ครูต่างกลุ่มสาระสอนแทน (ด่านสุดท้าย แอปกรองรายชื่อให้ก่อน)
CREATE TRIGGER trg_sub_group BEFORE INSERT ON substitutions
WHEN NEW.request_id IS NOT NULL
 AND (SELECT leave_kind FROM requests WHERE id = NEW.request_id) IN ('personal','official')
 AND (SELECT group_code FROM staff_profiles WHERE user_id = NEW.owner_id)
   = (SELECT group_code FROM staff_profiles WHERE user_id = NEW.substitute_id)
BEGIN SELECT RAISE(ABORT, 'substitute_same_group'); END;

-- =====================================================================================
-- ข้อมูลเริ่มต้น
-- =====================================================================================
INSERT INTO roles (key, label) VALUES
  ('admin', 'ผู้ดูแลระบบ'),
  ('director', 'ผู้บริหาร'),
  ('deputy', 'รองผู้อำนวยการ'),
  ('registrar', 'งานทะเบียน'),
  ('timetable', 'งานตารางสอน'),
  ('discipline', 'งานกิจการนักเรียน (สาย/กักแถว)'),
  ('teacher', 'ครู'),
  ('goodness_approver', 'อนุมัติคะแนนความดี'),
  ('gate', 'เช็คสาย/กักแถวที่ประตู'),
  ('dress', 'เช็คแต่งกาย'),
  ('subject_head', 'หัวหน้ากลุ่มสาระ'),
  ('hr', 'งานบุคคล'),
  ('news', 'ธุรการ/ประชาสัมพันธ์'),
  ('waste', 'ธนาคารขยะ'),
  ('guidance', 'แนะแนว'),
  ('club_admin', 'งานชุมนุม'),
  ('measurement', 'งานวัดผล'),
  ('web', 'เจ้าหน้าที่เว็บไซต์'),
  ('finance', 'งานการเงิน');

INSERT INTO attendance_codes (code, label, short, counts_as, enabled) VALUES
  (1, 'มา', 'ม', 'present', 1),
  (2, 'ขาด', 'ข', 'absent', 1),
  (3, 'สาย', 'ส', 'late', 1),
  (4, 'ลากิจ', 'ล', 'leave', 1),
  (5, 'ลาป่วย', 'ป', 'leave', 1),
  (6, 'ยอดเยี่ยม', 'ย', 'present', 1),
  (7, 'กักแถว', 'ก', 'late', 0);

INSERT INTO good_items (id, kind, label, points, icon, needs_approval, enabled, sort_order, legacy_code, category) VALUES
  (1, 'P', 'จิตอาสาทำความสะอาดโรงเรียน', 5, 'broom', 0, 1, 1, NULL, 'general'),
  (2, 'P', 'ช่วยเหลือครูและเพื่อน', 3, 'hand', 0, 1, 2, NULL, 'general'),
  (3, 'P', 'แต่งกายถูกระเบียบดีเด่น', 2, 'shirt', 0, 1, 3, NULL, 'general'),
  (4, 'P', 'คัดแยกขยะถูกต้อง', 3, 'leaf', 0, 1, 4, NULL, 'general'),
  (5, 'P', 'ตั้งใจเรียน ส่งงานครบ', 5, 'book', 0, 1, 5, NULL, 'general'),
  (6, 'P', 'ร่วมกิจกรรมของโรงเรียน', 10, 'flag', 0, 1, 6, NULL, 'general'),
  (7, 'P', 'เก็บของได้ส่งคืนเจ้าของ', 20, 'gift', 0, 1, 7, NULL, 'general'),
  (8, 'P', 'ตัวแทนแข่งขันทักษะวิชาการ', 30, 'trophy', 1, 1, 8, NULL, 'general'),
  (9, 'P', 'ได้รับรางวัลระดับจังหวัดขึ้นไป', 100, 'medal', 1, 1, 9, NULL, 'general'),
  (10, 'N', 'แต่งกายผิดระเบียบ', -5, 'shirt', 0, 1, 21, NULL, 'general'),
  (11, 'N', 'ใช้โทรศัพท์ในเวลาเรียน', -5, 'phone', 0, 1, 22, NULL, 'general'),
  (12, 'N', 'ทิ้งขยะไม่เป็นที่', -3, 'leaf', 0, 1, 23, NULL, 'general'),
  (13, 'N', 'ไม่ส่งงานตามกำหนด', -3, 'book', 0, 1, 24, NULL, 'general'),
  (14, 'N', 'หนีเรียน/ไม่เข้าคาบ', -10, 'run', 0, 1, 25, NULL, 'general'),
  (15, 'N', 'ทะเลาะวิวาท', -30, 'alert', 1, 1, 26, NULL, 'general'),
  (16, 'P', 'นั่งสมาธิ (พลังสมาธิ)', 2, 'lotus', 0, 1, 30, 'SM', 'meditation'),
  (17, 'P', 'ฝากขยะรีไซเคิล (ธนาคารขยะ)', 1, 'recycle', 0, 1, 31, 'WB', 'waste'),
  (18, 'N', 'ผมผิดระเบียบ', -5, 'scissors', 0, 1, 41, NULL, 'dress'),
  (19, 'N', 'เสื้อไม่เรียบร้อย/ไม่ใส่ในกางเกงหรือกระโปรง', -3, 'shirt', 0, 1, 42, NULL, 'dress'),
  (20, 'N', 'รองเท้า/ถุงเท้าผิดระเบียบ', -3, 'shoe', 0, 1, 43, NULL, 'dress'),
  (21, 'N', 'ไม่ติดป้ายชื่อ/เข็มโรงเรียน', -2, 'badge', 0, 1, 44, NULL, 'dress'),
  (22, 'P', 'รูปนักเรียนครบและผ่านการตรวจ', 10, 'camera', 0, 1, 50, NULL, 'photo');

INSERT INTO waste_items (code, label, unit, points_per_unit, enabled) VALUES
  ('PET', 'ขวดพลาสติกใส', 'ขวด', 0.2, 1),
  ('CAN', 'กระป๋องอะลูมิเนียม', 'ใบ', 0.3, 1),
  ('PAPER', 'กระดาษ', 'กิโลกรัม', 2.0, 1);
