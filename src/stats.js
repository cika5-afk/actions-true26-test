// สรุปเช็คชื่อแบบแดชบอร์ดของระบบเดิม (Dashboard.html ของ Actions2026)
// คำนวณด้วย GROUP BY ไม่กี่คำสั่ง เพื่อไม่ให้เกินเวลาของ Worker แม้มีนักเรียนหลายพันคน
import { all, one, currentTerm } from './db.js';
import { requireUser, hasRole } from './auth.js';
import { json, need, isDate, todayTH } from './util.js';

const staffOnly = (user) => {
  requireUser(user);
  need(user.kind === 'staff', 'สำหรับครูและบุคลากร', 403);
};
const wd = (d) => { const x = new Date(d + 'T00:00:00Z').getUTCDay(); return x === 0 ? 7 : x; };

// ภาพรวมวันเดียว + สะสมทั้งภาคเรียนถึงวันนั้น (เสาธง และรายคาบ)
export async function overview(env, url, user) {
  staffOnly(user);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null });
  const date = url.searchParams.get('date') || todayTH();
  need(isDate(date), 'วันที่ไม่ถูกต้อง');
  const [rooms, grades, slots, day, cum, days, per, tt, hol] = await db.batch([
    db.prepare(`SELECT c.id, c.label, c.grade_code AS grade, c.room_no,
                       (SELECT COUNT(*) FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.classroom_id = c.id AND e.term_id = c.term_id AND s.status = 'active') AS total
                  FROM classrooms c LEFT JOIN grade_levels gl ON gl.code = c.grade_code
                 WHERE c.term_id = ? ORDER BY gl.sort_order, c.room_no`).bind(term.id),
    db.prepare('SELECT code, label FROM grade_levels ORDER BY sort_order'),
    db.prepare('SELECT slot, label, starts, ends FROM period_slots WHERE term_id = ? ORDER BY slot').bind(term.id),
    // เสาธงวันนี้ รายห้อง × สถานะ
    db.prepare(`SELECT a.classroom_id AS cid, a.taken_at, u.display_name AS by, m.code, COUNT(m.student_id) AS n
                  FROM attendance_sessions a LEFT JOIN users u ON u.id = a.taken_by LEFT JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.on_date = ? AND a.slot = 0 GROUP BY a.classroom_id, m.code`).bind(date),
    // เสาธงสะสมทั้งภาคเรียน รายห้อง × สถานะ
    db.prepare(`SELECT a.classroom_id AS cid, m.code, COUNT(*) AS n
                  FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.slot = 0 AND a.on_date BETWEEN ? AND ? GROUP BY a.classroom_id, m.code`).bind(term.starts_on, date),
    db.prepare(`SELECT COUNT(DISTINCT on_date) AS n FROM attendance_sessions WHERE slot = 0 AND on_date BETWEEN ? AND ?`).bind(term.starts_on, date),
    // รายคาบของวันนี้
    db.prepare(`SELECT a.classroom_id AS cid, a.slot, u.display_name AS by,
                       SUM(CASE WHEN m.code = 2 THEN 1 ELSE 0 END) AS absent, SUM(CASE WHEN m.code IN (3, 7) THEN 1 ELSE 0 END) AS late, COUNT(m.student_id) AS n
                  FROM attendance_sessions a LEFT JOIN users u ON u.id = a.taken_by LEFT JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.on_date = ? AND a.slot > 0 GROUP BY a.id`).bind(date),
    db.prepare(`SELECT t.classroom_id AS cid, t.slot, sb.code, sb.name, u.display_name AS teacher
                  FROM timetable_entries t LEFT JOIN subjects sb ON sb.id = t.subject_id LEFT JOIN users u ON u.id = t.teacher_id
                 WHERE t.term_id = ? AND t.weekday = ?`).bind(term.id, wd(date)),
    db.prepare('SELECT label FROM holidays WHERE term_id = ? AND on_date = ?').bind(term.id, date),
  ]);
  const pack = (rows) => {
    const o = {};
    for (const r of rows) { const x = (o[r.cid] ||= { c: {} }); if (r.code != null) x.c[r.code] = r.n; if (r.by) { x.by = r.by; x.at = r.taken_at; } }
    return o;
  };
  return json({
    term, date, weekday: wd(date), holiday: hol.results[0]?.label || null,
    rooms: rooms.results, grades: grades.results, slots: slots.results,
    day: pack(day.results), cum: pack(cum.results), days: days.results[0]?.n || 0,
    periods: per.results, timetable: tt.results,
  });
}

// สรุปเสาธงสะสมรายนักเรียน (แท็บ "ขาดเข้าแถว" และค้นหารายบุคคล)
export async function students(env, url, user) {
  staffOnly(user);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ rows: [] });
  const to = url.searchParams.get('to') || todayTH();
  need(isDate(to), 'วันที่ไม่ถูกต้อง');
  const [list, marks] = await db.batch([
    db.prepare(`SELECT s.id, s.student_code AS code, COALESCE(s.prefix, '') || s.first_name || ' ' || s.last_name AS name, s.photo_url AS photo,
                       c.id AS cid, c.label AS room, e.number AS no
                  FROM enrollments e JOIN students s ON s.id = e.student_id JOIN classrooms c ON c.id = e.classroom_id LEFT JOIN grade_levels gl ON gl.code = c.grade_code
                 WHERE e.term_id = ? AND s.status = 'active' ORDER BY gl.sort_order, c.room_no, e.number`).bind(term.id),
    db.prepare(`SELECT m.student_id AS sid, m.code, COUNT(*) AS n
                  FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.slot = 0 AND a.on_date BETWEEN ? AND ? GROUP BY m.student_id, m.code`).bind(term.starts_on, to),
  ]);
  const by = new Map();
  for (const r of marks.results) { const o = by.get(r.sid) || {}; o[r.code] = r.n; by.set(r.sid, o); }
  return json({ term, to, rows: list.results.map((s) => ({ ...s, c: by.get(s.id) || {} })) });
}

const boss = (u) => hasRole(u, 'director', 'registrar', 'discipline', 'timetable');
const range = (url, term) => {
  const to = url.searchParams.get('to') || todayTH();
  const from = url.searchParams.get('from') || term.starts_on;
  need(isDate(from) && isDate(to) && from <= to, 'ช่วงวันที่ไม่ถูกต้อง');
  return [from < term.starts_on ? term.starts_on : from, to];
};

// วิเคราะห์ช่วงวัน (แท็บ ผู้บริหาร / ต้องดูแล / การ์ดผู้ปกครอง): รวมต่อคน + รายวัน + วันขาด
export async function rangeStats(env, url, user) {
  staffOnly(user);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null });
  const [from, to] = range(url, term);
  const [list, marks, absd, pabs, daily, wdays, gm, hol] = await db.batch([
    db.prepare(`SELECT s.id, s.student_code AS code, COALESCE(s.prefix, '') || s.first_name || ' ' || s.last_name AS name, s.photo_url AS photo,
                       c.id AS cid, c.label AS room, c.grade_code AS grade, e.number AS no
                  FROM enrollments e JOIN students s ON s.id = e.student_id JOIN classrooms c ON c.id = e.classroom_id LEFT JOIN grade_levels gl ON gl.code = c.grade_code
                 WHERE e.term_id = ? AND s.status = 'active' ORDER BY gl.sort_order, c.room_no, e.number`).bind(term.id),
    db.prepare(`SELECT m.student_id AS sid, m.code, COUNT(*) AS n FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.slot = 0 AND a.on_date BETWEEN ? AND ? GROUP BY m.student_id, m.code`).bind(from, to),
    db.prepare(`SELECT m.student_id AS sid, a.on_date AS d FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.slot = 0 AND m.code = 2 AND a.on_date BETWEEN ? AND ? ORDER BY a.on_date`).bind(from, to),
    db.prepare(`SELECT m.student_id AS sid, COUNT(*) AS n FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.slot > 0 AND m.code = 2 AND a.on_date BETWEEN ? AND ? GROUP BY m.student_id`).bind(from, to),
    db.prepare(`SELECT a.on_date AS d, SUM(CASE WHEN m.code IN (1, 6, 4, 5) THEN 1 ELSE 0 END) AS p, COUNT(m.student_id) AS n, COUNT(DISTINCT a.classroom_id) AS rooms
                  FROM attendance_sessions a LEFT JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.slot = 0 AND a.on_date BETWEEN ? AND ? GROUP BY a.on_date ORDER BY a.on_date`).bind(from, to),
    db.prepare(`SELECT CAST(strftime('%w', a.on_date) AS INTEGER) AS w, COUNT(*) AS n FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.slot = 0 AND m.code = 2 AND a.on_date BETWEEN ? AND ? GROUP BY w`).bind(from, to),
    // ประตูบันทึกสาย/กัก แต่ครูประจำชั้นเช็คว่ามา
    db.prepare(`SELECT COUNT(*) AS n FROM gate_logs g JOIN enrollments e ON e.student_id = g.student_id AND e.term_id = ?
                  JOIN attendance_sessions a ON a.classroom_id = e.classroom_id AND a.on_date = g.on_date AND a.slot = 0
                  JOIN attendance_marks m ON m.session_id = a.id AND m.student_id = g.student_id
                 WHERE g.on_date BETWEEN ? AND ? AND m.code IN (1, 6)`).bind(term.id, from, to),
    db.prepare('SELECT on_date AS d FROM holidays WHERE term_id = ? AND on_date BETWEEN ? AND ?').bind(term.id, from, to),
  ]);
  const C = new Map(), A = new Map(), P = new Map(pabs.results.map((r) => [r.sid, r.n]));
  for (const r of marks.results) { const o = C.get(r.sid) || {}; o[r.code] = r.n; C.set(r.sid, o); }
  for (const r of absd.results) { const o = A.get(r.sid) || []; o.push(r.d); A.set(r.sid, o); }
  const holidays = new Set(hol.results.map((h) => h.d));
  return json({
    term, from, to,
    days: daily.results.map((d) => d.d).filter((d) => !holidays.has(d)),
    daily: daily.results, wd: wdays.results, gateMis: gm.results[0]?.n || 0,
    students: list.results.map((s) => ({ ...s, c: C.get(s.id) || {}, pa: P.get(s.id) || 0, ad: A.get(s.id) || [] })),
  });
}

// รายสัปดาห์ของห้องเดียว: สถานะเข้าแถวรายวัน + ขาดคาบเรียนรายวัน
export async function week(env, url, user) {
  staffOnly(user);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null });
  const cid = Number(url.searchParams.get('classroom_id'));
  need(cid, 'เลือกห้อง');
  const [from, to] = range(url, term);
  const [list, line, per] = await db.batch([
    db.prepare(`SELECT s.id, s.student_code AS code, COALESCE(s.prefix, '') || s.first_name || ' ' || s.last_name AS name, e.number AS no
                  FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.classroom_id = ? AND e.term_id = ? AND s.status = 'active' ORDER BY e.number`).bind(cid, term.id),
    db.prepare(`SELECT m.student_id AS sid, a.on_date AS d, m.code FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.classroom_id = ? AND a.slot = 0 AND a.on_date BETWEEN ? AND ?`).bind(cid, from, to),
    db.prepare(`SELECT m.student_id AS sid, a.on_date AS d, SUM(CASE WHEN m.code = 2 THEN 1 ELSE 0 END) AS ab, COUNT(*) AS n
                  FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.classroom_id = ? AND a.slot > 0 AND a.on_date BETWEEN ? AND ? GROUP BY m.student_id, a.on_date`).bind(cid, from, to),
  ]);
  return json({ from, to, students: list.results, line: line.results, per: per.results });
}

// สถิติครู: เช็คชื่อคาบสอนตามตารางสอน + เช็คเข้าแถวห้องประจำชั้น
export async function teachers(env, url, user) {
  staffOnly(user);
  need(boss(user), 'สำหรับผู้บริหาร / หัวหน้างาน', 403);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null });
  const [from, to] = range(url, term);
  const [staff, days, perW, done, hr, hrDone, hol] = await db.batch([
    db.prepare(`SELECT u.id, u.display_name AS name, sp.staff_code AS code, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS grp, sp.photo_url AS photo
                  FROM users u JOIN staff_profiles sp ON sp.user_id = u.id WHERE u.kind = 'staff' AND u.status != 'disabled' ORDER BY (SELECT label FROM subject_groups WHERE code = sp.group_code), sp.staff_code`),
    db.prepare(`SELECT DISTINCT on_date AS d FROM attendance_sessions WHERE slot = 0 AND on_date BETWEEN ? AND ?`).bind(from, to),
    db.prepare(`SELECT teacher_id AS tid, weekday AS w, COUNT(*) AS n FROM timetable_entries WHERE term_id = ? AND teacher_id IS NOT NULL GROUP BY teacher_id, weekday`).bind(term.id),
    db.prepare(`SELECT t.teacher_id AS tid, COUNT(DISTINCT a.id) AS n FROM timetable_entries t
                  JOIN attendance_sessions a ON a.classroom_id = t.classroom_id AND a.slot = t.slot AND CAST(strftime('%w', a.on_date) AS INTEGER) = t.weekday % 7
                 WHERE t.term_id = ? AND a.on_date BETWEEN ? AND ? GROUP BY t.teacher_id`).bind(term.id, from, to),
    db.prepare(`SELECT ct.user_id AS tid, GROUP_CONCAT(c.label, ', ') AS rooms, COUNT(*) AS k FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE c.term_id = ? GROUP BY ct.user_id`).bind(term.id),
    db.prepare(`SELECT ct.user_id AS tid, COUNT(DISTINCT a.id) AS n FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id
                  JOIN attendance_sessions a ON a.classroom_id = ct.classroom_id AND a.slot = 0 AND a.on_date BETWEEN ? AND ?
                 WHERE c.term_id = ? GROUP BY ct.user_id`).bind(from, to, term.id),
    db.prepare('SELECT on_date AS d FROM holidays WHERE term_id = ? AND on_date BETWEEN ? AND ?').bind(term.id, from, to),
  ]);
  const holidays = new Set(hol.results.map((h) => h.d));
  const dayList = days.results.map((d) => d.d).filter((d) => !holidays.has(d));
  const cntW = {};
  for (const d of dayList) { const w = wd(d); cntW[w] = (cntW[w] || 0) + 1; }
  const sched = new Map();
  for (const r of perW.results) sched.set(r.tid, (sched.get(r.tid) || 0) + r.n * (cntW[r.w] || 0));
  const D = new Map(done.results.map((r) => [r.tid, r.n])), H = new Map(hr.results.map((r) => [r.tid, r])), HD = new Map(hrDone.results.map((r) => [r.tid, r.n]));
  const rows = staff.results.map((s) => ({
    ...s, sched: sched.get(s.id) || 0, done: Math.min(D.get(s.id) || 0, sched.get(s.id) || 0),
    rooms: H.get(s.id)?.rooms || '', hrNeed: (H.get(s.id)?.k || 0) * dayList.length, hrDone: HD.get(s.id) || 0,
  })).filter((r) => r.sched || r.hrNeed);
  return json({ from, to, days: dayList.length, rows });
}

// รายงานเวลาเรียนรายวิชา / มส. ของครูหนึ่งคน
export async function msReport(env, url, user) {
  staffOnly(user);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null });
  const [from, to] = range(url, term);
  const t = url.searchParams.get('teacher');
  const tid = t && t !== 'me' ? Number(t) : user.id;
  need(tid === user.id || boss(user), 'ดูได้เฉพาะรายวิชาของตนเอง', 403);
  const [groups, sess, marks, people] = await db.batch([
    db.prepare(`SELECT DISTINCT t.subject_id AS sub, t.classroom_id AS cid, sb.code, sb.name, c.label AS room
                  FROM timetable_entries t LEFT JOIN subjects sb ON sb.id = t.subject_id JOIN classrooms c ON c.id = t.classroom_id LEFT JOIN grade_levels gl ON gl.code = c.grade_code
                 WHERE t.term_id = ? AND t.teacher_id = ? ORDER BY sb.code, gl.sort_order, c.room_no`).bind(term.id, tid),
    db.prepare(`SELECT t.subject_id AS sub, t.classroom_id AS cid, COUNT(DISTINCT a.id) AS n FROM timetable_entries t
                  JOIN attendance_sessions a ON a.classroom_id = t.classroom_id AND a.slot = t.slot AND CAST(strftime('%w', a.on_date) AS INTEGER) = t.weekday % 7
                 WHERE t.term_id = ? AND t.teacher_id = ? AND a.on_date BETWEEN ? AND ? GROUP BY t.subject_id, t.classroom_id`).bind(term.id, tid, from, to),
    db.prepare(`SELECT t.subject_id AS sub, t.classroom_id AS cid, m.student_id AS sid, m.code, COUNT(*) AS n FROM timetable_entries t
                  JOIN attendance_sessions a ON a.classroom_id = t.classroom_id AND a.slot = t.slot AND CAST(strftime('%w', a.on_date) AS INTEGER) = t.weekday % 7
                  JOIN attendance_marks m ON m.session_id = a.id
                 WHERE t.term_id = ? AND t.teacher_id = ? AND a.on_date BETWEEN ? AND ? GROUP BY t.subject_id, t.classroom_id, m.student_id, m.code`).bind(term.id, tid, from, to),
    db.prepare(`SELECT s.id, s.student_code AS code, COALESCE(s.prefix, '') || s.first_name || ' ' || s.last_name AS name, e.classroom_id AS cid, e.number AS no
                  FROM enrollments e JOIN students s ON s.id = e.student_id
                 WHERE e.term_id = ? AND s.status = 'active' AND e.classroom_id IN (SELECT classroom_id FROM timetable_entries WHERE term_id = ? AND teacher_id = ?) ORDER BY e.number`).bind(term.id, term.id, tid),
  ]);
  const N = new Map(sess.results.map((r) => [r.sub + '|' + r.cid, r.n]));
  const M = new Map();
  for (const r of marks.results) { const k = r.sub + '|' + r.cid + '|' + r.sid; const o = M.get(k) || {}; o[r.code] = r.n; M.set(k, o); }
  const teachersList = boss(user)
    ? (await all(db, `SELECT DISTINCT u.id, u.display_name AS name FROM timetable_entries t JOIN users u ON u.id = t.teacher_id WHERE t.term_id = ? ORDER BY u.display_name`, term.id))
    : [];
  const me = await one(db, 'SELECT display_name AS name FROM users WHERE id = ?', tid);
  return json({
    from, to, teacher: { id: tid, name: me?.name || '' }, teachers: teachersList,
    groups: groups.results.map((g) => ({
      ...g, sessions: N.get(g.sub + '|' + g.cid) || 0,
      students: people.results.filter((p) => p.cid === g.cid).map((p) => ({ ...p, c: M.get(g.sub + '|' + g.cid + '|' + p.id) || {} })),
    })),
  });
}

// รายงานของฉัน (ครู): คาบสอนที่เช็คแล้ว/ยังไม่เช็ค + การเช็คเข้าแถวห้องที่ปรึกษา + แนวโน้มรายสัปดาห์
export async function mine(env, url, user) {
  staffOnly(user);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null });
  const to = url.searchParams.get('to') || todayTH();
  need(isDate(to), 'วันที่ไม่ถูกต้อง');
  const [days, hol, tt, sess, hr, hrSess, trend] = await db.batch([
    db.prepare('SELECT DISTINCT on_date AS d FROM attendance_sessions WHERE slot = 0 AND on_date BETWEEN ? AND ? ORDER BY on_date').bind(term.starts_on, to),
    db.prepare('SELECT on_date AS d FROM holidays WHERE term_id = ?').bind(term.id),
    db.prepare(`SELECT t.weekday AS w, t.slot, t.classroom_id AS cid, c.label AS room, sb.code, sb.name FROM timetable_entries t
                  JOIN classrooms c ON c.id = t.classroom_id LEFT JOIN subjects sb ON sb.id = t.subject_id WHERE t.term_id = ? AND t.teacher_id = ?`).bind(term.id, user.id),
    db.prepare(`SELECT DISTINCT a.classroom_id AS cid, a.on_date AS d, a.slot FROM timetable_entries t
                  JOIN attendance_sessions a ON a.classroom_id = t.classroom_id AND a.slot = t.slot AND CAST(strftime('%w', a.on_date) AS INTEGER) = t.weekday % 7
                 WHERE t.term_id = ? AND t.teacher_id = ? AND a.on_date BETWEEN ? AND ?`).bind(term.id, user.id, term.starts_on, to),
    db.prepare(`SELECT c.id, c.label FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE ct.user_id = ? AND c.term_id = ?`).bind(user.id, term.id),
    db.prepare(`SELECT a.classroom_id AS cid, a.on_date AS d FROM attendance_sessions a
                 WHERE a.slot = 0 AND a.on_date BETWEEN ? AND ? AND a.classroom_id IN (SELECT ct.classroom_id FROM classroom_teachers ct WHERE ct.user_id = ?)`).bind(term.starts_on, to, user.id),
    db.prepare(`SELECT a.classroom_id AS cid, MIN(a.on_date) AS d, SUM(CASE WHEN m.code IN (1, 6, 4, 5) THEN 1 ELSE 0 END) AS p, COUNT(m.student_id) AS n
                  FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id
                 WHERE a.slot = 0 AND a.on_date BETWEEN ? AND ? AND a.classroom_id IN (SELECT ct.classroom_id FROM classroom_teachers ct WHERE ct.user_id = ?)
                 GROUP BY a.classroom_id, strftime('%Y-%W', a.on_date) ORDER BY d`).bind(term.starts_on, to, user.id),
  ]);
  const H = new Set(hol.results.map((h) => h.d));
  return json({
    term, to, days: days.results.map((d) => d.d).filter((d) => !H.has(d)),
    timetable: tt.results, sessions: sess.results, homerooms: hr.results, hrSessions: hrSess.results, trend: trend.results,
  });
}
