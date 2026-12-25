// ระบบที่ Actions เดิมปรับปรุงเพิ่ม (ธ.ค. 2569) ตาม "สเปกระบบ Actions สำหรับโรงเรียน":
//   ภารกิจครูพิเศษ (โมดูล 6) · ห้องเรียนสะอาด (โมดูล 7) · ประเมินคุณลักษณะอันพึงประสงค์ 8 ประการ 18 ตัวชี้วัด
//   ดูข้อมูลภาคเรียนก่อน · ยกเลิกคะแนนเป็น 0 แล้วคืนได้ · สถิติการส่งข้อมูลนักเรียน · พิกัดบ้าน/เยี่ยมบ้าน (โมดูล 23)
// ค่าเกณฑ์ทุกตัวเป็นค่าเริ่มต้น โรงเรียนแก้ได้ใน settings (ไม่เขียนตายตัว)
import { all, one, run, audit, currentTerm, getSetting, setSetting } from './db.js';
import { hasRole, requireUser, requireRole } from './auth.js';
import { HttpError, json, need, readJson, todayTH, addDays, chunk, isDate } from './util.js';
import { notify, isHomeroomOf, weekdayOf } from './requests.js';

const STAFF = (u) => u && u.kind === 'staff';
const fullName = (s) => `${s.prefix || ''}${s.first_name} ${s.last_name}`;
const needTerm = async (db) => { const t = await currentTerm(db); need(t, 'ยังไม่มีภาคเรียนปัจจุบัน แจ้งผู้ดูแลระบบ', 409); return t; };
export const mondayOf = (d) => addDays(d, 1 - weekdayOf(d));
const nowHM = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);
const ins = (db) => db.prepare("INSERT INTO good_logs (term_id, student_id, label, points, note, on_date, status, given_by, source) VALUES (?, ?, ?, ?, ?, ?, 'ok', ?, ?)");

// ---------- ตารางที่เพิ่ม (ฐานเดิมอัปเกรดเองครั้งเดียว ไม่แตะข้อมูลเดิม) ----------
const UPGRADE = '0002_extra_systems.sql'; // ตรงกับ migrations/0002_extra_systems.sql
const UPGRADE_SQL = [
  `CREATE TABLE IF NOT EXISTS clean_checks (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER NOT NULL, on_date TEXT NOT NULL, classroom_id INTEGER NOT NULL,
    slot INTEGER NOT NULL, half TEXT NOT NULL CHECK (half IN ('am','pm')), teacher_id INTEGER NOT NULL, level INTEGER NOT NULL CHECK (level BETWEEN 0 AND 2),
    present_count INTEGER, paid INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (classroom_id, on_date, slot))`,
  'CREATE INDEX IF NOT EXISTS idx_clean_checks_room ON clean_checks(classroom_id, on_date)',
  `CREATE TABLE IF NOT EXISTS clean_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER NOT NULL, on_date TEXT NOT NULL, classroom_id INTEGER NOT NULL,
    half TEXT NOT NULL, student_id INTEGER NOT NULL, teacher_id INTEGER, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (classroom_id, on_date, half))`,
  `CREATE TABLE IF NOT EXISTS clean_weeks (week TEXT PRIMARY KEY, classroom_id INTEGER, pct REAL, checks INTEGER, very INTEGER, students INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS quest_awards (week TEXT NOT NULL, teacher_id INTEGER NOT NULL, student_id INTEGER NOT NULL, log_id INTEGER, points INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (week, teacher_id, student_id))`,
  `CREATE TABLE IF NOT EXISTS trait_evals (term_id INTEGER NOT NULL, student_id INTEGER NOT NULL, scores TEXT NOT NULL, levels TEXT NOT NULL, overall INTEGER NOT NULL,
    suggested TEXT, prev TEXT, round INTEGER NOT NULL DEFAULT 1, saved_by INTEGER, saved_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (term_id, student_id))`,
  `CREATE TABLE IF NOT EXISTS home_places (student_id INTEGER PRIMARY KEY, lat REAL NOT NULL, lng REAL NOT NULL, note TEXT, consent INTEGER NOT NULL DEFAULT 0,
    set_by INTEGER, set_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS home_visits (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER NOT NULL, student_id INTEGER NOT NULL, visited_on TEXT NOT NULL,
    visited_by INTEGER NOT NULL, lat REAL, lng REAL, note TEXT, photo_key TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  'CREATE INDEX IF NOT EXISTS idx_home_visits_student ON home_visits(student_id)',
  // ยกเลิกคะแนนแบบเปลี่ยนเป็น 0 (เก็บค่าเดิมไว้คืนได้)
  'ALTER TABLE good_logs ADD COLUMN orig_points INTEGER',
  'ALTER TABLE good_logs ADD COLUMN zero_note TEXT',
  // เวลาที่ครูกดบันทึกบนเครื่อง ใช้กันรายการเก่าที่ส่งช้าทับรายการใหม่ (แทนการเก็บ applied_ops ทีละคน)
  'ALTER TABLE attendance_marks ADD COLUMN client_ts INTEGER',
];
const UPGRADE_ATT = '0003_att_counts.sql'; // ตรงกับ migrations/0003_att_counts.sql
const ATT_SQL = [
  "CREATE TABLE IF NOT EXISTS att_counts (term_id INTEGER NOT NULL, student_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('L','P')), code INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (term_id, student_id, kind, code))",
  "CREATE TABLE IF NOT EXISTS att_counts_meta (term_id INTEGER PRIMARY KEY, starts_on TEXT NOT NULL, through TEXT NOT NULL, built_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TRIGGER IF NOT EXISTS trg_attc_ins AFTER INSERT ON attendance_marks BEGIN\n  INSERT INTO att_counts (term_id, student_id, kind, code, n)\n  SELECT c.term_id, NEW.student_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END, NEW.code, 1\n    FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id JOIN att_counts_meta c ON c.term_id = r.term_id\n   WHERE a.id = NEW.session_id AND a.on_date >= c.starts_on AND a.on_date <= c.through\n  ON CONFLICT(term_id, student_id, kind, code) DO UPDATE SET n = n + 1;\nEND",
  "CREATE TRIGGER IF NOT EXISTS trg_attc_upd AFTER UPDATE OF code ON attendance_marks WHEN OLD.code <> NEW.code BEGIN\n  UPDATE att_counts SET n = n - 1 WHERE student_id = OLD.student_id AND code = OLD.code AND (term_id, kind) IN (\n    SELECT c.term_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id JOIN att_counts_meta c ON c.term_id = r.term_id\n     WHERE a.id = OLD.session_id AND a.on_date >= c.starts_on AND a.on_date <= c.through);\n  INSERT INTO att_counts (term_id, student_id, kind, code, n)\n  SELECT c.term_id, NEW.student_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END, NEW.code, 1\n    FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id JOIN att_counts_meta c ON c.term_id = r.term_id\n   WHERE a.id = NEW.session_id AND a.on_date >= c.starts_on AND a.on_date <= c.through\n  ON CONFLICT(term_id, student_id, kind, code) DO UPDATE SET n = n + 1;\nEND",
  "CREATE TRIGGER IF NOT EXISTS trg_attc_del AFTER DELETE ON attendance_marks BEGIN\n  UPDATE att_counts SET n = n - 1 WHERE student_id = OLD.student_id AND code = OLD.code AND (term_id, kind) IN (\n    SELECT c.term_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id JOIN att_counts_meta c ON c.term_id = r.term_id\n     WHERE a.id = OLD.session_id AND a.on_date >= c.starts_on AND a.on_date <= c.through);\nEND",
];
const UPGRADES = [[UPGRADE, UPGRADE_SQL], [UPGRADE_ATT, ATT_SQL]];
let upgraded = false;
export async function ensureUpgrades(db) {
  if (upgraded) return;
  const has = await db.prepare("SELECT (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users') AS u, (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'd1_migrations') AS m").first();
  if (!has || !has.u) return; // ฐานยังว่าง ให้ ensureSchema สร้างก่อน
  const done = new Set(has.m ? (await db.prepare('SELECT name FROM d1_migrations').all()).results.map((r) => r.name) : []);
  if (UPGRADES.every(([name]) => done.has(name))) { upgraded = true; return; }
  await db.prepare('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)').run();
  for (const [name, list] of UPGRADES) {
    if (done.has(name)) continue;
    for (const sql of list) {
      try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column|already exists/i.test(String(e.message))) throw e; }
    }
    await db.prepare('INSERT OR IGNORE INTO d1_migrations (name) VALUES (?)').bind(name).run();
  }
  upgraded = true;
}

// =====================================================================================
// ภารกิจครูพิเศษ: ทุกวันจันทร์สุ่มครู 12 คน เน้นครูที่ให้ความดีน้อย
// น้ำหนักการสุ่ม = 1 + 3 × (ḡ − gₜ) ÷ ḡ ตัดค่า 1–4 (ḡ = ค่าเฉลี่ยครั้งที่ครูทั้งโรงเรียนให้ความดีใน 30 วัน นับเฉพาะครูให้เอง/QR)
// นักเรียนที่ได้ความดีจากครูพิเศษได้โบนัส +5 ถึง +8 (1 ครั้งต่อครูต่อสัปดาห์ ไม่เกิน 3 ครั้งต่อสัปดาห์)
// =====================================================================================
export const QUEST_DEFAULT = { enabled: true, teachers: 12, min_bonus: 5, max_bonus: 8, per_student_week: 3, look_back_days: 30 };
const questCfg = async (db) => ({ ...QUEST_DEFAULT, ...((await getSetting(db, 'quest', {})) || {}) });
// สุ่มแบบกำหนดเมล็ดตามสัปดาห์ (ซ้ำได้ผลเดิม ตรวจย้อนหลังได้)
const seeded = (seed) => { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return () => ((h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296); };

export async function pickQuestWeek(db, today = todayTH()) {
  const week = mondayOf(today);
  const key = `quest.week.${week}`;
  const had = await getSetting(db, key, null);
  if (had) return had;
  const cfg = await questCfg(db);
  const term = await currentTerm(db);
  if (!cfg.enabled || !term || today < term.starts_on || today > term.ends_on) return { week, teachers: [] };
  const from = addDays(today, -cfg.look_back_days);
  const rows = await all(db, `SELECT u.id, (SELECT COUNT(*) FROM good_logs g WHERE g.given_by = u.id AND g.status = 'ok' AND g.source IN ('teacher','qr') AND g.on_date >= ?) AS n
      FROM users u JOIN user_roles r ON r.user_id = u.id AND r.role_key = 'teacher'
     WHERE u.kind = 'staff' AND u.status = 'active'
       AND (EXISTS (SELECT 1 FROM timetable_entries t WHERE t.teacher_id = u.id AND t.term_id = ?) OR EXISTS (SELECT 1 FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE ct.user_id = u.id AND c.term_id = ?))
     ORDER BY u.id`, from, term.id, term.id);
  const avg = rows.length ? rows.reduce((a, r) => a + r.n, 0) / rows.length : 0;
  const wOf = (n) => Math.min(4, Math.max(1, avg > 0 ? 1 + (3 * (avg - n)) / avg : 1));
  const pool = rows.map((r) => ({ id: r.id, given: r.n, w: wOf(r.n) }));
  const rnd = seeded('quest:' + week);
  const picked = [];
  while (picked.length < cfg.teachers && pool.length) {
    const total = pool.reduce((a, p) => a + p.w, 0);
    let x = rnd() * total, i = 0;
    while (i < pool.length - 1 && (x -= pool[i].w) > 0) i++;
    picked.push(pool.splice(i, 1)[0]);
  }
  // ยิ่งน้ำหนักมาก (ให้น้อย) โบนัสยิ่งมาก: น้ำหนัก 1 → +5 · 4 → +8
  const span = cfg.max_bonus - cfg.min_bonus;
  const teachers = picked.map((p) => ({ id: p.id, given: p.given, weight: Math.round(p.w * 100) / 100, bonus: Math.round(cfg.min_bonus + (span * (p.w - 1)) / 3) }));
  const out = { week, picked_at: new Date().toISOString(), avg: Math.round(avg * 10) / 10, teachers };
  await setSetting(db, key, out, null);
  for (const t of teachers) {
    await notify(db, [t.id], 'quest', 'สัปดาห์นี้คุณครูได้รับภารกิจครูพิเศษ', `นักเรียนที่ได้ความดีจากคุณครูสัปดาห์นี้จะได้โบนัสเพิ่ม +${t.bonus} คะแนน (ถึงวันอาทิตย์)`, null, null, null);
  }
  return out;
}

// เรียกจาก giveGood หลังบันทึกความดีที่ครูให้เอง (หักคะแนนไม่ได้โบนัส)
export async function addQuestBonus(db, term, giverId, item, studentIds, onDate) {
  if (!item || item.kind !== 'P' || !studentIds.length) return 0;
  await ensureUpgrades(db);
  const week = mondayOf(todayTH());
  const w = await getSetting(db, `quest.week.${week}`, null);
  const me = w && (w.teachers || []).find((t) => t.id === giverId);
  if (!me) return 0;
  const cfg = await questCfg(db);
  const marks = studentIds.map(() => '?').join(',');
  const mine = new Set((await all(db, `SELECT student_id FROM quest_awards WHERE week = ? AND teacher_id = ? AND student_id IN (${marks})`, week, giverId, ...studentIds)).map((r) => r.student_id));
  const cnt = new Map((await all(db, `SELECT student_id, COUNT(*) AS n FROM quest_awards WHERE week = ? AND student_id IN (${marks}) GROUP BY student_id`, week, ...studentIds)).map((r) => [r.student_id, r.n]));
  const ids = studentIds.filter((s) => !mine.has(s) && (cnt.get(s) || 0) < cfg.per_student_week);
  const label = `โบนัสภารกิจครูพิเศษ (+${me.bonus})`;
  const stmts = [];
  for (const sid of ids) {
    stmts.push(ins(db).bind(term.id, sid, label, me.bonus, `จาก "${item.label}"`, onDate, giverId, 'system'));
    stmts.push(db.prepare('INSERT OR IGNORE INTO quest_awards (week, teacher_id, student_id, log_id, points) VALUES (?, ?, ?, last_insert_rowid(), ?)').bind(week, giverId, sid, me.bonus));
  }
  for (const c of chunk(stmts, 50)) await db.batch(c);
  return ids.length;
}

export async function questWeek(env, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const w = await pickQuestWeek(db);
  const boss = hasRole(user, 'director', 'admin');
  const mine = (w.teachers || []).find((t) => t.id === user.id) || null;
  const out = { week: w.week, mine };
  if (mine) out.my_awards = (await one(db, 'SELECT COUNT(*) AS n FROM quest_awards WHERE week = ? AND teacher_id = ?', w.week, user.id)).n;
  if (boss && w.teachers?.length) {
    const ids = w.teachers.map((t) => t.id);
    const names = new Map((await all(db, `SELECT id, display_name FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids)).map((r) => [r.id, r.display_name]));
    const aw = new Map((await all(db, 'SELECT teacher_id, COUNT(*) AS n FROM quest_awards WHERE week = ? GROUP BY teacher_id', w.week)).map((r) => [r.teacher_id, r.n]));
    out.teachers = w.teachers.map((t) => ({ ...t, name: names.get(t.id) || '', awards: aw.get(t.id) || 0 }));
    out.avg = w.avg;
    out.cfg = await questCfg(db);
  }
  return json(out);
}

// =====================================================================================
// ห้องเรียนสะอาด: ครูกดระดับความสะอาดตอนบันทึกเช็คชื่อคาบ (0 ไม่สะอาด · 1 สะอาด · 2 สะอาดมาก)
// นักเรียนที่มาเรียนได้ +1/+2 (เช้า 1 ครั้ง บ่าย 1 ครั้ง) · นักเรียนกด "ขอครูตรวจ" ได้ · ห้องชนะประจำสัปดาห์ +5 ทั้งห้อง
// =====================================================================================
export const CLEAN_DEFAULT = { points: [0, 1, 2], week_bonus: 5, week_min_checks: 5, week_min_pct: 60, noon: '12:00' };
const cleanCfg = async (db) => ({ ...CLEAN_DEFAULT, ...((await getSetting(db, 'clean', {})) || {}) });
async function halfOf(db, termId, slot, cfg) {
  const s = await one(db, 'SELECT starts FROM period_slots WHERE term_id = ? AND slot = ?', termId, slot);
  return s && s.starts >= cfg.noon ? 'pm' : 'am';
}

// ครูประจำวิชา (หรือผู้สอนแทน ผู้บริหาร) ให้ระดับความสะอาดของคาบที่เช็คชื่อแล้ว
export async function cleanCheck(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  const b = await readJson(request);
  const cid = Number(b.classroom_id), slot = Number(b.slot), level = Number(b.level);
  const date = b.date || todayTH();
  need(cid && slot >= 1 && [0, 1, 2].includes(level) && isDate(date), 'ข้อมูลไม่ครบ');
  need(date <= todayTH() && date >= addDays(todayTH(), -1), 'ให้ระดับความสะอาดได้เฉพาะวันนี้และเมื่อวาน');
  const ses = await one(db, `SELECT s.id, s.taken_by, COALESCE(t.teacher_id, (SELECT t2.teacher_id FROM timetable_entries t2 WHERE t2.term_id = ? AND t2.classroom_id = s.classroom_id AND t2.slot = s.slot AND t2.weekday = ?)) AS teacher_id,
      (SELECT x.substitute_id FROM substitutions x JOIN timetable_entries t3 ON t3.id = x.timetable_entry_id WHERE x.on_date = s.on_date AND t3.classroom_id = s.classroom_id AND t3.slot = s.slot AND x.status <> 'cancelled' LIMIT 1) AS sub_id
     FROM attendance_sessions s LEFT JOIN timetable_entries t ON t.id = s.timetable_entry_id WHERE s.classroom_id = ? AND s.on_date = ? AND s.slot = ?`, term.id, weekdayOf(date), cid, date, slot);
  need(ses, 'เช็คชื่อคาบนี้ก่อน แล้วจึงให้ระดับความสะอาด', 409);
  need(ses.taken_by === user.id || ses.teacher_id === user.id || ses.sub_id === user.id || hasRole(user, 'director'), 'ให้ระดับได้เฉพาะครูที่สอนคาบนี้', 403);
  const cfg = await cleanCfg(db);
  const half = await halfOf(db, term.id, slot, cfg);
  const present = (await all(db, `SELECT m.student_id FROM attendance_marks m JOIN attendance_codes k ON k.code = m.code WHERE m.session_id = ? AND k.counts_as IN ('present','late')`, ses.id)).map((r) => r.student_id);
  const old = await one(db, 'SELECT id, level, paid FROM clean_checks WHERE classroom_id = ? AND on_date = ? AND slot = ?', cid, date, slot);
  // ครึ่งวันนี้จ่ายไปแล้วหรือยัง (เช้า 1 ครั้ง บ่าย 1 ครั้ง)
  const paidHalf = await one(db, 'SELECT id, level FROM clean_checks WHERE classroom_id = ? AND on_date = ? AND half = ? AND paid = 1', cid, date, half);
  const pts = Number(cfg.points[level] || 0);
  const stmts = [];
  let pay = 0;
  if (old) stmts.push(db.prepare('UPDATE clean_checks SET level = ?, teacher_id = ?, present_count = ? WHERE id = ?').bind(level, user.id, present.length, old.id));
  else stmts.push(db.prepare('INSERT INTO clean_checks (term_id, on_date, classroom_id, slot, half, teacher_id, level, present_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(term.id, date, cid, slot, half, user.id, level, present.length));
  if (pts > 0 && !paidHalf) {
    pay = present.length;
    for (const sid of present) stmts.push(ins(db).bind(term.id, sid, level === 2 ? 'ห้องเรียนสะอาดมาก' : 'ห้องเรียนสะอาด', pts, `คาบ ${slot} (${half === 'am' ? 'เช้า' : 'บ่าย'})`, date, user.id, 'system'));
    stmts.push(db.prepare('UPDATE clean_checks SET paid = 1 WHERE classroom_id = ? AND on_date = ? AND slot = ?').bind(cid, date, slot));
  }
  stmts.push(db.prepare("UPDATE clean_requests SET status = 'done' WHERE classroom_id = ? AND on_date = ? AND half = ?").bind(cid, date, half));
  for (const c of chunk(stmts, 50)) await db.batch(c);
  await audit(db, user.id, 'clean.check', 'clean_checks', cid, old ? { level: old.level } : undefined, { date, slot, level, paid_students: pay });
  return json({ ok: true, half, level, points: pay ? pts : 0, students: pay, already_paid: !!paidHalf });
}

// นักเรียน: สถานะห้องวันนี้ + ขอครูตรวจ (เช้า/บ่าย)
async function myRoom(db, user, term) {
  return one(db, `SELECT c.id, c.label, s.id AS student_id FROM students s JOIN enrollments e ON e.student_id = s.id AND e.term_id = ? JOIN classrooms c ON c.id = e.classroom_id
    WHERE s.user_id = ? AND s.status = 'active'`, term.id, user.id);
}
export async function cleanToday(env, user) {
  requireUser(user);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  need(user.kind === 'student', 'หน้านี้สำหรับนักเรียน', 403);
  const room = await myRoom(db, user, term);
  need(room, 'ไม่พบห้องเรียนของนักเรียนในภาคนี้', 404);
  const today = todayTH(), cfg = await cleanCfg(db);
  const [checks, reqs, week] = await Promise.all([
    all(db, 'SELECT slot, half, level, paid FROM clean_checks WHERE classroom_id = ? AND on_date = ? ORDER BY slot', room.id, today),
    all(db, 'SELECT half, status FROM clean_requests WHERE classroom_id = ? AND on_date = ?', room.id, today),
    one(db, `SELECT COUNT(*) AS n, SUM(level >= 1) AS ok FROM clean_checks WHERE classroom_id = ? AND on_date BETWEEN ? AND ?`, room.id, mondayOf(today), today),
  ]);
  return json({ room: { id: room.id, label: room.label }, today, half_now: nowHM() >= cfg.noon ? 'pm' : 'am', checks, requests: reqs, week: { checks: week.n, clean: week.ok || 0 } });
}
export async function cleanRequest(env, request, user) {
  requireUser(user);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  need(user.kind === 'student', 'นักเรียนเป็นผู้ขอให้ครูตรวจ', 403);
  const room = await myRoom(db, user, term);
  need(room, 'ไม่พบห้องเรียนของนักเรียนในภาคนี้', 404);
  const today = todayTH(), cfg = await cleanCfg(db);
  const half = nowHM() >= cfg.noon ? 'pm' : 'am';
  need(!(await one(db, 'SELECT 1 FROM clean_checks WHERE classroom_id = ? AND on_date = ? AND half = ? AND paid = 1', room.id, today, half)), 'ช่วงนี้ห้องเราได้คะแนนห้องสะอาดแล้ว', 409);
  // ครูคาบถัดไปของช่วงนี้ (หรือคาบที่กำลังสอน)
  const now = nowHM();
  const next = await one(db, `SELECT t.teacher_id, t.slot FROM timetable_entries t JOIN period_slots p ON p.term_id = t.term_id AND p.slot = t.slot
     WHERE t.term_id = ? AND t.classroom_id = ? AND t.weekday = ? AND t.teacher_id IS NOT NULL AND p.ends > ? AND (p.starts >= ?) = ? ORDER BY t.slot LIMIT 1`,
    term.id, room.id, weekdayOf(today), now, cfg.noon, half === 'pm' ? 1 : 0);
  const r = await run(db, 'INSERT OR IGNORE INTO clean_requests (term_id, on_date, classroom_id, half, student_id, teacher_id) VALUES (?, ?, ?, ?, ?, ?)', term.id, today, room.id, half, room.student_id, next?.teacher_id || null);
  need(r.meta.changes, 'มีเพื่อนขอตรวจช่วงนี้ไปแล้ว รอครูตรวจตอนเช็คชื่อ', 409);
  if (next) await notify(db, [next.teacher_id], 'clean', `ห้อง ${room.label} ขอให้ตรวจความสะอาด`, `คาบ ${next.slot} วันนี้ กดระดับความสะอาดตอนบันทึกเช็คชื่อ`, 'classrooms', room.id, user.id);
  return json({ ok: true, half, teacher_notified: !!next });
}

// สถิติ: ร้อยละห้องสะอาด = คาบที่ได้ "สะอาด" ขึ้นไป ÷ คาบที่ครูตรวจ × 100
export async function cleanStats(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  const days = Math.min(120, Math.max(7, Number(url.searchParams.get('days')) || 30));
  const from = addDays(todayTH(), -days + 1);
  const rows = await all(db, `SELECT c.id, c.label, g.sort_order, COUNT(k.id) AS checks, SUM(k.level >= 1) AS clean, SUM(k.level = 2) AS very,
      (SELECT group_concat(u.display_name, ', ') FROM classroom_teachers ct JOIN users u ON u.id = ct.user_id WHERE ct.classroom_id = c.id) AS advisors
      FROM classrooms c JOIN grade_levels g ON g.code = c.grade_code LEFT JOIN clean_checks k ON k.classroom_id = c.id AND k.on_date >= ?
     WHERE c.term_id = ? GROUP BY c.id ORDER BY g.sort_order, c.room_no`, from, term.id);
  const list = rows.map((r) => ({ ...r, clean: r.clean || 0, very: r.very || 0, pct: r.checks ? Math.round(((r.clean || 0) / r.checks) * 1000) / 10 : null, heart_bonus: r.checks ? Math.min(5, Math.round(((r.clean || 0) / r.checks) * 100 / 20)) : 0 }));
  const weeks = await all(db, 'SELECT w.week, w.pct, w.checks, w.very, w.students, c.label FROM clean_weeks w LEFT JOIN classrooms c ON c.id = w.classroom_id ORDER BY w.week DESC LIMIT 10');
  return json({ term, days, from, rows: list, weeks });
}

// ห้องชนะประจำสัปดาห์ (cron หลังวันศุกร์): ตรวจอย่างน้อย 5 คาบ ได้ 60% ขึ้นไป เรียงร้อยละ แล้วจำนวน "สะอาดมาก" → +5 ทั้งห้อง
export async function cleanWeekWinner(db, today = todayTH()) {
  await ensureUpgrades(db);
  if (weekdayOf(today) < 5) return null;
  const week = mondayOf(today);
  if (await one(db, 'SELECT 1 FROM clean_weeks WHERE week = ?', week)) return null;
  const term = await currentTerm(db);
  if (!term) return null;
  const cfg = await cleanCfg(db);
  const rows = await all(db, `SELECT classroom_id, COUNT(*) AS n, SUM(level >= 1) AS ok, SUM(level = 2) AS very FROM clean_checks WHERE on_date BETWEEN ? AND ? GROUP BY classroom_id`, week, addDays(week, 4));
  const ok = rows.filter((r) => r.n >= cfg.week_min_checks && (r.ok / r.n) * 100 >= cfg.week_min_pct).sort((a, b) => b.ok / b.n - a.ok / a.n || b.very - a.very);
  const win = ok[0];
  if (!win) { await run(db, 'INSERT OR IGNORE INTO clean_weeks (week, classroom_id) VALUES (?, NULL)', week); return { week, classroom_id: null }; }
  const kids = (await all(db, "SELECT e.student_id FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.classroom_id = ? AND e.term_id = ? AND s.status = 'active'", win.classroom_id, term.id)).map((r) => r.student_id);
  const room = await one(db, 'SELECT label FROM classrooms WHERE id = ?', win.classroom_id);
  const stmts = kids.map((sid) => ins(db).bind(term.id, sid, 'ห้องสะอาดประจำสัปดาห์', cfg.week_bonus, `สัปดาห์ ${week}`, addDays(week, 4), null, 'system'));
  stmts.push(db.prepare('INSERT OR IGNORE INTO clean_weeks (week, classroom_id, pct, checks, very, students) VALUES (?, ?, ?, ?, ?, ?)').bind(week, win.classroom_id, Math.round((win.ok / win.n) * 1000) / 10, win.n, win.very, kids.length));
  for (const c of chunk(stmts, 50)) await db.batch(c);
  const adv = (await all(db, 'SELECT user_id FROM classroom_teachers WHERE classroom_id = ?', win.classroom_id)).map((r) => r.user_id);
  if (adv.length) await notify(db, adv, 'clean', `ห้อง ${room.label} เป็นห้องสะอาดประจำสัปดาห์`, `นักเรียนทั้งห้องได้ +${cfg.week_bonus} ขอบคุณที่ชวนนักเรียนดูแลห้องครับ`, 'classrooms', win.classroom_id, null);
  return { week, classroom_id: win.classroom_id, students: kids.length };
}

// แจ้งครูที่ปรึกษาเมื่อห้องยังไม่สะอาด 2 วันเรียนติดกัน (cron ทุกคืน)
export async function cleanAlerts(db, today = todayTH()) {
  await ensureUpgrades(db);
  const dates = (await all(db, 'SELECT DISTINCT on_date FROM clean_checks WHERE on_date < ? ORDER BY on_date DESC LIMIT 2', addDays(today, 1))).map((r) => r.on_date);
  if (dates.length < 2) return 0;
  const bad = await all(db, `SELECT classroom_id FROM clean_checks WHERE on_date IN (?, ?) GROUP BY classroom_id HAVING COUNT(DISTINCT on_date) = 2 AND MAX(level) = 0`, dates[0], dates[1]);
  let n = 0;
  for (const r of bad) {
    const adv = (await all(db, `SELECT ct.user_id FROM classroom_teachers ct WHERE ct.classroom_id = ? AND NOT EXISTS (SELECT 1 FROM notifications x WHERE x.user_id = ct.user_id AND x.kind = 'clean_alert' AND x.entity_id = ? AND x.created_at >= datetime('now', '-1 day'))`, r.classroom_id, r.classroom_id)).map((x) => x.user_id);
    if (adv.length) { await notify(db, adv, 'clean_alert', 'ห้องที่ปรึกษายังไม่สะอาด 2 วันเรียนติดกัน', 'ชวนนักเรียนช่วยกันทำความสะอาดห้อง แล้วกด "ขอครูตรวจ" ได้เลย', 'classrooms', r.classroom_id, null); n++; }
  }
  return n;
}

// โบนัสหัวใจครูของครูที่ปรึกษา = ปัดเศษ(ร้อยละห้องสะอาด 30 วัน ÷ 20) สูงสุด +5
export async function cleanHeartBonus(db, from, to) {
  await ensureUpgrades(db);
  const rows = await all(db, `SELECT ct.user_id AS uid, COUNT(k.id) AS n, SUM(k.level >= 1) AS ok FROM classroom_teachers ct JOIN clean_checks k ON k.classroom_id = ct.classroom_id
     WHERE k.on_date BETWEEN ? AND ? GROUP BY ct.user_id`, from, to);
  return new Map(rows.map((r) => [r.uid, r.n ? Math.min(5, Math.round(((r.ok || 0) / r.n) * 100 / 20)) : 0]));
}

// =====================================================================================
// คุณลักษณะอันพึงประสงค์ 8 ประการ 18 ตัวชี้วัด (ครูที่ปรึกษา เทอมละครั้ง)
// ระบบเสนอคะแนนจากหลักฐาน เริ่มที่ 2 และไม่ให้ 0 เอง ครูยืนยัน บันทึกทั้งห้องครั้งเดียว
// =====================================================================================
export const TRAIT_SET = [
  ['รักชาติ ศาสน์ กษัตริย์', ['เป็นพลเมืองดีของชาติ', 'ธำรงไว้ซึ่งความเป็นชาติไทย', 'ศรัทธา ยึดมั่น และปฏิบัติตนตามหลักของศาสนา', 'เคารพเทิดทูนสถาบันพระมหากษัตริย์']],
  ['ซื่อสัตย์สุจริต', ['ประพฤติตรงตามความเป็นจริงต่อตนเองทั้งทางกาย วาจา ใจ', 'ประพฤติตรงตามความเป็นจริงต่อผู้อื่นทั้งทางกาย วาจา ใจ']],
  ['มีวินัย', ['ปฏิบัติตามข้อตกลง กฎเกณฑ์ ระเบียบ ข้อบังคับของครอบครัว โรงเรียน และสังคม']],
  ['ใฝ่เรียนรู้', ['ตั้งใจ เพียรพยายามในการเรียนและเข้าร่วมกิจกรรมการเรียนรู้', 'แสวงหาความรู้จากแหล่งเรียนรู้ต่าง ๆ ทั้งภายในและภายนอกโรงเรียน']],
  ['อยู่อย่างพอเพียง', ['ดำเนินชีวิตอย่างพอประมาณ มีเหตุผล รอบคอบ มีคุณธรรม', 'มีภูมิคุ้มกันในตัวที่ดี ปรับตัวเพื่ออยู่ในสังคมได้อย่างมีความสุข']],
  ['มุ่งมั่นในการทำงาน', ['ตั้งใจและรับผิดชอบในการปฏิบัติหน้าที่การงาน', 'ทำงานด้วยความเพียรพยายาม และอดทนเพื่อให้งานสำเร็จตามเป้าหมาย']],
  ['รักความเป็นไทย', ['ภาคภูมิใจในขนบธรรมเนียมประเพณี ศิลปะ วัฒนธรรมไทย และมีความกตัญญูกตเวที', 'เห็นคุณค่าและใช้ภาษาไทยในการสื่อสารได้อย่างถูกต้องเหมาะสม', 'อนุรักษ์และสืบทอดภูมิปัญญาไทย']],
  ['มีจิตสาธารณะ', ['ช่วยเหลือผู้อื่นด้วยความเต็มใจโดยไม่หวังผลตอบแทน', 'เข้าร่วมกิจกรรมที่เป็นประโยชน์ต่อโรงเรียน ชุมชน และสังคม']],
];
export const LEVEL_NAME = ['ไม่ผ่าน', 'ผ่าน', 'ดี', 'ดีเยี่ยม'];
export const LEVEL_HINT = ['ไม่ปฏิบัติตามหรือปฏิบัติน้อยมาก ต้องประเมินซ้ำ', 'ปฏิบัติตามได้บ้าง ต้องได้รับการแนะนำ', 'ปฏิบัติตามได้สม่ำเสมอ', 'ปฏิบัติจนเป็นนิสัย เป็นแบบอย่างแก่ผู้อื่น'];
// หมวดหลักฐาน → คุณลักษณะที่ได้รับผล (trait_map แก้ได้ใน settings 'trait_map')
export const TRAIT_MAP_DEFAULT = { line: [1, 7], period: [4, 6], late: [3], detention: [3], dress: [3], good: [2, 8], bad: [2, 3], clean: [8, 5], waste: [5, 8], meditation: [5] };
const N_IND = TRAIT_SET.map((t) => t[1].length);
// ระดับคุณลักษณะ = ค่าเฉลี่ยตัวชี้วัดปัดเศษ
export const traitLevels = (scores) => { let i = 0; return N_IND.map((n) => { const s = scores.slice(i, (i += n)); return Math.round(s.reduce((a, b) => a + b, 0) / n); }); };
// สรุปรวมตามเกณฑ์ สพฐ.
export function overallLevel(lv) {
  if (lv.some((v) => v === 0)) return 0;
  const ex = lv.filter((v) => v === 3).length, good = lv.filter((v) => v === 2).length;
  if (ex >= 5 && lv.every((v) => v >= 2)) return 3;
  if ((ex >= 1 && lv.every((v) => v >= 2)) || good === 8 || (ex >= 4 && lv.every((v) => v >= 1))) return 2;
  return 1;
}
// เสนอคะแนน 18 ตัวชี้วัด: เริ่ม 2 · หลักฐานดีชัดเจน → 3 · หลักฐานทางลบ → 1 · ไม่ให้ 0 เอง
export function suggestScores(m, map = TRAIT_MAP_DEFAULT) {
  const plus = new Array(9).fill(0), minus = new Array(9).fill(0);
  const add = (k, arr, v) => { for (const t of map[k] || []) arr[t] += v; };
  if (m.line_pct != null) { if (m.line_pct >= 95) add('line', plus, 2); else if (m.line_pct < 80) add('line', minus, 2); }
  if (m.period_pct != null) { if (m.period_pct >= 95) add('period', plus, 2); else if (m.period_pct < 80) add('period', minus, 2); }
  add('late', minus, Math.min(3, m.late || 0)); add('detention', minus, Math.min(3, (m.detention || 0) * 2)); add('dress', minus, Math.min(3, m.dress || 0));
  if ((m.good_pos || 0) >= 5) add('good', plus, 2); add('bad', minus, Math.min(3, m.bad || 0));
  if ((m.clean || 0) >= 3) add('clean', plus, 1); if ((m.waste || 0) >= 1) add('waste', plus, 1); if ((m.meditation || 0) >= 3) add('meditation', plus, 1);
  const out = [];
  TRAIT_SET.forEach((t, i) => { const k = i + 1; const s = minus[k] >= 2 ? 1 : plus[k] >= 2 && minus[k] === 0 ? 3 : 2; for (let j = 0; j < t[1].length; j++) out.push(s); });
  return out;
}

async function roomEvidence(db, termId, classroomId) {
  const st = await all(db, `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, e.number FROM enrollments e JOIN students s ON s.id = e.student_id
     WHERE e.classroom_id = ? AND e.term_id = ? AND s.status = 'active' ORDER BY e.number, s.student_code`, classroomId, termId);
  const IN = 'SELECT student_id FROM enrollments WHERE classroom_id = ? AND term_id = ?';
  const [att, good, gate] = await Promise.all([
    all(db, `SELECT m.student_id, s.slot = 0 AS line, COUNT(*) AS n, SUM(CASE WHEN k.counts_as IN ('present','late') OR (s.slot > 0 AND k.counts_as = 'leave') THEN 1 ELSE 0 END) AS p
      FROM attendance_marks m JOIN attendance_sessions s ON s.id = m.session_id JOIN attendance_codes k ON k.code = m.code JOIN classrooms c ON c.id = s.classroom_id
     WHERE c.term_id = ? AND m.student_id IN (${IN}) GROUP BY m.student_id, s.slot = 0`, termId, classroomId, termId),
    all(db, `SELECT g.student_id, SUM(g.points > 0 AND g.source IN ('teacher','qr')) AS pos, SUM(g.points < 0 AND COALESCE(i.category, 'general') = 'general') AS bad,
        SUM(COALESCE(i.category, '') = 'dress') AS dress, SUM(COALESCE(i.category, '') = 'waste') AS waste, SUM(COALESCE(i.category, '') = 'meditation') AS meditation,
        SUM(g.label LIKE 'ห้องเรียนสะอาด%' OR g.label = 'ห้องสะอาดประจำสัปดาห์') AS clean
      FROM good_logs g LEFT JOIN good_items i ON i.id = g.item_id WHERE g.term_id = ? AND g.status = 'ok' AND g.student_id IN (${IN}) GROUP BY g.student_id`, termId, classroomId, termId),
    all(db, `SELECT student_id, SUM(kind = 'late') AS late, SUM(kind = 'detention') AS detention FROM gate_logs WHERE term_id = ? AND student_id IN (${IN}) GROUP BY student_id`, termId, classroomId, termId),
  ]);
  const A = new Map(); for (const a of att) { const x = A.get(a.student_id) || {}; x[a.line ? 'line' : 'per'] = a; A.set(a.student_id, x); }
  const Gd = new Map(good.map((g) => [g.student_id, g])), Gt = new Map(gate.map((g) => [g.student_id, g]));
  const pc = (a) => (a && a.n ? Math.round((a.p / a.n) * 1000) / 10 : null);
  return st.map((s) => {
    const a = A.get(s.id) || {}, g = Gd.get(s.id) || {}, t = Gt.get(s.id) || {};
    return { id: s.id, student_code: s.student_code, number: s.number, name: fullName(s), line_pct: pc(a.line), period_pct: pc(a.per),
      good_pos: g.pos || 0, bad: g.bad || 0, dress: g.dress || 0, waste: g.waste || 0, meditation: g.meditation || 0, clean: g.clean || 0, late: t.late || 0, detention: t.detention || 0 };
  });
}
async function canTraits(db, user, classroomId, termId) {
  if (hasRole(user, 'director', 'registrar', 'measurement')) return true;
  return !!(await one(db, 'SELECT 1 FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE ct.user_id = ? AND ct.classroom_id = ? AND c.term_id = ?', user.id, classroomId, termId));
}

export async function getTraits(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  const cid = Number(url.searchParams.get('classroom_id'));
  need(cid && (await canTraits(db, user, cid, term.id)), 'ประเมินได้เฉพาะครูที่ปรึกษาของห้องนี้', 403);
  const room = await one(db, 'SELECT id, label FROM classrooms WHERE id = ? AND term_id = ?', cid, term.id);
  need(room, 'ไม่พบห้อง', 404);
  const map = { ...TRAIT_MAP_DEFAULT, ...((await getSetting(db, 'trait_map', {})) || {}) };
  const ev = await roomEvidence(db, term.id, cid);
  const saved = new Map((await all(db, `SELECT * FROM trait_evals WHERE term_id = ? AND student_id IN (SELECT student_id FROM enrollments WHERE classroom_id = ? AND term_id = ?)`, term.id, cid, term.id)).map((r) => [r.student_id, r]));
  const rows = ev.map((x) => {
    const s = saved.get(x.id);
    return { ...x, suggested: suggestScores(x, map), scores: s ? JSON.parse(s.scores) : null, levels: s ? JSON.parse(s.levels) : null, overall: s ? s.overall : null,
      round: s?.round || 0, prev: s?.prev ? JSON.parse(s.prev) : null, saved_at: s?.saved_at || null, reeval: s ? s.overall === 0 : false };
  });
  return json({ term, room, traits: TRAIT_SET, level_names: LEVEL_NAME, level_hints: LEVEL_HINT, rows });
}

export async function putTraits(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  const b = await readJson(request);
  const cid = Number(b.classroom_id);
  need(cid && (await canTraits(db, user, cid, term.id)), 'ประเมินได้เฉพาะครูที่ปรึกษาของห้องนี้', 403);
  const map = { ...TRAIT_MAP_DEFAULT, ...((await getSetting(db, 'trait_map', {})) || {}) };
  const ev = new Map((await roomEvidence(db, term.id, cid)).map((x) => [x.id, x]));
  const rows = Array.isArray(b.rows) ? b.rows : [];
  need(rows.length && rows.length <= 80, 'ไม่มีข้อมูล');
  const old = new Map((await all(db, `SELECT student_id, scores, levels, overall, round FROM trait_evals WHERE term_id = ? AND student_id IN (${rows.map(() => '?').join(',')})`, term.id, ...rows.map((r) => Number(r.student_id)))).map((r) => [r.student_id, r]));
  const stmts = rows.map((r) => {
    const x = ev.get(Number(r.student_id));
    need(x, 'มีนักเรียนที่ไม่อยู่ในห้องนี้');
    const sc = (r.scores || []).map(Number);
    need(sc.length === 18 && sc.every((v) => Number.isInteger(v) && v >= 0 && v <= 3), 'คะแนนต้องเป็น 0–3 ครบ 18 ตัวชี้วัด');
    const lv = traitLevels(sc), ov = overallLevel(lv);
    const o = old.get(x.id);
    // ประเมินซ้ำ (ครั้งก่อนไม่ผ่าน): เก็บผลครั้งก่อนไว้
    const prev = o && o.overall === 0 ? JSON.stringify({ scores: JSON.parse(o.scores), levels: JSON.parse(o.levels), overall: 0 }) : null;
    return db.prepare(`INSERT INTO trait_evals (term_id, student_id, scores, levels, overall, suggested, prev, round, saved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(term_id, student_id) DO UPDATE SET scores = excluded.scores, levels = excluded.levels, overall = excluded.overall, suggested = excluded.suggested,
        prev = COALESCE(excluded.prev, trait_evals.prev), round = excluded.round, saved_by = excluded.saved_by, saved_at = datetime('now')`)
      .bind(term.id, x.id, JSON.stringify(sc), JSON.stringify(lv), ov, JSON.stringify(suggestScores(x, map)), prev, o ? (prev ? o.round + 1 : o.round) : 1, user.id);
  });
  for (const c of chunk(stmts, 50)) await db.batch(c);
  await audit(db, user.id, 'traits.save', 'classrooms', cid, undefined, { n: rows.length });
  const fail = (await one(db, `SELECT COUNT(*) AS n FROM trait_evals WHERE term_id = ? AND overall = 0 AND student_id IN (SELECT student_id FROM enrollments WHERE classroom_id = ? AND term_id = ?)`, term.id, cid, term.id)).n;
  return json({ ok: true, saved: rows.length, reeval: fail });
}

// หน้าสรุปผู้บริหาร: ทุกห้อง จำนวนตามระดับ
export async function traitsSummary(env, user) {
  requireRole(user, 'director', 'registrar', 'measurement', 'admin');
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  const rows = await all(db, `SELECT c.id, c.label, g.sort_order, (SELECT COUNT(*) FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.classroom_id = c.id AND s.status = 'active') AS students,
      SUM(t.overall = 3) AS l3, SUM(t.overall = 2) AS l2, SUM(t.overall = 1) AS l1, SUM(t.overall = 0) AS l0, COUNT(t.student_id) AS done
      FROM classrooms c JOIN grade_levels g ON g.code = c.grade_code LEFT JOIN enrollments e2 ON e2.classroom_id = c.id AND e2.term_id = c.term_id
      LEFT JOIN trait_evals t ON t.student_id = e2.student_id AND t.term_id = c.term_id WHERE c.term_id = ? GROUP BY c.id ORDER BY g.sort_order, c.room_no`, term.id);
  return json({ term, level_names: LEVEL_NAME, rows: rows.map((r) => ({ ...r, l3: r.l3 || 0, l2: r.l2 || 0, l1: r.l1 || 0, l0: r.l0 || 0 })) });
}

// ส่งออก CSV สำหรับนำเข้า SGS (เลขประจำตัว ชื่อ ระดับ 8 คุณลักษณะ สรุป)
export async function traitsCsv(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  const cid = Number(url.searchParams.get('classroom_id'));
  need(cid && (await canTraits(db, user, cid, term.id)), 'ไม่มีสิทธิ์', 403);
  const rows = await all(db, `SELECT s.student_code, s.prefix, s.first_name, s.last_name, e.number, t.levels, t.overall, t.scores FROM enrollments e JOIN students s ON s.id = e.student_id
      LEFT JOIN trait_evals t ON t.student_id = s.id AND t.term_id = e.term_id WHERE e.classroom_id = ? AND e.term_id = ? AND s.status = 'active' ORDER BY e.number`, cid, term.id);
  const q = (v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
  const head = ['เลขที่', 'เลขประจำตัว', 'ชื่อ-สกุล', ...TRAIT_SET.map((t, i) => `${i + 1} ${t[0]}`), 'สรุป', ...TRAIT_SET.flatMap((t, i) => t[1].map((_, j) => `${i + 1}.${j + 1}`))];
  const lines = [head.map(q).join(',')].concat(rows.map((r) => [r.number, r.student_code, fullName(r), ...(r.levels ? JSON.parse(r.levels) : new Array(8).fill('')), r.overall ?? '', ...(r.scores ? JSON.parse(r.scores) : new Array(18).fill(''))].map(q).join(',')));
  return new Response('\ufeff' + lines.join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="traits-${cid}.csv"` } });
}

// =====================================================================================
// ยกเลิกคะแนนแบบเปลี่ยนเป็น 0 พร้อมหมายเหตุ (คืนคะแนนได้) แทนการลบ เช่น กรณีโกงพลังสมาธิ
// =====================================================================================
export async function zeroGood(env, request, user, id) {
  requireRole(user, 'director', 'goodness_approver', 'admin');
  const db = env.DB;
  await ensureUpgrades(db);
  const b = await readJson(request);
  const g = await one(db, 'SELECT id, points, orig_points, status FROM good_logs WHERE id = ?', id);
  need(g, 'ไม่พบรายการ', 404);
  if (b.restore) {
    need(g.orig_points != null, 'รายการนี้ไม่ได้ถูกยกเลิกเป็น 0');
    await run(db, 'UPDATE good_logs SET points = orig_points, orig_points = NULL, zero_note = NULL WHERE id = ?', id);
    await audit(db, user.id, 'good.restore', 'good_logs', id, { points: 0 }, { points: g.orig_points });
    return json({ ok: true, points: g.orig_points });
  }
  const note = String(b.note || '').trim().slice(0, 200);
  need(note, 'ระบุเหตุผลที่ยกเลิกคะแนน');
  need(g.orig_points == null, 'รายการนี้ยกเลิกเป็น 0 แล้ว');
  await run(db, 'UPDATE good_logs SET orig_points = points, points = 0, zero_note = ? WHERE id = ?', note, id);
  await audit(db, user.id, 'good.zero', 'good_logs', id, { points: g.points }, { points: 0, note });
  return json({ ok: true, points: 0 });
}

// =====================================================================================
// สถิติการส่งข้อมูลนักเรียน (รูป ชื่อเล่น เบอร์ พิกัด) ทุกห้อง
// =====================================================================================
export async function submitStats(env, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  const rows = await all(db, `SELECT c.id, c.label, g.sort_order, COUNT(s.id) AS students,
      SUM(s.photo_url IS NOT NULL) AS photo, SUM(s.photo_ok_at IS NOT NULL) AS photo_ok, SUM(s.nickname IS NOT NULL AND s.nickname <> '') AS nickname,
      SUM(EXISTS (SELECT 1 FROM home_places h WHERE h.student_id = s.id)) AS place,
      (SELECT group_concat(u.display_name, ', ') FROM classroom_teachers ct JOIN users u ON u.id = ct.user_id WHERE ct.classroom_id = c.id) AS advisors,
      EXISTS (SELECT 1 FROM classroom_teachers ct WHERE ct.classroom_id = c.id AND ct.user_id = ?) AS mine
      FROM classrooms c JOIN grade_levels g ON g.code = c.grade_code JOIN enrollments e ON e.classroom_id = c.id AND e.term_id = c.term_id
      JOIN students s ON s.id = e.student_id AND s.status = 'active' WHERE c.term_id = ? GROUP BY c.id ORDER BY g.sort_order, c.room_no`, user.id, term.id);
  return json({ term, rows });
}

// =====================================================================================
// พิกัดบ้าน / เยี่ยมบ้าน (โมดูล 23) ต้องมีความยินยอมของผู้ปกครอง
// =====================================================================================
const okLatLng = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && lat >= 5 && lat <= 21 && lng >= 97 && lng <= 106.5; // ประเทศไทย
async function canSeeStudent(db, user, sid, termId) {
  if (STAFF(user)) return hasRole(user, 'director', 'guidance', 'registrar') || (await isHomeroomOf(db, user.id, sid, termId));
  return !!(await one(db, 'SELECT 1 FROM students s WHERE s.id = ? AND (s.user_id = ? OR EXISTS (SELECT 1 FROM guardians g WHERE g.student_id = s.id AND g.user_id = ?))', sid, user.id, user.id));
}
export async function setHomePlace(env, request, user, sid) {
  requireUser(user);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  need(await canSeeStudent(db, user, sid, term.id), 'บันทึกได้เฉพาะของตนเอง บุตรหลาน หรือครูที่ปรึกษา', 403);
  const b = await readJson(request);
  const lat = Number(b.lat), lng = Number(b.lng);
  need(okLatLng(lat, lng), 'พิกัดไม่ถูกต้อง');
  need(b.consent === true, 'ต้องได้รับความยินยอมจากผู้ปกครองก่อนบันทึกพิกัดบ้าน');
  await run(db, `INSERT INTO home_places (student_id, lat, lng, note, consent, set_by) VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(student_id) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, note = excluded.note, consent = 1, set_by = excluded.set_by, set_at = datetime('now')`,
    sid, Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5, String(b.note || '').slice(0, 200) || null, user.id);
  await audit(db, user.id, 'home.place', 'students', sid);
  return json({ ok: true });
}
export async function deleteHomePlace(env, user, sid) {
  requireUser(user);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  need(await canSeeStudent(db, user, sid, term.id), 'ไม่มีสิทธิ์', 403);
  await run(db, 'DELETE FROM home_places WHERE student_id = ?', sid);
  await audit(db, user.id, 'home.place.delete', 'students', sid);
  return json({ ok: true });
}
export async function roomPlaces(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  const cid = Number(url.searchParams.get('classroom_id'));
  const mine = await one(db, 'SELECT 1 FROM classroom_teachers WHERE user_id = ? AND classroom_id = ?', user.id, cid);
  need(mine || hasRole(user, 'director', 'guidance'), 'ดูได้เฉพาะครูที่ปรึกษาของห้อง', 403);
  const rows = await all(db, `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, e.number, h.lat, h.lng, h.note, h.set_at,
      (SELECT MAX(v.visited_on) FROM home_visits v WHERE v.student_id = s.id) AS last_visit, (SELECT COUNT(*) FROM home_visits v WHERE v.student_id = s.id AND v.term_id = ?) AS visits
      FROM enrollments e JOIN students s ON s.id = e.student_id LEFT JOIN home_places h ON h.student_id = s.id
     WHERE e.classroom_id = ? AND e.term_id = ? AND s.status = 'active' ORDER BY e.number`, term.id, cid, term.id);
  return json({ rows: rows.map((r) => ({ ...r, name: fullName(r) })) });
}
export async function addVisit(env, request, user, sid) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await needTerm(db);
  need(await canSeeStudent(db, user, sid, term.id), 'บันทึกได้เฉพาะครูที่ปรึกษา', 403);
  const b = await readJson(request);
  const on = b.visited_on || todayTH();
  need(isDate(on) && on <= todayTH(), 'วันที่ไม่ถูกต้อง');
  const lat = b.lat == null ? null : Number(b.lat), lng = b.lng == null ? null : Number(b.lng);
  if (lat != null) need(okLatLng(lat, lng), 'พิกัดไม่ถูกต้อง');
  const id = (await run(db, 'INSERT INTO home_visits (term_id, student_id, visited_on, visited_by, lat, lng, note) VALUES (?, ?, ?, ?, ?, ?, ?)', term.id, sid, on, user.id, lat, lng, String(b.note || '').slice(0, 500) || null)).meta.last_row_id;
  await audit(db, user.id, 'home.visit', 'home_visits', id);
  return json({ ok: true, id });
}

// =====================================================================================
// ภาคเรียนก่อน: ความดีเริ่มใหม่ทุกเทอม แต่ย้อนดูได้ (นักเรียน ผู้ปกครอง เห็นเฉพาะของตน)
// =====================================================================================
export async function listTerms(env, user) {
  requireUser(user);
  const rows = await all(env.DB, 'SELECT id, year_be, term_no, starts_on, ends_on, is_current FROM academic_terms ORDER BY year_be DESC, term_no DESC');
  return json({ rows });
}
export async function termHistory(env, url, user) {
  requireUser(user);
  const db = env.DB;
  const sid = Number(url.searchParams.get('student_id'));
  const tid = Number(url.searchParams.get('term_id'));
  need(sid && tid, 'เลือกนักเรียนและภาคเรียน');
  const term = await one(db, 'SELECT id, year_be, term_no, starts_on, ends_on FROM academic_terms WHERE id = ?', tid);
  need(term, 'ไม่พบภาคเรียน', 404);
  if (!STAFF(user)) {
    const mine = await one(db, 'SELECT 1 FROM students s WHERE s.id = ? AND (s.user_id = ? OR EXISTS (SELECT 1 FROM guardians g WHERE g.student_id = s.id AND g.user_id = ?))', sid, user.id, user.id);
    need(mine, 'ไม่มีสิทธิ์', 403);
  }
  const st = await one(db, 'SELECT id, student_code, prefix, first_name, last_name FROM students WHERE id = ?', sid);
  need(st, 'ไม่พบนักเรียน', 404);
  const [room, good, att, gate, grades] = await Promise.all([
    one(db, 'SELECT c.label, e.number FROM enrollments e JOIN classrooms c ON c.id = e.classroom_id WHERE e.student_id = ? AND e.term_id = ?', sid, tid),
    all(db, "SELECT on_date, label, points FROM good_logs WHERE student_id = ? AND term_id = ? AND status = 'ok' ORDER BY on_date DESC, id DESC LIMIT 300", sid, tid),
    all(db, `SELECT s.slot = 0 AS line, k.counts_as AS k, COUNT(*) AS n FROM attendance_marks m JOIN attendance_sessions s ON s.id = m.session_id JOIN attendance_codes k ON k.code = m.code
       JOIN classrooms c ON c.id = s.classroom_id WHERE m.student_id = ? AND c.term_id = ? GROUP BY s.slot = 0, k.counts_as`, sid, tid),
    all(db, 'SELECT kind, COUNT(*) AS n FROM gate_logs WHERE student_id = ? AND term_id = ? GROUP BY kind', sid, tid),
    all(db, `SELECT sj.code, sj.name, r.grade FROM course_results r JOIN courses c ON c.id = r.course_id JOIN subjects sj ON sj.id = c.subject_id
       WHERE r.student_id = ? AND c.term_id = ? AND c.status = 'approved' ORDER BY sj.code`, sid, tid),
  ]);
  const pack = (line) => Object.fromEntries(att.filter((a) => !!a.line === line).map((a) => [a.k, a.n]));
  return json({ term, student: { id: st.id, student_code: st.student_code, name: fullName(st) }, room, good_total: good.reduce((a, g) => a + g.points, 0), good, line: pack(true), periods: pack(false), gate: Object.fromEntries(gate.map((g) => [g.kind, g.n])), grades });
}

export { HttpError };

// =====================================================================================
// ยอดเช็คชื่อสะสมทั้งภาคเรียน (หน้าสรุปหลังบันทึก): นับไว้ในตาราง att_counts ถึง "เมื่อวาน" ทุกคืน
// หน้าเช็คชื่ออ่านยอดที่นับไว้ + เฉพาะรอบเช็คหลังวันนั้นของห้องนี้ (อ่านคงที่ราว 400 แถว ไม่โตตามจำนวนวันในเทอม)
// แก้/เพิ่ม/ลบการเช็คของวันที่นับแล้ว: ทริกเกอร์ปรับยอดให้เอง (ทุกทาง: ครู ประตู ย้อนหลัง)
// =====================================================================================
export async function attCountsNightly(db, today = todayTH()) {
  await ensureUpgrades(db);
  const term = await currentTerm(db);
  if (!term) return null;
  const meta = await one(db, 'SELECT through FROM att_counts_meta WHERE term_id = ?', term.id);
  const from = meta ? meta.through : addDays(term.starts_on, -1);
  const to = [addDays(today, -1), term.ends_on].sort()[0];
  if (to <= from) return { term_id: term.id, through: from, added: 0 };
  const r = await db.batch([
    db.prepare(
      `INSERT INTO att_counts (term_id, student_id, kind, code, n)
       SELECT ?, m.student_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END AS k, m.code, COUNT(*) AS n
         FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id AND r.term_id = ?
         JOIN attendance_marks m ON m.session_id = a.id
        WHERE a.on_date > ? AND a.on_date <= ? AND a.on_date >= ?
        GROUP BY m.student_id, k, m.code
       ON CONFLICT(term_id, student_id, kind, code) DO UPDATE SET n = n + excluded.n`,
    ).bind(term.id, term.id, from, to, term.starts_on),
    db.prepare(
      `INSERT INTO att_counts_meta (term_id, starts_on, through) VALUES (?, ?, ?)
       ON CONFLICT(term_id) DO UPDATE SET through = excluded.through, built_at = datetime('now')`,
    ).bind(term.id, term.starts_on, to),
  ]);
  return { term_id: term.id, through: to, added: r[0].meta.changes };
}

// ยอดสะสมรายคนของห้อง: { student_id: { code: n } } (slot 0 = เข้าแถว, อื่น = คาบเรียนทุกวิชา)
export async function attStats(db, term, classroomId, lineup) {
  const kind = lineup ? 'L' : 'P';
  const meta = await one(db, 'SELECT through FROM att_counts_meta WHERE term_id = ?', term.id);
  const stats = {};
  const add = (rows) => { for (const r of rows) if (r.n) { const s = (stats[r.student_id] ||= {}); s[r.code] = (s[r.code] || 0) + r.n; } };
  if (!meta) {
    // ยังไม่ได้นับ (คืนแรกหลังติดตั้ง): นับตรงทั้งเทอมแบบเดิม
    add(await all(db,
      `SELECT m.student_id, m.code, COUNT(*) AS n FROM attendance_marks m JOIN attendance_sessions a ON a.id = m.session_id
        WHERE a.on_date BETWEEN ? AND ? AND ${lineup ? 'a.slot = 0' : 'a.slot > 0'}
          AND m.student_id IN (SELECT student_id FROM enrollments WHERE classroom_id = ?)
        GROUP BY m.student_id, m.code`, term.starts_on, term.ends_on, classroomId));
    return stats;
  }
  const [counted, fresh] = await Promise.all([
    all(db, `SELECT student_id, code, n FROM att_counts WHERE term_id = ? AND kind = ? AND n <> 0
               AND student_id IN (SELECT student_id FROM enrollments WHERE classroom_id = ?)`, term.id, kind, classroomId),
    all(db, `SELECT m.student_id, m.code, COUNT(*) AS n FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
              WHERE a.classroom_id = ? AND a.on_date > ? AND a.on_date <= ? AND ${lineup ? 'a.slot = 0' : 'a.slot > 0'}
              GROUP BY m.student_id, m.code`, classroomId, meta.through, term.ends_on),
  ]);
  add(counted); add(fresh);
  return stats;
}
