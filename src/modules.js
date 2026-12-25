// โมดูลรุ่น 0.4: ลาครูและสอนแทน · ใบลานักเรียน · เคสสาย/กักแถวซ้ำ (N22) · ชุมนุม · ข่าว/E-Office/แจ้งเตือน
// ธนาคารขยะ · ครูเข้าแถว · กระดานความดีสาธารณะ · ระบบเสริม (พลังสมาธิ)
import { all, one, run, audit, currentTerm, getSetting, getRules, getStageRules, stageGroup } from './db.js';
import { hasRole, requireUser, requireRole } from './auth.js';
import { gradeBadges } from './grades.js';
import { syncWeb } from './website.js';
import { chatUnread } from './chat.js';
import { HttpError, json, need, readJson, isDate, todayTH, addDays, chunk, randomToken, encryptSecret, decryptSecret, safeEqual, b64url } from './util.js';

const STAFF = (u) => u && u.kind === 'staff';
const fullName = (s) => `${s.prefix || ''}${s.first_name} ${s.last_name}`;
const weekdayOf = (date) => ((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1; // 1 = จันทร์
async function needTerm(db) {
  const t = await currentTerm(db);
  need(t, 'ยังไม่มีภาคเรียนปัจจุบัน แจ้งผู้ดูแลระบบ', 409);
  return t;
}
import { notify, usersWithRole, pendingClubMoves, myClubMove } from './requests.js';
export { createLeave, listLeave, decideLeave, cancelLeave, leaveCover, leaveDays, createStudentLeave, listStudentLeave, decideStudentLeave, leaveMap,
  createExit, listExit, gateExit, requestClubMove, decideClubMove, listFlag, bookFlag, decideFlag, cancelFlag, listTravel, saveTravel, cancelTravel } from './requests.js';

// =====================================================================================
// สอนแทน (ใบลาอยู่ใน requests.js)
// =====================================================================================
export async function assignSubstitute(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const b = await readJson(request);
  const e = await one(db, 'SELECT * FROM timetable_entries WHERE id = ?', b.timetable_entry_id);
  need(e && e.teacher_id, 'ไม่พบคาบในตารางสอน', 404);
  need(isDate(b.on_date) && weekdayOf(b.on_date) === e.weekday, 'วันที่ไม่ตรงกับวันในตารางสอน');
  const self = Number(b.substitute_id) === user.id && !b.leave_id; // ครูรับสอนแทนเอง (เช่น แลกคาบ)
  need(self || e.teacher_id === user.id || hasRole(user, 'director', 'timetable', 'subject_head'), 'ไม่มีสิทธิ์มอบหมายสอนแทนคาบนี้', 403);
  const sub = await one(db, "SELECT u.id, u.display_name FROM users u WHERE u.id = ? AND u.kind = 'staff' AND u.status = 'active'", b.substitute_id);
  need(sub, 'ไม่พบครูสอนแทน', 404);
  const busy = await one(db, 'SELECT 1 FROM timetable_entries WHERE term_id = ? AND teacher_id = ? AND weekday = ? AND slot = ?', e.term_id, sub.id, e.weekday, e.slot);
  need(!busy, `${sub.display_name} มีคาบสอนของตัวเองในคาบนี้`, 409);
  if (b.leave_id) {
    const l = await one(db, "SELECT * FROM requests WHERE id = ? AND kind = 'staff_leave'", b.leave_id);
    need(l && l.user_id === e.teacher_id && b.on_date >= l.starts_on && b.on_date <= l.ends_on, 'ใบลาไม่ตรงกับคาบนี้');
  }
  let id;
  try {
    id = (await run(db, `INSERT INTO substitutions (term_id, on_date, timetable_entry_id, owner_id, substitute_id, request_id, source, assigned_by, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      e.term_id, b.on_date, e.id, e.teacher_id, sub.id, b.leave_id || null, self ? 'self' : 'assigned', user.id, b.note || null)).meta.last_row_id;
  } catch (err) {
    const m = String(err && err.message);
    if (m.includes('substitute_same_group')) throw new HttpError(409, 'ลากิจหรือไปราชการ ต้องให้ครูต่างกลุ่มสาระสอนแทน');
    if (/UNIQUE|constraint/i.test(m)) throw new HttpError(409, 'คาบนี้มีครูสอนแทนแล้ว');
    throw err;
  }
  const c = await one(db, 'SELECT c.label FROM classrooms c WHERE c.id = ?', e.classroom_id);
  await notify(db, [sub.id], 'substitute', `สอนแทน ${c.label} คาบ ${e.slot} วันที่ ${b.on_date}`, null, 'substitutions', id, user.id);
  await audit(db, user.id, 'substitute.assign', 'substitutions', id, undefined, { entry: e.id, on_date: b.on_date, substitute: sub.id });
  return json({ ok: true, id });
}

export async function mySubstitutions(env, url, user) {
  requireUser(user);
  const db = env.DB;
  const from = url.searchParams.get('from') || todayTH();
  const rows = await all(db,
    `SELECT x.id, x.on_date, x.status, x.request_id AS leave_id, t.slot, t.classroom_id, c.label AS classroom, sb.code, sb.name, o.display_name AS owner,
            (SELECT a.taken_at FROM attendance_sessions a WHERE a.classroom_id = t.classroom_id AND a.on_date = x.on_date AND a.slot = t.slot) AS taken_at
       FROM substitutions x JOIN timetable_entries t ON t.id = x.timetable_entry_id JOIN classrooms c ON c.id = t.classroom_id
       LEFT JOIN subjects sb ON sb.id = t.subject_id JOIN users o ON o.id = x.owner_id
      WHERE x.substitute_id = ? AND x.on_date >= ? AND x.status <> 'cancelled' ORDER BY x.on_date, t.slot`, user.id, from);
  await run(db, "UPDATE substitutions SET seen_at = datetime('now') WHERE substitute_id = ? AND seen_at IS NULL", user.id);
  return json({ rows });
}

export async function cancelSubstitution(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const x = await one(db, 'SELECT * FROM substitutions WHERE id = ?', id);
  need(x, 'ไม่พบรายการ', 404);
  need(x.owner_id === user.id || x.assigned_by === user.id || hasRole(user, 'director', 'timetable'), 'ไม่มีสิทธิ์', 403);
  need(x.status === 'assigned', 'สอนไปแล้วหรือยกเลิกแล้ว', 409);
  await run(db, "UPDATE substitutions SET status = 'cancelled', cancelled_by = ?, cancelled_at = datetime('now') WHERE id = ?", user.id, id);
  await audit(db, user.id, 'substitute.cancel', 'substitutions', id);
  return json({ ok: true });
}

// ใครเช็คชื่อคาบนี้ได้: ครูตามตาราง ครูสอนแทนของวันนั้น ครูประจำชั้น(ถ้าไม่มีตาราง) กิจการนักเรียน ผู้ดูแล
export async function periodMarker(db, user, classroomId, date, slot) {
  if (hasRole(user, 'discipline')) return { ok: true };
  const c = await one(db, 'SELECT term_id FROM classrooms WHERE id = ?', classroomId);
  if (!c) return { ok: false };
  const entries = await all(db, 'SELECT id, teacher_id FROM timetable_entries WHERE term_id = ? AND classroom_id = ? AND weekday = ? AND slot = ?', c.term_id, classroomId, weekdayOf(date), slot);
  if (!entries.length) return { ok: user.roles.includes('teacher'), no_timetable: true };
  if (entries.some((e) => e.teacher_id === user.id)) return { ok: true, owner: true };
  const sub = await one(db, `SELECT id FROM substitutions WHERE on_date = ? AND substitute_id = ? AND status <> 'cancelled' AND timetable_entry_id IN (${entries.map(() => '?').join(',')})`, date, user.id, ...entries.map((e) => e.id));
  return sub ? { ok: true, substitution_id: sub.id } : { ok: false };
}

// =====================================================================================
// เคสสาย/กักแถวซ้ำ (N22): ครบ X ครั้งต่อเดือน เปิดเคสให้ฝ่ายวินัยตรวจก่อนหักคะแนน
// =====================================================================================
export async function disciplineCases(env, url, user) {
  requireRole(user, 'discipline', 'director');
  const db = env.DB;
  const term = await needTerm(db);
  const month = url.searchParams.get('month') || todayTH().slice(0, 7);
  need(/^\d{4}-\d{2}$/.test(month), 'เดือนไม่ถูกต้อง');
  // เกณฑ์แยก ป./ม.: ประถมปิดเคสกักแถวได้ ส่วนมัธยมเปิดตามจำนวนครั้ง
  const rules = await getStageRules(db, term.id, 'detention');
  const on = (r) => r.enabled !== false;
  const everyOf = (r) => Number(r.repeat_case_every || 5);
  const rule = on(rules.secondary) || !on(rules.primary) ? rules.secondary : rules.primary;
  const every = everyOf(rule);
  const active = ['primary', 'secondary'].filter((g) => on(rules[g]));
  if (active.length) {
    const minEvery = Math.min(...active.map((g) => everyOf(rules[g])));
    const hits = await all(db, `SELECT g.student_id, COUNT(*) AS n, gl.stage FROM gate_logs g
        LEFT JOIN enrollments e ON e.student_id = g.student_id AND e.term_id = g.term_id
        LEFT JOIN classrooms c ON c.id = e.classroom_id LEFT JOIN grade_levels gl ON gl.code = c.grade_code
       WHERE g.term_id = ? AND substr(g.on_date, 1, 7) = ? GROUP BY g.student_id HAVING n >= ?`, term.id, month, minEvery);
    const due = hits.filter((h) => { const r = rules[stageGroup(h.stage)]; return on(r) && h.n >= everyOf(r); });
    if (due.length) await db.batch(due.map((h) => db.prepare(`INSERT INTO discipline_cases (term_id, student_id, month, rule, times) VALUES (?, ?, ?, 'N22', ?)
      ON CONFLICT(term_id, student_id, month, rule) DO UPDATE SET times = excluded.times`).bind(term.id, h.student_id, month, h.n)));
  }
  const rows = await all(db,
    `SELECT d.*, s.student_code, s.prefix, s.first_name, s.last_name, c.label AS classroom,
            (SELECT COUNT(*) FROM gate_logs g WHERE g.student_id = d.student_id AND substr(g.on_date,1,7) = d.month AND g.kind = 'late') AS late,
            (SELECT COUNT(*) FROM gate_logs g WHERE g.student_id = d.student_id AND substr(g.on_date,1,7) = d.month AND g.kind = 'detention') AS detention
       FROM discipline_cases d JOIN students s ON s.id = d.student_id
       LEFT JOIN enrollments e ON e.student_id = d.student_id AND e.term_id = d.term_id LEFT JOIN classrooms c ON c.id = e.classroom_id
      WHERE d.term_id = ? AND d.month = ? ORDER BY d.status = 'open' DESC, d.times DESC`, term.id, month);
  const stages = Object.fromEntries(['primary', 'secondary'].map((g) => [g, { enabled: on(rules[g]), every: everyOf(rules[g]), points: Number(rules[g].repeat_case_points || -20) }]));
  return json({ month, every, points: Number(rule.repeat_case_points || -20), stages, rows: rows.map((r) => ({ ...r, name: fullName(r) })) });
}

export async function decideCase(env, request, user, id) {
  requireRole(user, 'discipline', 'director');
  const db = env.DB;
  const { approve, note } = await readJson(request);
  const d = await one(db, 'SELECT * FROM discipline_cases WHERE id = ?', id);
  need(d, 'ไม่พบเคส', 404);
  need(d.status === 'open', 'เคสนี้ตัดสินแล้ว', 409);
  let goodId = null;
  if (approve) {
    const st = await one(db, `SELECT gl.stage FROM enrollments e JOIN classrooms c ON c.id = e.classroom_id JOIN grade_levels gl ON gl.code = c.grade_code
      WHERE e.student_id = ? AND e.term_id = ?`, d.student_id, d.term_id);
    const rule = await getRules(db, d.term_id, 'detention', st?.stage);
    const pts = Number(rule.repeat_case_points || -20);
    goodId = (await run(db, "INSERT INTO good_logs (term_id, student_id, label, points, note, on_date, status, given_by, source) VALUES (?, ?, ?, ?, ?, ?, 'ok', ?, 'system')",
      d.term_id, d.student_id, `มาสาย/กักแถวซ้ำ ${d.times} ครั้ง (${d.month})`, pts, note || 'N22', todayTH(), user.id)).meta.last_row_id;
  }
  await run(db, "UPDATE discipline_cases SET status = ?, good_log_id = ?, note = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?", approve ? 'approved' : 'dismissed', goodId, note || null, user.id, id);
  await audit(db, user.id, 'discipline.decide', 'discipline_cases', id, undefined, { approve: !!approve, good_log_id: goodId });
  return json({ ok: true, good_log_id: goodId });
}

// =====================================================================================
// ชุมนุม
// =====================================================================================
export async function listClubs(env, user) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  const clubs = await all(db,
    `SELECT k.*, u.display_name AS advisor, (SELECT COUNT(*) FROM club_members m WHERE m.club_id = k.id) AS members
       FROM clubs k JOIN users u ON u.id = k.advisor_id WHERE k.term_id = ? ORDER BY k.name`, term.id);
  let my = null;
  let moves = [], myMove = null;
  if (user.kind === 'student') {
    my = (await one(db, 'SELECT m.club_id FROM club_members m JOIN students s ON s.id = m.student_id WHERE s.user_id = ? AND m.term_id = ?', user.id, term.id))?.club_id || null;
    myMove = await myClubMove(db, user.id, term.id);
  }
  if (hasRole(user, 'club_admin', 'director')) {
    moves = (await pendingClubMoves(db, term.id)).map((r) => ({ ...r, name: fullName(r) }));
  }
  return json({ clubs, my_club_id: my, my_move: myMove, moves });
}

export async function putClub(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  need(String(b.name || '').trim(), 'กรอกชื่อชุมนุม');
  const advisor = hasRole(user, 'club_admin', 'director') && b.advisor_id ? Number(b.advisor_id) : user.id;
  const cap = Number(b.capacity || 25);
  need(cap >= 1 && cap <= 200, 'จำนวนรับ 1-200 คน');
  if (b.id) {
    const k = await one(db, 'SELECT * FROM clubs WHERE id = ?', b.id);
    need(k && (k.advisor_id === user.id || hasRole(user, 'club_admin', 'director')), 'แก้ได้เฉพาะครูที่ปรึกษาชุมนุม', 403);
    await run(db, 'UPDATE clubs SET name = ?, capacity = ?, description = ?, status = ? WHERE id = ?', String(b.name).trim(), cap, b.description || null, b.status === 'closed' ? 'closed' : 'open', b.id);
    return json({ ok: true, id: b.id });
  }
  try {
    const id = (await run(db, 'INSERT INTO clubs (term_id, name, advisor_id, capacity, description) VALUES (?, ?, ?, ?, ?)', term.id, String(b.name).trim(), advisor, cap, b.description || null)).meta.last_row_id;
    await audit(db, user.id, 'club.create', 'clubs', id);
    return json({ ok: true, id });
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new HttpError(409, 'มีชุมนุมชื่อนี้แล้ว');
    throw e;
  }
}

// สมัคร: นักเรียนสมัครเอง (ครั้งเดียว ย้ายต้องขอ) · ครูที่ปรึกษา/งานชุมนุมเพิ่มให้ได้
export async function joinClub(env, request, user, clubId) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  const k = await one(db, 'SELECT * FROM clubs WHERE id = ? AND term_id = ?', clubId, term.id);
  need(k, 'ไม่พบชุมนุม', 404);
  let sid;
  if (user.kind === 'student') sid = (await one(db, 'SELECT id FROM students WHERE user_id = ?', user.id))?.id;
  else { need(k.advisor_id === user.id || hasRole(user, 'club_admin'), 'เฉพาะครูที่ปรึกษาชุมนุมหรืองานชุมนุม', 403); sid = Number(b.student_id); }
  need(sid, 'ไม่พบนักเรียน');
  need(k.status === 'open' || user.kind !== 'student', 'ชุมนุมปิดรับสมัครแล้ว', 409);
  const cur = await one(db, 'SELECT club_id FROM club_members WHERE term_id = ? AND student_id = ?', term.id, sid);
  if (cur && user.kind === 'student') throw new HttpError(409, 'สมัครชุมนุมแล้ว ถ้าจะย้ายให้ส่งคำขอย้าย');
  // กันเกินจำนวนรับ แม้สมัครพร้อมกันหลายคน: นับและเพิ่มในคำสั่งเดียว
  const res = await run(db,
    `INSERT INTO club_members (term_id, student_id, club_id, joined_by)
     SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM club_members WHERE club_id = ?) < ?
     ON CONFLICT(term_id, student_id) DO UPDATE SET club_id = excluded.club_id, joined_by = excluded.joined_by, joined_at = datetime('now')`,
    term.id, sid, k.id, user.id, k.id, k.capacity);
  need(res.meta.changes, 'ชุมนุมนี้เต็มแล้ว', 409);
  await audit(db, user.id, 'club.join', 'clubs', k.id, undefined, { student_id: sid });
  return json({ ok: true });
}

const CLUB_PASS = 80; // เกณฑ์ผ่านชุมนุม: มาเรียนอย่างน้อยร้อยละ 80
async function clubEditable(db, user, clubId) {
  const k = await one(db, 'SELECT * FROM clubs WHERE id = ?', clubId);
  need(k, 'ไม่พบชุมนุม', 404);
  need(k.advisor_id === user.id || hasRole(user, 'club_admin', 'director'), 'เฉพาะครูที่ปรึกษาชุมนุม', 403);
  return k;
}
// เช็คชื่อชุมนุม (วันละครั้ง แก้ทับได้) · ลบครั้งที่เช็คผิด · บันทึกผล ผ/มผ (ค่าเริ่มต้นคิดจากร้อยละการมา)
export async function clubCheck(env, request, user, clubId) {
  requireUser(user);
  const db = env.DB;
  const k = await clubEditable(db, user, clubId);
  const term = await needTerm(db);
  const b = await readJson(request);
  need(isDate(b.date) && b.date <= todayTH() && b.date >= term.starts_on, 'วันที่ไม่ถูกต้อง');
  const mem = new Set((await all(db, 'SELECT student_id FROM club_members WHERE club_id = ?', clubId)).map((r) => r.student_id));
  const marks = (b.marks || []).filter((m) => mem.has(Number(m.student_id)));
  need(marks.length && marks.length === (b.marks || []).length, 'มีรายชื่อที่ไม่อยู่ในชุมนุม');
  await run(db, `INSERT INTO club_sessions (club_id, on_date, topic, taken_by) VALUES (?, ?, ?, ?)
    ON CONFLICT (club_id, on_date) DO UPDATE SET topic = excluded.topic, taken_by = excluded.taken_by, taken_at = datetime('now')`, clubId, b.date, String(b.topic || '').trim().slice(0, 120) || null, user.id);
  const sid = (await one(db, 'SELECT id FROM club_sessions WHERE club_id = ? AND on_date = ?', clubId, b.date)).id;
  const st = db.prepare('INSERT INTO club_marks (session_id, student_id, present) VALUES (?, ?, ?) ON CONFLICT (session_id, student_id) DO UPDATE SET present = excluded.present');
  for (const p of chunk(marks, 100)) await db.batch(p.map((m) => st.bind(sid, Number(m.student_id), m.present ? 1 : 0)));
  await audit(db, user.id, 'club.check', 'club_sessions', sid, undefined, { club: k.name, date: b.date, n: marks.length });
  return json({ ok: true, session_id: sid });
}
export async function clubDelSession(env, user, clubId, sesId) {
  requireUser(user);
  const db = env.DB;
  await clubEditable(db, user, clubId);
  need(await one(db, 'SELECT 1 FROM club_sessions WHERE id = ? AND club_id = ?', sesId, clubId), 'ไม่พบการเช็คชื่อครั้งนี้', 404);
  await db.batch([db.prepare('DELETE FROM club_marks WHERE session_id = ?').bind(sesId), db.prepare('DELETE FROM club_sessions WHERE id = ?').bind(sesId)]);
  return json({ ok: true });
}
export async function clubResults(env, request, user, clubId) {
  requireUser(user);
  const db = env.DB;
  await clubEditable(db, user, clubId);
  const { items } = await readJson(request);
  need(Array.isArray(items) && items.length && items.length <= 300, 'ไม่มีรายการ');
  const st = db.prepare('UPDATE club_members SET result = ? WHERE club_id = ? AND student_id = ?');
  for (const it of items) need(['pass', 'fail', null, ''].includes(it.result ?? null), 'ผลประเมินไม่ถูกต้อง');
  for (const p of chunk(items, 100)) await db.batch(p.map((it) => st.bind(it.result || null, clubId, Number(it.student_id))));
  await audit(db, user.id, 'club.result', 'club_members', clubId, undefined, { n: items.length });
  return json({ ok: true });
}

export async function clubRoster(env, user, clubId) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const rows = await all(env.DB,
    `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, c.label AS classroom, m.result,
        (SELECT COUNT(*) FROM club_marks x JOIN club_sessions cs ON cs.id = x.session_id WHERE cs.club_id = m.club_id AND x.student_id = s.id AND x.present = 1) AS present
       FROM club_members m JOIN students s ON s.id = m.student_id
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = m.term_id LEFT JOIN classrooms c ON c.id = e.classroom_id
      WHERE m.club_id = ? ORDER BY c.label, e.number`, clubId);
  const sessions = await all(env.DB, 'SELECT cs.id, cs.on_date, cs.topic, (SELECT COUNT(*) FROM club_marks x WHERE x.session_id = cs.id AND x.present = 1) AS present FROM club_sessions cs WHERE cs.club_id = ? ORDER BY cs.on_date', clubId);
  const k = await one(env.DB, 'SELECT advisor_id FROM clubs WHERE id = ?', clubId);
  return json({ rows: rows.map((r) => ({ ...r, name: fullName(r), pct: sessions.length ? Math.round((r.present * 100) / sessions.length) : null })), sessions,
    can_edit: !!k && (k.advisor_id === user.id || hasRole(user, 'club_admin', 'director')), pass_pct: CLUB_PASS });
}

// =====================================================================================
// ข่าว / E-Office / แจ้งเตือน
// =====================================================================================
export async function postNews(env, request, user) {
  requireRole(user, 'news', 'director');
  const db = env.DB;
  const b = await readJson(request);
  need(String(b.title || '').trim(), 'กรอกหัวข้อ');
  const audience = ['staff', 'public', 'both'].includes(b.audience) ? b.audience : 'staff';
  const recipients = [...new Set((b.recipient_ids || []).map(Number).filter(Boolean))];
  const confidential = !!b.recipients_only;
  if (confidential) { need(hasRole(user, 'director'), 'หนังสือลับส่งได้เฉพาะผู้บริหาร', 403); need(recipients.length, 'หนังสือลับต้องระบุผู้รับ'); need(audience === 'staff', 'หนังสือลับเผยแพร่สาธารณะไม่ได้'); }
  const id = (await run(db, 'INSERT INTO news (category, title, body, doc_no, doc_date, audience, recipients_only, must_ack, pinned, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    String(b.category || 'ข่าวประชาสัมพันธ์').slice(0, 60), String(b.title).trim().slice(0, 200), b.body ? String(b.body).slice(0, 20000) : null, b.doc_no || null, b.doc_date || null,
    audience, confidential ? 1 : 0, b.must_ack ? 1 : 0, b.pinned ? 1 : 0, user.id)).meta.last_row_id;
  // ผู้รับ: ระบุเอง หรือบุคลากรทุกคนเมื่อต้องรับทราบ
  const targets = recipients.length ? recipients : b.must_ack && audience !== 'public'
    ? (await all(db, "SELECT id FROM users WHERE kind = 'staff' AND status = 'active'")).map((r) => r.id) : [];
  for (const part of chunk(targets, 80)) await db.batch(part.map((u) => db.prepare('INSERT OR IGNORE INTO news_recipients (news_id, user_id) VALUES (?, ?)').bind(id, u)));
  for (const part of chunk(targets.filter((u) => u !== user.id), 80)) await notify(db, part, 'news', String(b.title).trim().slice(0, 200), null, 'news', id, user.id);
  const web = await syncWeb(db, user, id);
  await audit(db, user.id, 'news.post', 'news', id, undefined, { audience, confidential, recipients: targets.length });
  return json({ ok: true, id, recipients: targets.length, web });
}

const newsVisible = (user) => (hasRole(user, 'director')
  ? '1 = 1'
  : `(n.recipients_only = 0 AND (n.audience <> 'staff' OR ${STAFF(user) ? 1 : 0} = 1)) OR EXISTS (SELECT 1 FROM news_recipients r WHERE r.news_id = n.id AND r.user_id = ${Number(user.id)})`);

export async function listNews(env, url, user) {
  requireUser(user);
  const rows = await all(env.DB,
    `SELECT n.id, n.category, n.title, n.doc_no, n.doc_date, n.audience, n.recipients_only, n.must_ack, n.pinned, n.created_at, u.display_name AS author,
            n.web_status, CASE WHEN n.created_by = ? THEN n.web_note END AS web_note, n.created_by = ? AS mine,
            (SELECT acked_at FROM news_recipients r WHERE r.news_id = n.id AND r.user_id = ?) AS my_ack,
            EXISTS (SELECT 1 FROM news_recipients r WHERE r.news_id = n.id AND r.user_id = ?) AS to_me,
            (SELECT COUNT(*) FROM news_recipients r WHERE r.news_id = n.id) AS n_recipients,
            (SELECT COUNT(*) FROM news_recipients r WHERE r.news_id = n.id AND r.acked_at IS NOT NULL) AS n_acked
       FROM news n LEFT JOIN users u ON u.id = n.created_by
      WHERE n.status = 'published' AND (${newsVisible(user)}) ORDER BY n.pinned DESC, n.id DESC LIMIT 100`, user.id, user.id, user.id, user.id);
  return json({ rows });
}

export async function readNews(env, user, id) {
  requireUser(user);
  const n = await one(env.DB, `SELECT n.*, u.display_name AS author FROM news n LEFT JOIN users u ON u.id = n.created_by WHERE n.id = ? AND n.status = 'published' AND (${newsVisible(user)})`, id);
  need(n, 'ไม่พบข่าว หรือไม่มีสิทธิ์อ่าน', 404);
  await run(env.DB, 'UPDATE news SET views = views + 1 WHERE id = ?', id);
  if (n.recipients_only) await audit(env.DB, user.id, 'news.read_confidential', 'news', id);
  return json(n);
}

export async function ackNews(env, user, id) {
  requireUser(user);
  const r = await run(env.DB, "UPDATE news_recipients SET acked_at = COALESCE(acked_at, datetime('now')) WHERE news_id = ? AND user_id = ?", id, user.id);
  need(r.meta.changes, 'ข่าวนี้ไม่ได้ส่งถึงคุณ', 404);
  return json({ ok: true });
}

export async function publicNews(env) {
  // เฉพาะฉบับที่เจ้าหน้าที่เว็บไซต์อนุมัติแล้ว (จอ TV / ระบบอื่นดึงไปแสดง)
  const rows = await all(env.DB, "SELECT id, category, web_title AS title, web_body AS body, web_at AS created_at FROM news WHERE status = 'published' AND web_title IS NOT NULL AND recipients_only = 0 ORDER BY pinned DESC, web_at DESC LIMIT 30");
  return json({ rows });
}

export async function myNotifications(env, user) {
  requireUser(user);
  const rows = await all(env.DB, 'SELECT n.*, u.display_name AS from_name FROM notifications n LEFT JOIN users u ON u.id = n.from_user WHERE n.user_id = ? ORDER BY n.id DESC LIMIT 50', user.id);
  return json({ unread: rows.filter((r) => !r.read_at).length, rows });
}

export async function readNotifications(env, request, user) {
  requireUser(user);
  const { ids } = await readJson(request);
  if (Array.isArray(ids) && ids.length) await run(env.DB, `UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`, user.id, ...ids.map(Number));
  else await run(env.DB, "UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", user.id);
  return json({ ok: true });
}

// =====================================================================================
// ธนาคารขยะ: บันทึกฝาก (รอยืนยัน) → ผู้รับผิดชอบยืนยัน → เกิดคะแนนความดีหมวดขยะ
// =====================================================================================
export async function wasteItems(env, user) {
  requireUser(user);
  return json({ items: await all(env.DB, 'SELECT * FROM waste_items WHERE enabled = 1 ORDER BY code') });
}

export async function wasteDeposit(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  const sid = Number(b.student_id);
  need(await one(db, 'SELECT 1 FROM enrollments WHERE student_id = ? AND term_id = ?', sid, term.id), 'ไม่พบนักเรียนในภาคเรียนนี้');
  const items = Object.fromEntries((await all(db, 'SELECT * FROM waste_items WHERE enabled = 1')).map((i) => [i.code, i]));
  const lines = (b.items || []).filter((x) => Number(x.qty) > 0);
  need(lines.length, 'ใส่จำนวนขยะอย่างน้อย 1 รายการ');
  let pts = 0;
  for (const x of lines) { need(items[x.code], `ไม่รู้จักประเภทขยะ ${x.code}`); need(Number(x.qty) <= 1000, 'จำนวนมากผิดปกติ'); pts += Number(x.qty) * items[x.code].points_per_unit; }
  const points = Math.floor(pts);
  const auto = hasRole(user, 'waste');
  const id = (await run(db, "INSERT INTO waste_tx (term_id, kind, student_id, on_date, points, status, recorded_by, note) VALUES (?, 'deposit', ?, ?, ?, 'pending', ?, ?)", term.id, sid, todayTH(), points, user.id, b.note || null)).meta.last_row_id;
  await db.batch(lines.map((x) => db.prepare('INSERT INTO waste_tx_items (tx_id, item_code, qty) VALUES (?, ?, ?)').bind(id, x.code, Number(x.qty))));
  if (auto) return confirmWaste(env, user, id, true);
  return json({ ok: true, id, points, status: 'pending' });
}

export async function confirmWaste(env, user, id, approve = true) {
  requireRole(user, 'waste', 'director');
  const db = env.DB;
  const d = await one(db, "SELECT *, points AS points_expected FROM waste_tx WHERE id = ? AND kind = 'deposit' AND status = 'pending'", id);
  need(d, 'ไม่พบรายการที่รอยืนยัน', 404);
  let goodId = null;
  if (approve && d.points_expected > 0) {
    const item = await one(db, "SELECT id, label FROM good_items WHERE category = 'waste' ORDER BY id LIMIT 1");
    goodId = (await run(db, "INSERT INTO good_logs (term_id, student_id, item_id, label, points, note, on_date, status, given_by, source) VALUES (?, ?, ?, ?, ?, ?, ?, 'ok', ?, 'system')",
      d.term_id, d.student_id, item?.id || null, item?.label || 'ธนาคารขยะ', d.points_expected, `ธนาคารขยะ #${id}`, d.on_date, user.id)).meta.last_row_id;
  }
  await run(db, "UPDATE waste_tx SET status = ?, confirmed_by = ?, confirmed_at = datetime('now'), good_log_id = ? WHERE id = ?", approve ? 'confirmed' : 'rejected', user.id, goodId, id);
  await audit(db, user.id, 'waste.confirm', 'waste_tx', id, undefined, { approve, points: d.points_expected });
  return json({ ok: true, id, points: approve ? d.points_expected : 0, status: approve ? 'confirmed' : 'rejected', good_log_id: goodId });
}

export async function wasteSummary(env, user) {
  requireRole(user, 'waste', 'director');
  const db = env.DB;
  const term = await needTerm(db);
  // รับฝาก (ยืนยันแล้ว) − ส่งมอบ/บริจาค = คงเหลือรอส่งมอบ
  const byItem = await all(db, `SELECT i.code, i.label, i.unit,
      COALESCE(SUM(CASE WHEN d.kind = 'deposit' THEN x.qty END), 0) AS qty,
      COALESCE(SUM(CASE WHEN d.kind = 'handover' THEN x.qty END), 0) AS handed,
      COALESCE(SUM(CASE WHEN d.kind = 'deposit' THEN x.qty ELSE -x.qty END), 0) AS balance
    FROM waste_tx_items x JOIN waste_tx d ON d.id = x.tx_id JOIN waste_items i ON i.code = x.item_code
    WHERE d.status = 'confirmed' GROUP BY i.code ORDER BY i.code`);
  const pending = await all(db, `SELECT d.*, d.points AS points_expected, s.prefix, s.first_name, s.last_name FROM waste_tx d JOIN students s ON s.id = d.student_id WHERE d.kind = 'deposit' AND d.status = 'pending' ORDER BY d.id`);
  const handovers = await all(db, `SELECT d.id, d.on_date, d.receiver, d.note, u.display_name AS by_name,
      (SELECT group_concat(i.label || ' ' || x.qty || ' ' || i.unit, ', ') FROM waste_tx_items x JOIN waste_items i ON i.code = x.item_code WHERE x.tx_id = d.id) AS items
    FROM waste_tx d LEFT JOIN users u ON u.id = d.recorded_by WHERE d.kind = 'handover' AND d.term_id = ? ORDER BY d.on_date DESC, d.id DESC LIMIT 50`, term.id);
  return json({ by_item: byItem, pending: pending.map((p) => ({ ...p, name: fullName(p) })), handovers });
}

// บริจาค/ส่งมอบขยะที่รวบรวมได้ให้ผู้รับ (ไม่มีเงินเกี่ยวข้อง) — ตัดยอดคงเหลือ
export async function wasteHandover(env, request, user) {
  requireRole(user, 'waste');
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  const receiver = String(b.receiver || '').trim().slice(0, 120);
  need(receiver, 'กรอกชื่อผู้รับ');
  const items = Object.fromEntries((await all(db, 'SELECT * FROM waste_items')).map((i) => [i.code, i]));
  const lines = (b.items || []).filter((x) => Number(x.qty) > 0);
  need(lines.length, 'ใส่จำนวนขยะอย่างน้อย 1 รายการ');
  for (const x of lines) need(items[x.code], `ไม่รู้จักประเภทขยะ ${x.code}`);
  const date = isDate(b.on_date) ? b.on_date : todayTH();
  const id = (await run(db, "INSERT INTO waste_tx (term_id, kind, receiver, on_date, status, recorded_by, confirmed_by, confirmed_at, note) VALUES (?, 'handover', ?, ?, 'confirmed', ?, ?, datetime('now'), ?)",
    term.id, receiver, date, user.id, user.id, b.note ? String(b.note).slice(0, 300) : null)).meta.last_row_id;
  await db.batch(lines.map((x) => db.prepare('INSERT INTO waste_tx_items (tx_id, item_code, qty) VALUES (?, ?, ?)').bind(id, x.code, Number(x.qty))));
  await audit(db, user.id, 'waste.handover', 'waste_tx', id, undefined, { receiver, lines: lines.length });
  return json({ ok: true, id });
}

// =====================================================================================
// ครูเข้าแถว / การมาปฏิบัติราชการ
// =====================================================================================
export async function staffAttendanceDay(env, url, user) {
  requireRole(user, 'hr', 'director');
  const db = env.DB;
  const date = url.searchParams.get('date') || todayTH();
  const rows = await all(db,
    `SELECT u.id, u.display_name, sp.staff_code, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS subject_group, a.status, a.at_time, a.note, a.request_id AS leave_id FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id
       LEFT JOIN staff_attendance a ON a.user_id = u.id AND a.on_date = ? WHERE u.kind = 'staff' AND u.status = 'active' ORDER BY sp.staff_code, u.display_name`, date);
  return json({ date, rows });
}

export async function saveStaffAttendance(env, request, user) {
  requireRole(user, 'hr', 'director');
  const db = env.DB;
  const term = await needTerm(db);
  const { date, items } = await readJson(request);
  need(isDate(date) && Array.isArray(items), 'ข้อมูลไม่ครบ');
  const ok = items.filter((x) => ['present', 'absent'].includes(x.status));
  // ไม่เขียนทับวันที่มีใบลาอนุมัติแล้ว
  const stmts = ok.map((x) => db.prepare(`INSERT INTO staff_attendance (term_id, user_id, on_date, status, recorded_by) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, on_date) DO UPDATE SET status = excluded.status, recorded_by = excluded.recorded_by, recorded_at = datetime('now') WHERE staff_attendance.request_id IS NULL`)
    .bind(term.id, Number(x.user_id), date, x.status, user.id));
  for (const p of chunk(stmts, 100)) await db.batch(p);
  await audit(db, user.id, 'staff_attendance.save', 'staff_attendance', date, undefined, { count: ok.length });
  return json({ ok: true, saved: ok.length });
}

// =====================================================================================
// กระดานความดีสาธารณะ (จอ TV / บุคคลทั่วไป): ไม่มีชื่อเต็ม ไม่มีเลขประจำตัว
// =====================================================================================
export async function publicBoard(env) {
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ rows: [] });
  const rows = await all(db,
    `SELECT s.first_name, substr(s.last_name, 1, 1) AS initial, c.label AS classroom, SUM(g.points) AS points
       FROM good_logs g JOIN students s ON s.id = g.student_id
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = g.term_id LEFT JOIN classrooms c ON c.id = e.classroom_id
      WHERE g.term_id = ? AND g.status = 'ok' GROUP BY g.student_id HAVING points > 0 ORDER BY points DESC LIMIT 20`, term.id);
  const school = await getSetting(db, 'school', {});
  return json({ school: school.name || '', rows: rows.map((r) => ({ name: `${r.first_name} ${r.initial}.`, classroom: r.classroom, points: r.points })) });
}

// =====================================================================================
// ระบบเสริม (พลังสมาธิ): ติดตั้ง · รหัสแฝง · เปิด/ปิดรายคน · รับเหตุการณ์ที่ลงนาม
// =====================================================================================
export async function installAddon(env, request, user) {
  requireRole(user, 'admin');
  const db = env.DB;
  const b = await readJson(request);
  need(/^[a-z][a-z0-9_-]{1,30}$/.test(b.key || ''), 'รหัสระบบเสริมไม่ถูกต้อง');
  const audience = b.audience === 'staff' ? 'staff' : 'student';
  let appUrl = null;
  if (audience === 'staff') {
    try { const u = new URL(String(b.app_url || '')); need(u.protocol === 'https:' && !u.username && !u.password, 'x'); appUrl = u.origin; } catch { throw new HttpError(400, 'ที่อยู่ของระบบเสริมต้องขึ้นต้นด้วย https://'); }
  }
  // ระบบเสริมของบุคลากรสร้างกุญแจเองแล้วส่งมาให้ (เชื่อมผ่านหน้าต่างของผู้ดูแล) ระบบเสริมของนักเรียนให้แกนกลางสร้าง
  const given = audience === 'staff' ? String(b.secret || '') : '';
  need(audience !== 'staff' || /^[A-Za-z0-9_-]{43,128}$/.test(given), 'กุญแจของระบบเสริมไม่ถูกต้อง');
  const secret = given || randomToken(32);
  await run(db, `INSERT INTO addons (key, name, secret_enc, minors_mode, installed_by, audience, app_url) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET name = excluded.name, secret_enc = excluded.secret_enc, status = 'active', audience = excluded.audience, app_url = excluded.app_url`,
    b.key, String(b.name || b.key).slice(0, 80), await encryptSecret(secret, env.APP_SECRET), b.minors_mode === 'guardian_consent' ? 'guardian_consent' : 'school_activity', user.id, audience, appUrl);
  // กติกาให้คะแนนเริ่มต้นของพลังสมาธิ: นั่งครบ 10 นาที ได้ 2 คะแนน วันละครั้ง (เก็บใน addons.config)
  if (b.key === 'samathi' && !(await one(db, "SELECT 1 FROM addons WHERE key = 'samathi' AND config IS NOT NULL"))) {
    const item = await one(db, "SELECT id, label FROM good_items WHERE legacy_code = 'SM'");
    await run(db, "UPDATE addons SET config = ? WHERE key = 'samathi'", JSON.stringify({ rules: [{ event: 'meditation.completed', min_seconds: 600, item_id: item?.id || null, label: item?.label || 'นั่งสมาธิ', points: 2, daily_cap: 1 }] }));
  }
  await audit(db, user.id, 'addon.install', 'addons', b.key, undefined, { audience, app_url: appUrl });
  if (audience === 'staff') return json({ ok: true, key: b.key, app_url: appUrl });
  // กุญแจแสดงครั้งเดียว ให้ผู้ดูแลนำไปใส่ในระบบเสริม
  return json({ ok: true, key: b.key, webhook_secret: secret, webhook_url: new URL(`/api/addons/${b.key}/events`, request.url).href });
}

// ถอนระบบเสริม: ตั๋วใหม่ออกไม่ได้ทันที
export async function disableAddon(env, user, key) {
  requireRole(user, 'admin');
  const r = await run(env.DB, "UPDATE addons SET status = 'disabled' WHERE key = ?", key);
  need(r.meta.changes, 'ไม่พบระบบเสริม', 404);
  await audit(env.DB, user.id, 'addon.disable', 'addons', key);
  return json({ ok: true });
}

// ข้อมูลระบบเสริมของบุคลากร (ไม่มีกุญแจ)
export async function staffAddon(env, user, key) {
  requireUser(user);
  need(STAFF(user), 'สำหรับครูและบุคลากร', 403);
  const a = await one(env.DB, "SELECT key, name, status, app_url, installed_at FROM addons WHERE key = ? AND audience = 'staff'", key);
  return json({ installed: !!a && a.status === 'active', addon: a || null, finance: user.roles.includes('finance') });
}

// ตั๋วเข้าระบบเสริมของบุคลากร: อายุ 2 นาที ใช้ได้ครั้งเดียว ลงนามด้วยกุญแจของระบบเสริมนั้น
// ระบบเสริมได้เพียง รหัสแฝงต่อระบบ รหัสครู ชื่อ ตำแหน่ง และว่าเป็นงานการเงินหรือไม่ (ผู้ดูแลระบบไม่ได้เห็นเงินเดือนโดยอัตโนมัติ)
export async function addonTicket(env, request, user, key) {
  requireUser(user);
  need(STAFF(user), 'สำหรับครูและบุคลากร', 403);
  const db = env.DB;
  const addon = await one(db, "SELECT * FROM addons WHERE key = ? AND status = 'active' AND audience = 'staff'", key);
  need(addon && addon.app_url, 'โรงเรียนยังไม่ได้เชื่อมระบบเสริมนี้', 404);
  const p = await one(db, 'SELECT staff_code, position FROM staff_profiles WHERE user_id = ?', user.id);
  const secret = await decryptSecret(addon.secret_enc, env.APP_SECRET);
  const school = await getSetting(db, 'school', {});
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    v: 1, aud: key, iss: new URL(request.url).origin, iat: now, exp: now + 120, jti: randomToken(16),
    sub: 's_' + (await hmacHex(secret, `staff:${user.id}`)).slice(0, 24),
    staff_code: p?.staff_code || null, name: user.display_name, position: p?.position || null,
    finance: user.roles.includes('finance'), school: school.name || '',
  };
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const token = `${body}.${await hmacHex(secret, body)}`;
  return json({ url: `${addon.app_url}/#t=${token}`, expires_in: 120 });
}

async function consentState(db, addon, studentId) {
  const last = await one(db, 'SELECT state FROM consents WHERE addon_key = ? AND student_id = ? ORDER BY id DESC LIMIT 1', addon.key, studentId);
  return last ? last.state : 'off';
}

// โรงเรียนเปิดเป็นกิจกรรมทั้งห้อง หรือ ผู้ปกครอง/นักเรียนเปิดปิดของตัวเอง
export async function setConsent(env, request, user, key) {
  requireUser(user);
  const db = env.DB;
  const addon = await one(db, "SELECT * FROM addons WHERE key = ? AND status = 'active' AND audience = 'student'", key);
  need(addon, 'ไม่พบระบบเสริม', 404);
  const b = await readJson(request);
  const state = b.state === 'on' ? 'on' : 'off';
  let ids, role;
  if (STAFF(user)) {
    requireRole(user, 'admin', 'director');
    need(addon.minors_mode === 'school_activity' || state === 'off', 'ระบบเสริมนี้ต้องให้ผู้ปกครองยินยอมเอง', 403);
    if (b.classroom_id) ids = (await all(db, 'SELECT student_id FROM enrollments WHERE classroom_id = ?', b.classroom_id)).map((r) => r.student_id);
    else ids = (b.student_ids || []).map(Number);
    role = 'school';
    // ผู้ปกครองที่ขอปิดไว้ โรงเรียนเปิดทับไม่ได้
    if (state === 'on') {
      const optedOut = new Set((await all(db, `SELECT c.student_id FROM consents c WHERE c.addon_key = ? AND c.set_role = 'guardian' AND c.state = 'off'
        AND c.id = (SELECT MAX(id) FROM consents x WHERE x.addon_key = c.addon_key AND x.student_id = c.student_id AND x.set_role = 'guardian')`, key)).map((r) => r.student_id));
      ids = ids.filter((i) => !optedOut.has(i));
    }
  } else if (user.kind === 'guardian') {
    ids = [Number(b.student_id)];
    need(await one(db, 'SELECT 1 FROM guardians WHERE student_id = ? AND user_id = ?', ids[0], user.id), 'เฉพาะบุตรหลานของตัวเอง', 403);
    role = 'guardian';
  } else {
    need(state === 'off' || addon.minors_mode === 'school_activity', 'ต้องให้ผู้ปกครองเปิดให้', 403);
    ids = [(await one(db, 'SELECT id FROM students WHERE user_id = ?', user.id))?.id];
    role = 'student';
  }
  ids = ids.filter(Boolean);
  for (const p of chunk(ids, 80)) await db.batch(p.map((sid) => db.prepare('INSERT INTO consents (addon_key, student_id, state, set_by, set_role) VALUES (?, ?, ?, ?, ?)').bind(key, sid, state, user.id, role)));
  await audit(db, user.id, 'addon.consent', 'addons', key, undefined, { state, role, count: ids.length });
  return json({ ok: true, count: ids.length, state });
}

// รหัสแฝงของนักเรียนสำหรับระบบเสริม (ให้แอปพลังสมาธิจับคู่บัญชี) — ระบบเสริมได้แค่ชื่อเล่นและชั้น
export async function addonLink(env, user, key) {
  requireUser(user);
  need(user.kind === 'student', 'เฉพาะนักเรียน', 403);
  const db = env.DB;
  const addon = await one(db, "SELECT * FROM addons WHERE key = ? AND status = 'active' AND audience = 'student'", key);
  need(addon, 'ไม่พบระบบเสริม', 404);
  const s = await one(db, 'SELECT id, nickname, first_name FROM students WHERE user_id = ?', user.id);
  need((await consentState(db, addon, s.id)) === 'on', 'ยังไม่ได้เปิดใช้ระบบเสริมนี้', 403);
  let link = await one(db, 'SELECT pseudo_id FROM addon_links WHERE addon_key = ? AND student_id = ?', key, s.id);
  if (!link) {
    link = { pseudo_id: 'p_' + randomToken(12) };
    await run(db, 'INSERT INTO addon_links (addon_key, student_id, pseudo_id) VALUES (?, ?, ?)', key, s.id, link.pseudo_id);
  }
  const term = await currentTerm(db);
  const grade = term ? (await one(db, 'SELECT g.label FROM enrollments e JOIN classrooms c ON c.id = e.classroom_id JOIN grade_levels g ON g.code = c.grade_code WHERE e.student_id = ? AND e.term_id = ?', s.id, term.id))?.label : null;
  return json({ pseudo_id: link.pseudo_id, nickname: s.nickname || s.first_name, grade });
}

async function hmacHex(secret, text) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export { hmacHex };

// รับเหตุการณ์จากระบบเสริม: header x-at26-ts (วินาที) + x-at26-sig = HMAC(secret, ts + "." + body)
export async function inboundEvent(env, request, key) {
  const db = env.DB;
  const addon = await one(db, "SELECT * FROM addons WHERE key = ? AND status = 'active' AND audience = 'student'", key);
  need(addon, 'ไม่พบระบบเสริม', 404);
  const ts = Number(request.headers.get('x-at26-ts') || 0);
  const sig = String(request.headers.get('x-at26-sig') || '');
  const body = await request.text();
  need(Math.abs(Date.now() / 1000 - ts) < 300, 'เวลาของคำขอไม่ถูกต้อง', 401);
  const secret = await decryptSecret(addon.secret_enc, env.APP_SECRET);
  const expect = await hmacHex(secret, `${ts}.${body}`);
  need(safeEqual(sig, expect), 'ลายเซ็นไม่ถูกต้อง', 401);
  let ev;
  try { ev = JSON.parse(body); } catch { throw new HttpError(400, 'ข้อมูลไม่ใช่ JSON'); }
  need(typeof ev.event_id === 'string' && ev.event_id.length >= 8 && ev.event_id.length <= 80 && ev.type, 'ข้อมูลเหตุการณ์ไม่ครบ');
  const fresh = await run(db, 'INSERT OR IGNORE INTO inbound_events (addon_key, event_id, type) VALUES (?, ?, ?)', key, ev.event_id, String(ev.type).slice(0, 60));
  if (!fresh.meta.changes) return json({ ok: true, duplicate: true });
  const done = async (result) => { await run(db, 'UPDATE inbound_events SET result = ? WHERE addon_key = ? AND event_id = ?', result, key, ev.event_id); return json({ ok: true, result }); };
  const link = await one(db, 'SELECT student_id FROM addon_links WHERE addon_key = ? AND pseudo_id = ?', key, String(ev.subject || ''));
  if (!link) return done('unknown_subject');
  if ((await consentState(db, addon, link.student_id)) !== 'on') return done('consent_off');
  const term = await currentTerm(db);
  if (!term) return done('no_term');
  if (ev.type === 'meditation.completed') {
    const secs = Math.max(0, Math.min(Number(ev.seconds) || 0, 4 * 3600));
    await run(db, 'UPDATE inbound_events SET student_id = ?, seconds = ?, stillness = ? WHERE addon_key = ? AND event_id = ?', link.student_id, secs, ev.stillness == null ? null : Number(ev.stillness), key, ev.event_id);
    const cfg = JSON.parse(addon.config || '{}');
    const rules = (cfg.rules || []).filter((r) => r.event === ev.type && r.enabled !== false && (r.min_seconds || 0) <= secs).sort((a, b) => b.points - a.points);
    const date = todayTH();
    for (const r of rules) {
      const n = (await one(db, `SELECT COUNT(*) AS n FROM good_logs WHERE student_id = ? AND on_date = ? AND source = ? AND label = ?`, link.student_id, date, 'addon:' + key, r.label)).n;
      if (n >= (r.daily_cap || 1)) continue;
      const gid = (await run(db, "INSERT INTO good_logs (term_id, student_id, item_id, label, points, note, on_date, status, source) VALUES (?, ?, ?, ?, ?, ?, ?, 'ok', ?)",
        term.id, link.student_id, r.item_id || null, r.label, r.points, `${Math.round(secs / 60)} นาที`, date, 'addon:' + key)).meta.last_row_id;
      await run(db, 'UPDATE inbound_events SET good_log_id = ? WHERE addon_key = ? AND event_id = ?', gid, key, ev.event_id);
      return done('points:' + r.points);
    }
    return done(rules.length ? 'daily_cap' : 'below_minimum');
  }
  return done('ignored_type');
}

export async function addonReport(env, user, key) {
  requireRole(user, 'admin', 'director');
  const db = env.DB;
  const term = await needTerm(db);
  const r = await one(db, `SELECT COUNT(*) AS sessions, COALESCE(SUM(seconds),0) AS seconds, COUNT(DISTINCT student_id) AS students FROM inbound_events
    WHERE addon_key = ? AND student_id IS NOT NULL AND seconds IS NOT NULL AND date(received_at, '+7 hours') BETWEEN ? AND ?`, key, term.starts_on, term.ends_on);
  const on = await one(db, `SELECT COUNT(*) AS n FROM (SELECT student_id, state FROM consents c WHERE addon_key = ? AND id = (SELECT MAX(id) FROM consents x WHERE x.addon_key = c.addon_key AND x.student_id = c.student_id)) WHERE state = 'on'`, key);
  return json({ ...r, enabled_students: on.n });
}

// =====================================================================================
// สถานะการเช็คชื่อครูวันนี้ (ผู้บริหาร): คาบตามตาราง/สอนแทนที่ยังไม่เช็ค
// =====================================================================================
export async function uncheckedPeriods(env, url, user) {
  requireRole(user, 'director', 'subject_head');
  const db = env.DB;
  const term = await needTerm(db);
  const date = url.searchParams.get('date') || todayTH();
  const rows = await all(db,
    `SELECT t.slot, c.label AS classroom, u.display_name AS teacher, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS subject_group,
            (SELECT su.display_name FROM substitutions x JOIN users su ON su.id = x.substitute_id WHERE x.timetable_entry_id = t.id AND x.on_date = ? AND x.status <> 'cancelled') AS substitute
       FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id LEFT JOIN users u ON u.id = t.teacher_id LEFT JOIN staff_profiles sp ON sp.user_id = t.teacher_id
      WHERE t.term_id = ? AND t.weekday = ?
        AND NOT EXISTS (SELECT 1 FROM attendance_sessions a WHERE a.classroom_id = t.classroom_id AND a.on_date = ? AND a.slot = t.slot)
      ORDER BY t.slot, c.label`, date, term.id, weekdayOf(date), date);
  return json({ date, rows });
}

// =====================================================================================
// สำหรับหน้าจอ: ตัวเลขงานค้างบนหน้าแรก · รายชื่อบุคลากร · สถานะระบบเสริมของบุตรหลาน
// =====================================================================================
const cnt = async (db, sql, ...args) => (await one(db, sql, ...args))?.n || 0;

export async function homeBadges(db, user, term) {
  // ตัวเลขแต่ละตัวไม่ขึ้นต่อกัน จึงถามฐานข้อมูลพร้อมกัน (เร็วกว่าถามทีละคำสั่งมาก)
  const q = {
    unread: cnt(db, 'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', user.id),
    addons: all(db, "SELECT key, name, minors_mode, audience FROM addons WHERE status = 'active' ORDER BY key"),
    chat_unread: chatUnread(db, user),
  };
  const staff = STAFF(user) && term;
  if (staff) {
    const today = todayTH();
    const deputy = user.roles.includes('deputy');
    if (hasRole(user, 'director') && !deputy) q.leave_queue = cnt(db, "SELECT COUNT(*) AS n FROM requests WHERE kind = 'staff_leave' AND status IN ('pending','acknowledged','endorsed') AND user_id <> ?", user.id);
    else if (deputy) q.leave_queue = cnt(db, "SELECT COUNT(*) AS n FROM requests WHERE kind = 'staff_leave' AND status IN ('pending','acknowledged') AND user_id <> ?", user.id);
    else if (user.roles.includes('subject_head')) q.leave_queue = cnt(db,
      `SELECT COUNT(*) AS n FROM requests l JOIN staff_profiles p ON p.user_id = l.user_id JOIN staff_profiles me ON me.user_id = ?
        WHERE l.kind = 'staff_leave' AND l.status = 'pending' AND l.user_id <> ? AND p.group_code = me.group_code`, user.id, user.id);
    q.cheers_new = cnt(db, "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND kind = 'heart' AND read_at IS NULL", user.id);
    q.subs_new = cnt(db, "SELECT COUNT(*) AS n FROM substitutions WHERE substitute_id = ? AND on_date >= ? AND status <> 'cancelled' AND seen_at IS NULL", user.id, today);
    q.student_leave = hasRole(user, 'director', 'registrar')
      ? cnt(db, "SELECT COUNT(*) AS n FROM requests WHERE kind IN ('student_leave','exit') AND term_id = ? AND status = 'pending'", term.id)
      : cnt(db, `SELECT COUNT(*) AS n FROM requests l JOIN enrollments e ON e.student_id = l.student_id AND e.term_id = l.term_id
          WHERE l.kind IN ('student_leave','exit') AND l.term_id = ? AND l.status = 'pending' AND e.classroom_id IN (SELECT classroom_id FROM classroom_teachers WHERE user_id = ?)`, term.id, user.id);
    if (hasRole(user, 'discipline', 'director')) q.flag_pending = cnt(db, "SELECT COUNT(*) AS n FROM requests WHERE kind = 'flag_booking' AND status = 'pending' AND starts_on >= ?", today);
    if (hasRole(user, 'discipline', 'director')) q.cases_open = cnt(db, "SELECT COUNT(*) AS n FROM discipline_cases WHERE term_id = ? AND status = 'open'", term.id);
    if (hasRole(user, 'club_admin', 'director')) q.club_moves = cnt(db, "SELECT COUNT(*) AS n FROM requests WHERE kind = 'club_move' AND term_id = ? AND status = 'pending'", term.id);
    if (hasRole(user, 'waste', 'director')) q.waste_pending = cnt(db, "SELECT COUNT(*) AS n FROM waste_tx WHERE kind = 'deposit' AND status = 'pending'");
    q.news_unacked = cnt(db, 'SELECT COUNT(*) AS n FROM news_recipients r JOIN news n ON n.id = r.news_id WHERE r.user_id = ? AND r.acked_at IS NULL AND n.must_ack = 1 AND n.status = \'published\'', user.id);
    if (hasRole(user, 'web')) q.web_pending = Promise.all([
      cnt(db, "SELECT COUNT(*) AS n FROM news WHERE status = 'published' AND web_status = 'pending'"),
      cnt(db, "SELECT COUNT(*) AS n FROM site_messages WHERE status = 'new'"),
    ]).then(([a, b]) => a + b);
    q._grades = gradeBadges(db, user, term);
  }
  const keys = Object.keys(q);
  const vals = await Promise.all(keys.map((k) => q[k]));
  const out = {};
  keys.forEach((k, i) => { if (k !== '_grades') out[k] = vals[i]; });
  if (staff) Object.assign(out, vals[keys.indexOf('_grades')]);
  return out;
}

export async function staffDirectory(env, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const rows = await all(env.DB, `SELECT u.id, u.display_name, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS subject_group, sp.group_code FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id
    WHERE u.kind = 'staff' AND u.status = 'active' ORDER BY sp.group_code, u.display_name`);
  return json({ rows });
}

// ผู้ปกครอง/นักเรียนดูว่าเปิดระบบเสริมให้ใครอยู่บ้าง (ใครตั้งไว้ล่าสุด)
export async function addonStatus(env, user, key) {
  requireUser(user);
  const db = env.DB;
  const addon = await one(db, "SELECT key, name, minors_mode FROM addons WHERE key = ? AND status = 'active' AND audience = 'student'", key);
  if (!addon) return json({ active: false });
  let ids = [];
  if (user.kind === 'guardian') ids = (await all(db, 'SELECT student_id FROM guardians WHERE user_id = ? ORDER BY student_id', user.id)).map((r) => r.student_id);
  else if (user.kind === 'student') ids = [(await one(db, 'SELECT id FROM students WHERE user_id = ?', user.id))?.id].filter(Boolean);
  const children = [];
  for (const sid of ids) {
    const s = await one(db, 'SELECT id, prefix, first_name, last_name FROM students WHERE id = ?', sid);
    const last = await one(db, 'SELECT state, set_role, set_at FROM consents WHERE addon_key = ? AND student_id = ? ORDER BY id DESC LIMIT 1', key, sid);
    children.push({ student_id: sid, name: fullName(s), state: last?.state || 'off', set_role: last?.set_role || null });
  }
  return json({ active: true, ...addon, children });
}

// ---------- สถิติครูสอนแทน (รายครู รายเดือน รายกลุ่มสาระ ครูเจ้าของคาบ) ----------
// ผู้บริหาร งานตารางสอน งานบุคคล หัวหน้ากลุ่มสาระ เห็นทั้งโรงเรียน · ครูทั่วไปเห็นของตัวเอง
// สอนแล้ว = ครูสอนแทนเช็คชื่อ หรือมีการเช็คชื่อคาบนั้นแล้ว · ไม่พบการเช็คชื่อ = เลยวันแล้วแต่ยังไม่มีการเช็คชื่อ
export async function substitutionStats(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'ไม่มีสิทธิ์', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const all_ = hasRole(user, 'director', 'timetable', 'hr', 'subject_head');
  const from = isDate(url.searchParams.get('from')) ? url.searchParams.get('from') : term.starts_on;
  const to = isDate(url.searchParams.get('to')) ? url.searchParams.get('to') : term.ends_on;
  need(from <= to, 'ช่วงวันที่ไม่ถูกต้อง');
  const today = todayTH();
  const rows = await all(
    db,
    `SELECT x.on_date, t.slot, c.label AS classroom, sb.code, sb.name AS subject, x.source, x.status,
            x.owner_id, o.display_name AS owner, (SELECT label FROM subject_groups WHERE code = op.group_code) AS owner_group,
            x.substitute_id, s.display_name AS substitute, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS sub_group, lr.leave_kind,
            EXISTS (SELECT 1 FROM attendance_sessions a WHERE a.classroom_id = t.classroom_id AND a.on_date = x.on_date AND a.slot = t.slot) AS checked
       FROM substitutions x JOIN timetable_entries t ON t.id = x.timetable_entry_id JOIN classrooms c ON c.id = t.classroom_id
       LEFT JOIN subjects sb ON sb.id = t.subject_id
       JOIN users o ON o.id = x.owner_id LEFT JOIN staff_profiles op ON op.user_id = x.owner_id
       JOIN users s ON s.id = x.substitute_id LEFT JOIN staff_profiles sp ON sp.user_id = x.substitute_id
       LEFT JOIN requests lr ON lr.id = x.request_id
      WHERE x.term_id = ? AND x.status <> 'cancelled' AND x.on_date BETWEEN ? AND ? ${all_ ? '' : 'AND (x.substitute_id = ? OR x.owner_id = ?)'}
      ORDER BY x.on_date, t.slot`,
    ...[term.id, from, to].concat(all_ ? [] : [user.id, user.id]),
  );
  for (const r of rows) r.state = r.status === 'taught' || r.checked ? 'taught' : r.on_date < today ? 'missed' : 'upcoming';
  const months = [...new Set(rows.map((r) => r.on_date.slice(0, 7)))].sort();
  const tally = (key, label, extra) => {
    const m = new Map();
    for (const r of rows) {
      const k = r[key];
      if (!m.has(k)) m.set(k, { id: k, name: r[label] || '-', ...extra(r), total: 0, taught: 0, missed: 0, upcoming: 0, months: {} });
      const o = m.get(k);
      o.total++; o[r.state]++; o.months[r.on_date.slice(0, 7)] = (o.months[r.on_date.slice(0, 7)] || 0) + 1;
    }
    return [...m.values()].sort((a, b) => b.total - a.total || String(a.name).localeCompare(String(b.name), 'th'));
  };
  const bySub = tally('substitute_id', 'substitute', (r) => ({ group: r.sub_group || '' }));
  const byOwner = tally('owner_id', 'owner', (r) => ({ group: r.owner_group || '' }));
  const byGroup = tally('sub_group', 'sub_group', () => ({}));
  const sum = { total: rows.length, taught: rows.filter((r) => r.state === 'taught').length, missed: rows.filter((r) => r.state === 'missed').length, upcoming: rows.filter((r) => r.state === 'upcoming').length };
  const strip = (r) => ({ on_date: r.on_date, slot: r.slot, classroom: r.classroom, code: r.code, subject: r.subject, owner: r.owner, substitute: r.substitute, sub_group: r.sub_group, leave_kind: r.leave_kind, source: r.source, state: r.state, mine: r.substitute_id === user.id });
  return json({ scope: all_ ? 'all' : 'mine', from, to, months, sum, by_sub: all_ ? bySub : bySub.filter((o) => o.id === user.id), by_owner: all_ ? byOwner : [], by_group: all_ ? byGroup : [], rows: rows.map(strip) });
}
