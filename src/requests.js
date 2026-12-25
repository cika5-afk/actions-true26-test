// คำร้องทุกชนิดในตารางเดียว (requests + request_steps + request_people) — ทำตามขั้นตอนระบบเดิม
//   staff_leave   ครูลา/ไปราชการ: หัวหน้ากลุ่มสาระรับทราบ → รอง ผอ. เห็นชอบ → ผอ. อนุมัติ
//                 ไม่มีหัวหน้ากลุ่มสาระ → ข้ามขั้นรับทราบ · ไม่มีรอง ผอ. → ข้ามขั้นเห็นชอบ · ไม่มี ผอ. → ผู้ดูแลระบบอนุมัติแทน
//                 ผอ. อนุมัติข้ามขั้นได้ทุกเมื่อ · อนุมัติแล้วลงเวลาราชการ (ลา/ไปราชการ) ให้อัตโนมัติ
//   student_leave ใบลานักเรียน: ผู้ปกครอง/นักเรียนยื่น → ครูประจำชั้นอนุมัติ → หน้าเช็คชื่อขึ้น "ลา" เอง (ครูยังแก้ได้)
//   exit          ขอออกนอกโรงเรียน: ผู้ปกครอง/นักเรียนยื่น → ครูประจำชั้นอนุมัติ → ประตูกด ออกแล้ว / กลับแล้ว
//   club_move     ขอย้ายชุมนุม: งานชุมนุมอนุมัติ (ปลายทางต้องไม่เต็ม)
//   flag_booking  จองกิจกรรมหน้าเสาธง (08.00–08.30): ครูจองในนามกลุ่มสาระตัวเอง → ฝ่ายกิจการนักเรียนอนุมัติ
//                 วันละไม่เกิน 2 รายการ · กลุ่มสาระที่เป็นเวรวันนั้นได้ขึ้นก่อนเสมอ
//   travel        คำสั่งไปราชการ: งานบุคคล/ผู้บริหารออกคำสั่ง → ทุกคนในคำสั่งได้แถวไปราชการและข่าว E-Office ให้รับทราบ
// นับวันลา: ลาป่วยนับวันปฏิทิน · ลากิจ/ไปราชการนับวันทำการ (ไม่นับเสาร์ อาทิตย์ วันหยุด) · ลาเป็นคาบในวันเดียว = 0.5
import { all, one, run, audit, currentTerm } from './db.js';
import { hasRole, requireUser, requireRole } from './auth.js';
import { HttpError, json, need, readJson, isDate, todayTH, addDays } from './util.js';

const STAFF = (u) => u && u.kind === 'staff';
const fullName = (s) => `${s.prefix || ''}${s.first_name} ${s.last_name}`;
export const weekdayOf = (date) => ((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1; // 1 = จันทร์
const days = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
const txt = (v, n) => String(v ?? '').trim().slice(0, n);
async function needTerm(db) {
  const t = await currentTerm(db);
  need(t, 'ยังไม่มีภาคเรียนปัจจุบัน แจ้งผู้ดูแลระบบ', 409);
  return t;
}
export const notify = (db, userIds, kind, title, body, entity, entityId, from) => {
  const ids = [...new Set(userIds.filter(Boolean))];
  return ids.length
    ? db.batch(ids.map((u) => db.prepare('INSERT INTO notifications (user_id, kind, title, body, entity, entity_id, from_user) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(u, kind, title, body || null, entity || null, entityId == null ? null : String(entityId), from ?? null)))
    : null;
};
export const usersWithRole = async (db, ...roles) =>
  (await all(db, `SELECT DISTINCT r.user_id FROM user_roles r JOIN users u ON u.id = r.user_id WHERE u.status = 'active' AND r.role_key IN (${roles.map(() => '?').join(',')})`, ...roles)).map((r) => r.user_id);
const holidaySet = async (db, termId) => new Set((await all(db, 'SELECT on_date FROM holidays WHERE term_id = ?', termId)).map((h) => h.on_date));
const workdays = async (db, termId, from, to) => { const hol = await holidaySet(db, termId); return days(from, to).filter((d) => weekdayOf(d) <= 5 && !hol.has(d)); };
const step = (db, id, s, userId, decision, comment) =>
  db.prepare(`INSERT INTO request_steps (request_id, step, decided_by, decision, comment) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(request_id, step) DO UPDATE SET decided_by = excluded.decided_by, decision = excluded.decision, comment = excluded.comment, decided_at = datetime('now')`)
    .bind(id, s, userId, decision, comment || null);
export const isHomeroomOf = async (db, userId, studentId, termId) =>
  !!(await one(db, 'SELECT 1 FROM classroom_teachers ct JOIN enrollments e ON e.classroom_id = ct.classroom_id WHERE ct.user_id = ? AND e.student_id = ? AND e.term_id = ?', userId, studentId, termId));
const homeroomTeachers = async (db, studentId, termId) =>
  (await all(db, 'SELECT ct.user_id FROM classroom_teachers ct JOIN enrollments e ON e.classroom_id = ct.classroom_id WHERE e.student_id = ? AND e.term_id = ?', studentId, termId)).map((r) => r.user_id);
// ผู้ที่ควรรู้เรื่องของนักเรียน: บัญชีนักเรียน + ผู้ปกครองทุกคน
const familyOf = async (db, studentId) =>
  (await all(db, 'SELECT user_id FROM students WHERE id = ? AND user_id IS NOT NULL UNION SELECT user_id FROM guardians WHERE student_id = ?', studentId, studentId)).map((r) => r.user_id);
async function studentFor(db, user, sid, termId) {
  if (user.kind === 'guardian') need(await one(db, 'SELECT 1 FROM guardians WHERE student_id = ? AND user_id = ?', sid, user.id), 'ยื่นได้เฉพาะบุตรหลานของตัวเอง', 403);
  else if (user.kind === 'student') need(await one(db, 'SELECT 1 FROM students WHERE id = ? AND user_id = ?', sid, user.id), 'ยื่นได้เฉพาะของตัวเอง', 403);
  else need(await isHomeroomOf(db, user.id, sid, termId) || hasRole(user, 'registrar', 'discipline'), 'เฉพาะครูประจำชั้น', 403);
}

// =====================================================================================
// ครูลา / ไปราชการ
// =====================================================================================
// ใครอยู่ในสายอนุมัติ: ผอ. = บทบาทผู้บริหารที่ไม่ใช่รอง · รอง ผอ. = บทบาท deputy
async function chain(db) {
  const rows = await all(db, `SELECT r.user_id, r.role_key FROM user_roles r JOIN users u ON u.id = r.user_id
    WHERE u.status = 'active' AND r.role_key IN ('director','deputy','admin')`);
  const deputy = new Set(rows.filter((r) => r.role_key === 'deputy').map((r) => r.user_id));
  const director = rows.filter((r) => r.role_key === 'director' && !deputy.has(r.user_id)).map((r) => r.user_id);
  return { deputies: [...deputy], directors: director.length ? director : rows.filter((r) => r.role_key === 'admin').map((r) => r.user_id) };
}
async function groupHeads(db, userId) {
  return (await all(db,
    `SELECT DISTINCT r.user_id FROM user_roles r JOIN staff_profiles me ON me.user_id = ? JOIN staff_profiles h ON h.user_id = r.user_id JOIN users u ON u.id = r.user_id
      WHERE r.role_key = 'subject_head' AND u.status = 'active' AND r.user_id <> ? AND h.group_code IS NOT NULL AND h.group_code = me.group_code`, userId, userId)).map((r) => r.user_id);
}
// สถานะถัดไปหลังผ่านขั้นหนึ่ง ข้ามขั้นที่ไม่มีคน: คืน [สถานะ, ผู้ที่ต้องตัดสินขั้นต่อไป]
async function nextStage(db, ownerId, status) {
  const c = await chain(db);
  if (status === 'pending') {
    const heads = await groupHeads(db, ownerId);
    if (heads.length) return ['pending', heads];
    status = 'acknowledged';
  }
  if (status === 'acknowledged') {
    const deps = c.deputies.filter((u) => u !== ownerId);
    if (deps.length) return ['acknowledged', deps];
    status = 'endorsed';
  }
  return ['endorsed', c.directors.filter((u) => u !== ownerId)];
}
const isDeputy = (u) => u.roles.includes('deputy');
const isDirector = (u) => (u.roles.includes('director') && !isDeputy(u)) || u.roles.includes('admin');

export async function leaveDays(db, term, kind, from, to, slotFrom) {
  if (from === to && slotFrom) return 0.5;
  if (kind === 'sick') return days(from, to).length;
  return (await workdays(db, term.id, from, to)).length;
}

const LEAVE_COLS = 'l.id, l.term_id, l.user_id, l.leave_kind AS kind, l.subject, l.starts_on, l.ends_on, l.slot_from, l.slot_to, l.status, l.note, l.data, l.created_at';

export async function createLeave(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  need(['personal', 'sick', 'official', 'other'].includes(b.kind), 'เลือกประเภทการลา');
  need(isDate(b.starts_on) && isDate(b.ends_on) && b.ends_on >= b.starts_on, 'วันที่ลาไม่ถูกต้อง');
  need(b.ends_on <= addDays(b.starts_on, 120), 'ช่วงวันที่ยาวเกิน 120 วัน');
  need(txt(b.subject, 300), 'กรอกเรื่อง/เหตุผล');
  const sf = b.slot_from ? Number(b.slot_from) : null, st = b.slot_to ? Number(b.slot_to) : sf;
  if (sf) need(b.starts_on === b.ends_on && sf >= 1 && st >= sf && st <= 12, 'ลาเป็นคาบได้เฉพาะวันเดียว');
  const clash = await one(db, "SELECT id FROM requests WHERE kind = 'staff_leave' AND user_id = ? AND status NOT IN ('rejected','cancelled') AND starts_on <= ? AND ends_on >= ?", user.id, b.ends_on, b.starts_on);
  need(!clash, 'มีใบลาที่ทับวันกันอยู่แล้ว', 409);
  const [status, deciders] = await nextStage(db, user.id, 'pending');
  const id = (await run(db, `INSERT INTO requests (term_id, kind, user_id, leave_kind, subject, starts_on, ends_on, slot_from, slot_to, status, note, created_by)
    VALUES (?, 'staff_leave', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    term.id, user.id, b.kind, txt(b.subject, 300), b.starts_on, b.ends_on, sf, sf ? st : null, status, b.note ? txt(b.note, 500) : null, user.id)).meta.last_row_id;
  await notify(db, deciders, 'leave', `ใบลารอ${STAGE_NAME[status]}: ${user.display_name}`, txt(b.subject, 300), 'requests', id, user.id);
  await audit(db, user.id, 'leave.create', 'requests', id, undefined, { kind: b.kind, starts_on: b.starts_on, ends_on: b.ends_on });
  return json({ ok: true, id, status, days: await leaveDays(db, term, b.kind, b.starts_on, b.ends_on, sf), need_cover: await periodsToCover(db, term, user.id, b.starts_on, b.ends_on, sf, sf ? st : null) });
}
const STAGE_NAME = { pending: 'หัวหน้ากลุ่มสาระรับทราบ', acknowledged: 'รอง ผอ. เห็นชอบ', endorsed: 'ผอ. อนุมัติ' };

// คาบสอนที่ต้องหาคนสอนแทนในช่วงลา พร้อมสถานะว่ามีคนรับแล้วหรือยัง
export async function periodsToCover(db, term, userId, from, to, sf, st) {
  const hol = await holidaySet(db, term.id);
  const out = [];
  for (const d of days(from, to)) {
    if (hol.has(d) || d < term.starts_on || d > term.ends_on || weekdayOf(d) > 5) continue;
    const rows = await all(db,
      `SELECT t.id AS entry_id, t.slot, c.label AS classroom, sb.code, sb.name,
              (SELECT u.display_name FROM substitutions x JOIN users u ON u.id = x.substitute_id WHERE x.timetable_entry_id = t.id AND x.on_date = ? AND x.status <> 'cancelled') AS covered_by
         FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id LEFT JOIN subjects sb ON sb.id = t.subject_id
        WHERE t.term_id = ? AND t.teacher_id = ? AND t.weekday = ? ${sf ? 'AND t.slot BETWEEN ? AND ?' : ''} ORDER BY t.slot`,
      d, term.id, userId, weekdayOf(d), ...(sf ? [sf, st] : []));
    for (const r of rows) out.push({ on_date: d, ...r });
  }
  return out;
}

// ใบลาที่ผู้ใช้คนนี้ตัดสินได้ในขั้นปัจจุบัน
async function canDecide(db, user, l) {
  if (l.user_id === user.id || !['pending', 'acknowledged', 'endorsed'].includes(l.status)) return null;
  if (isDirector(user)) return 'approve';
  if (isDeputy(user) && ['pending', 'acknowledged'].includes(l.status)) return 'endorse';
  if (user.roles.includes('subject_head') && l.status === 'pending' && (await groupHeads(db, l.user_id)).includes(user.id)) return 'acknowledge';
  return null;
}

export async function listLeave(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const mine = await all(db, `SELECT ${LEAVE_COLS} FROM requests l WHERE l.kind = 'staff_leave' AND l.user_id = ? AND l.term_id = ? ORDER BY l.starts_on DESC`, user.id, term.id);
  for (const l of mine) l.days = await leaveDays(db, term, l.kind, l.starts_on, l.ends_on, l.slot_from);
  let queue = [];
  if (isDirector(user) || isDeputy(user) || user.roles.includes('subject_head')) {
    const open = await all(db, `SELECT ${LEAVE_COLS}, u.display_name FROM requests l JOIN users u ON u.id = l.user_id
      WHERE l.kind = 'staff_leave' AND l.status IN ('pending','acknowledged','endorsed') AND l.user_id <> ? ORDER BY l.starts_on`, user.id);
    for (const l of open) { const s = await canDecide(db, user, l); if (s) queue.push({ ...l, step: s }); }
  }
  // สรุปวันลาสะสมของภาคเรียน แยกประเภท
  const totals = {};
  for (const l of mine) if (!['rejected', 'cancelled'].includes(l.status)) totals[l.kind] = (totals[l.kind] || 0) + l.days;
  return json({ mine, queue, totals });
}

export async function decideLeave(env, request, user, id) {
  requireUser(user);
  const db = env.DB;
  const { decision, comment } = await readJson(request);
  need(['yes', 'no'].includes(decision), 'เลือกอนุมัติหรือไม่อนุมัติ');
  const l = await one(db, "SELECT * FROM requests WHERE id = ? AND kind = 'staff_leave'", id);
  need(l, 'ไม่พบใบลา', 404);
  need(l.user_id !== user.id, 'อนุมัติใบลาของตัวเองไม่ได้', 403);
  const s = await canDecide(db, user, l);
  if (!s) throw new HttpError(403, 'ไม่มีสิทธิ์อนุมัติใบลานี้ในขั้นนี้');
  let status, next = [];
  if (decision === 'no') status = 'rejected';
  else if (s === 'approve') status = 'approved';
  else [status, next] = await nextStage(db, l.user_id, s === 'acknowledge' ? 'acknowledged' : 'endorsed');
  const stmts = [step(db, id, s, user.id, decision, comment), db.prepare("UPDATE requests SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id)];
  if (status === 'approved' && !l.slot_from) stmts.push(...(await staffDayStmts(db, l.term_id, [l.user_id], l, user.id)));
  if (status === 'rejected') stmts.push(db.prepare("UPDATE substitutions SET status = 'cancelled', cancelled_by = ?, cancelled_at = datetime('now') WHERE request_id = ? AND status = 'assigned'").bind(user.id, id));
  await db.batch(stmts);
  const msg = status === 'approved' ? 'ใบลาได้รับอนุมัติ' : status === 'rejected' ? 'ใบลาไม่ได้รับอนุมัติ' : `ใบลาผ่านขั้น${s === 'acknowledge' ? 'รับทราบ' : 'เห็นชอบ'} รอ${STAGE_NAME[status]}`;
  await notify(db, [l.user_id], 'leave', msg, l.subject, 'requests', id, user.id);
  if (next.length) await notify(db, next, 'leave', `ใบลารอ${STAGE_NAME[status]}`, l.subject, 'requests', id, user.id);
  await audit(db, user.id, 'leave.' + s, 'requests', id, { status: l.status }, { status, decision });
  return json({ ok: true, status, step: s });
}

// ลงเวลาราชการ (ลา/ไปราชการ) ให้ครูในวันทำการของคำร้อง
async function staffDayStmts(db, termId, userIds, r, by) {
  const st = r.kind === 'travel' || r.leave_kind === 'official' ? 'official' : 'leave';
  const out = [];
  for (const d of await workdays(db, termId, r.starts_on, r.ends_on)) for (const u of userIds) {
    out.push(db.prepare(`INSERT INTO staff_attendance (term_id, user_id, on_date, status, request_id, recorded_by) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, on_date) DO UPDATE SET status = excluded.status, request_id = excluded.request_id, recorded_by = excluded.recorded_by, recorded_at = datetime('now')`)
      .bind(termId, u, d, st, r.id, by));
  }
  return out;
}

export async function cancelLeave(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const l = await one(db, "SELECT * FROM requests WHERE id = ? AND kind = 'staff_leave' AND user_id = ?", id, user.id);
  need(l, 'ไม่พบใบลา', 404);
  need(['pending', 'acknowledged', 'endorsed'].includes(l.status), 'ใบลาที่อนุมัติหรือปิดแล้วยกเลิกเองไม่ได้ แจ้งผู้บริหาร', 409);
  await db.batch([
    db.prepare("UPDATE requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").bind(id),
    db.prepare("UPDATE substitutions SET status = 'cancelled', cancelled_by = ?, cancelled_at = datetime('now') WHERE request_id = ? AND status = 'assigned'").bind(user.id, id),
  ]);
  await audit(db, user.id, 'leave.cancel', 'requests', id);
  return json({ ok: true });
}

// คาบที่ต้องหาครูสอนแทน + ครูที่ว่างคาบนั้น (ลากิจ/ราชการ: เสนอเฉพาะครูต่างกลุ่มสาระ)
export async function leaveCover(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const l = await one(db, `SELECT ${LEAVE_COLS} FROM requests l WHERE l.id = ? AND l.kind = 'staff_leave'`, id);
  need(l, 'ไม่พบใบลา', 404);
  need(l.user_id === user.id || hasRole(user, 'director', 'deputy', 'timetable', 'subject_head'), 'ไม่มีสิทธิ์', 403);
  const term = await one(db, 'SELECT * FROM academic_terms WHERE id = ?', l.term_id);
  const periods = await periodsToCover(db, term, l.user_id, l.starts_on, l.ends_on, l.slot_from, l.slot_to);
  const ownGroup = (await one(db, 'SELECT group_code FROM staff_profiles WHERE user_id = ?', l.user_id))?.group_code || null;
  const otherGroupOnly = ['personal', 'official'].includes(l.kind);
  for (const p of periods) {
    p.candidates = await all(db,
      `SELECT u.id, u.display_name, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS subject_group, sp.group_code,
              (SELECT COUNT(*) FROM substitutions x WHERE x.substitute_id = u.id AND x.term_id = ? AND x.status <> 'cancelled') AS subs_this_term
         FROM users u JOIN user_roles r ON r.user_id = u.id AND r.role_key = 'teacher' LEFT JOIN staff_profiles sp ON sp.user_id = u.id
        WHERE u.status = 'active' AND u.kind = 'staff' AND u.id <> ?
          AND NOT EXISTS (SELECT 1 FROM timetable_entries t WHERE t.term_id = ? AND t.teacher_id = u.id AND t.weekday = ? AND t.slot = ?)
          AND NOT EXISTS (SELECT 1 FROM substitutions x JOIN timetable_entries t ON t.id = x.timetable_entry_id WHERE x.substitute_id = u.id AND x.on_date = ? AND t.slot = ? AND x.status <> 'cancelled')
          AND NOT EXISTS (SELECT 1 FROM staff_attendance a WHERE a.user_id = u.id AND a.on_date = ? AND a.status IN ('leave','official'))
          AND NOT EXISTS (SELECT 1 FROM requests lr WHERE lr.kind = 'staff_leave' AND lr.user_id = u.id AND lr.status IN ('pending','acknowledged','endorsed','approved') AND lr.starts_on <= ? AND lr.ends_on >= ?)
          ${otherGroupOnly && ownGroup ? 'AND (sp.group_code IS NULL OR sp.group_code <> ?)' : ''}
        ORDER BY subs_this_term, u.display_name LIMIT 15`,
      term.id, l.user_id, term.id, weekdayOf(p.on_date), p.slot, p.on_date, p.slot, p.on_date, p.on_date, p.on_date, ...(otherGroupOnly && ownGroup ? [ownGroup] : []));
  }
  return json({ leave: l, other_group_only: otherGroupOnly, periods });
}

// =====================================================================================
// ใบลานักเรียน
// =====================================================================================
const STU_COLS = `l.id, l.term_id, l.student_id, l.leave_kind AS kind, l.starts_on, l.ends_on, l.subject AS reason, l.created_by AS requested_by,
  l.status, l.data, l.created_at, (SELECT decided_by FROM request_steps WHERE request_id = l.id AND step = 'approve') AS decided_by`;
export async function createStudentLeave(env, request, user) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  const sid = Number(b.student_id);
  await studentFor(db, user, sid, term.id);
  need(['sick', 'personal'].includes(b.kind), 'เลือกลาป่วยหรือลากิจ');
  need(isDate(b.starts_on) && isDate(b.ends_on) && b.ends_on >= b.starts_on, 'วันที่ไม่ถูกต้อง');
  need(b.starts_on >= addDays(todayTH(), -7), 'ยื่นลาย้อนหลังได้ไม่เกิน 7 วัน');
  need(txt(b.reason, 300), 'กรอกเหตุผลการลา');
  const staff = STAFF(user);
  const id = (await run(db, `INSERT INTO requests (term_id, kind, student_id, leave_kind, subject, starts_on, ends_on, status, created_by)
    VALUES (?, 'student_leave', ?, ?, ?, ?, ?, ?, ?)`, term.id, sid, b.kind, txt(b.reason, 300), b.starts_on, b.ends_on, staff ? 'approved' : 'pending', user.id)).meta.last_row_id;
  if (staff) await db.batch([step(db, id, 'approve', user.id, 'yes')]);
  else {
    const s = await one(db, 'SELECT prefix, first_name, last_name FROM students WHERE id = ?', sid);
    await notify(db, await homeroomTeachers(db, sid, term.id), 'student_leave', `ใบลา${b.kind === 'sick' ? 'ป่วย' : 'กิจ'}: ${fullName(s)}`, `${b.starts_on} ถึง ${b.ends_on}`, 'requests', id, user.id);
  }
  await audit(db, user.id, 'student_leave.create', 'requests', id, undefined, { kind: b.kind, starts_on: b.starts_on, ends_on: b.ends_on });
  return json({ ok: true, id, status: staff ? 'approved' : 'pending' });
}

// รายการคำร้องของนักเรียนตามสิทธิ์ (ใบลา หรือ ขอออกนอกโรงเรียน)
async function studentRequests(db, user, kind, term) {
  const sel = `SELECT ${STU_COLS}, s.student_code, s.prefix, s.first_name, s.last_name, c.label AS classroom FROM requests l
    JOIN students s ON s.id = l.student_id LEFT JOIN enrollments e ON e.student_id = l.student_id AND e.term_id = l.term_id LEFT JOIN classrooms c ON c.id = e.classroom_id
    WHERE l.kind = ? AND`;
  let rows;
  if (user.kind === 'guardian') rows = await all(db, `${sel} l.student_id IN (SELECT student_id FROM guardians WHERE user_id = ?) ORDER BY l.starts_on DESC LIMIT 200`, kind, user.id);
  else if (user.kind === 'student') rows = await all(db, `${sel} s.user_id = ? ORDER BY l.starts_on DESC LIMIT 200`, kind, user.id);
  else if (hasRole(user, 'director', 'registrar', ...(kind === 'exit' ? ['discipline', 'gate'] : []))) rows = await all(db, `${sel} l.term_id = ? ORDER BY l.status = 'pending' DESC, l.starts_on DESC LIMIT 300`, kind, term.id);
  else rows = await all(db, `${sel} l.term_id = ? AND e.classroom_id IN (SELECT classroom_id FROM classroom_teachers WHERE user_id = ?) ORDER BY l.status = 'pending' DESC, l.starts_on DESC`, kind, term.id, user.id);
  return rows.map((r) => ({ ...r, name: fullName(r), data: r.data ? JSON.parse(r.data) : null }));
}

export async function listStudentLeave(env, user) {
  requireUser(user);
  const db = env.DB;
  return json({ rows: await studentRequests(db, user, 'student_leave', await needTerm(db)) });
}

export async function decideStudentLeave(env, request, user, id) {
  requireUser(user);
  const db = env.DB;
  const { approve } = await readJson(request);
  const l = await one(db, "SELECT * FROM requests WHERE id = ? AND kind IN ('student_leave','exit')", id);
  need(l, 'ไม่พบคำร้อง', 404);
  need(await isHomeroomOf(db, user.id, l.student_id, l.term_id) || hasRole(user, 'director', 'registrar', ...(l.kind === 'exit' ? ['discipline'] : [])), 'เฉพาะครูประจำชั้น', 403);
  need(l.status === 'pending', 'คำร้องนี้ตัดสินแล้ว', 409);
  const status = approve ? 'approved' : 'rejected';
  await db.batch([step(db, id, 'approve', user.id, approve ? 'yes' : 'no'), db.prepare("UPDATE requests SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id)]);
  const what = l.kind === 'exit' ? 'คำขอออกนอกโรงเรียน' : 'ใบลา';
  await notify(db, [l.created_by, ...(await familyOf(db, l.student_id))], l.kind, approve ? `ครูอนุมัติ${what}แล้ว` : `ครูไม่อนุมัติ${what}`, `${l.starts_on}${l.ends_on !== l.starts_on ? ' ถึง ' + l.ends_on : ''}`, 'requests', id, user.id);
  await audit(db, user.id, l.kind + '.decide', 'requests', id, undefined, { status });
  return json({ ok: true, status });
}

// ใบลาที่อนุมัติแล้วของนักเรียนในห้อง ณ วันนั้น → รหัสเช็คชื่อ (4 ลากิจ, 5 ป่วย)
export async function leaveMap(db, classroomId, date) {
  const rows = await all(db,
    `SELECT l.student_id, l.leave_kind FROM requests l JOIN enrollments e ON e.student_id = l.student_id AND e.term_id = l.term_id
      WHERE l.kind = 'student_leave' AND e.classroom_id = ? AND l.status = 'approved' AND l.starts_on <= ? AND l.ends_on >= ?`, classroomId, date, date);
  return Object.fromEntries(rows.map((r) => [r.student_id, r.leave_kind === 'sick' ? 5 : 4]));
}

// =====================================================================================
// ขอออกนอกโรงเรียน: ยื่น → ครูประจำชั้นอนุมัติ → ประตูกด "ออกแล้ว" / "กลับแล้ว" ผู้ปกครองได้รับแจ้งทุกขั้น
// =====================================================================================
const isTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || ''));
export async function createExit(env, request, user) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  const sid = Number(b.student_id);
  await studentFor(db, user, sid, term.id);
  const date = b.on_date || todayTH();
  need(isDate(date) && date >= todayTH() && date <= addDays(todayTH(), 14), 'วันที่ขอออกต้องเป็นวันนี้ถึง 14 วันข้างหน้า');
  need(isTime(b.out_at), 'กรอกเวลาที่จะออก');
  need(!b.back_at || (isTime(b.back_at) && b.back_at > b.out_at), 'เวลากลับต้องหลังเวลาออก');
  need(txt(b.reason, 300), 'กรอกเหตุผลที่ขอออก');
  const data = { out_at: b.out_at, back_at: b.back_at || null, pickup: txt(b.pickup, 120) || null };
  const staff = STAFF(user);
  const id = (await run(db, `INSERT INTO requests (term_id, kind, student_id, subject, starts_on, ends_on, data, status, created_by) VALUES (?, 'exit', ?, ?, ?, ?, ?, ?, ?)`,
    term.id, sid, txt(b.reason, 300), date, date, JSON.stringify(data), staff ? 'approved' : 'pending', user.id)).meta.last_row_id;
  const s = await one(db, 'SELECT prefix, first_name, last_name FROM students WHERE id = ?', sid);
  if (staff) await db.batch([step(db, id, 'approve', user.id, 'yes')]);
  else await notify(db, await homeroomTeachers(db, sid, term.id), 'exit', `ขอออกนอกโรงเรียน: ${fullName(s)}`, `${date} เวลา ${b.out_at}`, 'requests', id, user.id);
  await audit(db, user.id, 'exit.create', 'requests', id, undefined, { on_date: date });
  return json({ ok: true, id, status: staff ? 'approved' : 'pending' });
}
export async function listExit(env, url, user) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  const date = url.searchParams.get('date');
  let rows = await studentRequests(db, user, 'exit', term);
  if (date && isDate(date)) rows = rows.filter((r) => r.starts_on === date);
  return json({ rows, can_gate: hasRole(user, 'gate', 'discipline') });
}
// ประตู: ออกแล้ว / กลับแล้ว (เฉพาะคำขอที่ครูอนุมัติแล้ว ของวันนี้)
export async function gateExit(env, request, user, id) {
  requireRole(user, 'gate', 'discipline');
  const db = env.DB;
  const { action } = await readJson(request);
  need(['out', 'returned'].includes(action), 'เลือก ออกแล้ว หรือ กลับแล้ว');
  const r = await one(db, "SELECT * FROM requests WHERE id = ? AND kind = 'exit'", id);
  need(r, 'ไม่พบคำขอ', 404);
  need(r.starts_on === todayTH(), 'คำขอนี้ไม่ใช่ของวันนี้', 409);
  need(action === 'out' ? r.status === 'approved' : r.status === 'out', action === 'out' ? 'ครูประจำชั้นยังไม่อนุมัติ' : 'ยังไม่ได้บันทึกออก', 409);
  const status = action === 'out' ? 'out' : 'returned';
  await db.batch([step(db, id, status, user.id, 'yes'), db.prepare("UPDATE requests SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id)]);
  const now = new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);
  await notify(db, [r.created_by, ...(await familyOf(db, r.student_id)), ...(await homeroomTeachers(db, r.student_id, r.term_id))], 'exit',
    action === 'out' ? `นักเรียนออกจากโรงเรียนแล้ว เวลา ${now} น.` : `นักเรียนกลับเข้าโรงเรียนแล้ว เวลา ${now} น.`, r.subject, 'requests', id, user.id);
  await audit(db, user.id, 'exit.' + status, 'requests', id);
  return json({ ok: true, status, at: now });
}

// =====================================================================================
// ขอย้ายชุมนุม
// =====================================================================================
export async function requestClubMove(env, request, user) {
  requireUser(user);
  need(user.kind === 'student', 'เฉพาะนักเรียน', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const { to_club_id } = await readJson(request);
  const s = await one(db, 'SELECT id FROM students WHERE user_id = ?', user.id);
  const cur = await one(db, 'SELECT club_id FROM club_members WHERE term_id = ? AND student_id = ?', term.id, s.id);
  need(cur, 'ยังไม่ได้สมัครชุมนุม สมัครได้เลย');
  const to = await one(db, 'SELECT id, name FROM clubs WHERE id = ? AND term_id = ?', to_club_id, term.id);
  need(to, 'ไม่พบชุมนุม', 404);
  need(to.id !== cur.club_id, 'อยู่ชุมนุมนี้อยู่แล้ว');
  need(!(await one(db, "SELECT 1 FROM requests WHERE kind = 'club_move' AND student_id = ? AND term_id = ? AND status = 'pending'", s.id, term.id)), 'มีคำขอย้ายที่รออยู่แล้ว', 409);
  const d = todayTH();
  const id = (await run(db, `INSERT INTO requests (term_id, kind, student_id, subject, starts_on, ends_on, ref_id, data, created_by) VALUES (?, 'club_move', ?, ?, ?, ?, ?, ?, ?)`,
    term.id, s.id, `ขอย้ายไปชุมนุม ${to.name}`, d, d, to.id, JSON.stringify({ from_club_id: cur.club_id }), user.id)).meta.last_row_id;
  await notify(db, await usersWithRole(db, 'club_admin'), 'club', 'คำขอย้ายชุมนุมใหม่', `ไปชุมนุม ${to.name}`, 'requests', id, user.id);
  return json({ ok: true, id });
}

export async function decideClubMove(env, request, user, id) {
  requireRole(user, 'club_admin', 'director');
  const db = env.DB;
  const { approve } = await readJson(request);
  const m = await one(db, "SELECT * FROM requests WHERE id = ? AND kind = 'club_move' AND status = 'pending'", id);
  need(m, 'ไม่พบคำขอ', 404);
  const stmts = [step(db, id, 'approve', user.id, approve ? 'yes' : 'no'), db.prepare("UPDATE requests SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(approve ? 'approved' : 'rejected', id)];
  if (approve) {
    const k = await one(db, 'SELECT capacity FROM clubs WHERE id = ?', m.ref_id);
    const n = (await one(db, 'SELECT COUNT(*) AS n FROM club_members WHERE club_id = ?', m.ref_id)).n;
    need(n < k.capacity, 'ชุมนุมปลายทางเต็มแล้ว', 409);
    stmts.push(db.prepare("UPDATE club_members SET club_id = ?, joined_by = ?, joined_at = datetime('now'), result = NULL WHERE term_id = ? AND student_id = ?").bind(m.ref_id, user.id, m.term_id, m.student_id));
  }
  await db.batch(stmts);
  await notify(db, await familyOf(db, m.student_id), 'club', approve ? 'อนุมัติย้ายชุมนุมแล้ว' : 'ไม่อนุมัติการย้ายชุมนุม', m.subject, 'requests', id, user.id);
  await audit(db, user.id, 'club.move', 'requests', id, undefined, { approve: !!approve });
  return json({ ok: true });
}
export const pendingClubMoves = (db, termId) => all(db, `SELECT x.id, x.student_id, s.prefix, s.first_name, s.last_name, f.name AS from_name, t.name AS to_name, x.created_at
  FROM requests x JOIN students s ON s.id = x.student_id LEFT JOIN clubs f ON f.id = json_extract(x.data, '$.from_club_id') JOIN clubs t ON t.id = x.ref_id
  WHERE x.kind = 'club_move' AND x.term_id = ? AND x.status = 'pending' ORDER BY x.id`, termId);
export const myClubMove = (db, userId, termId) => one(db, `SELECT x.id, x.ref_id AS to_club_id, k.name AS to_name FROM requests x JOIN students s ON s.id = x.student_id JOIN clubs k ON k.id = x.ref_id
  WHERE x.kind = 'club_move' AND s.user_id = ? AND x.term_id = ? AND x.status = 'pending'`, userId, termId);

// =====================================================================================
// จองกิจกรรมหน้าเสาธง (08.00–08.30)
// =====================================================================================
const FLAG_MAX = 2;
const flagCols = `r.id, r.starts_on AS on_date, r.subject AS title, r.status, r.note, r.user_id, u.display_name AS booked_by,
  json_extract(r.data, '$.group_code') AS group_code, (SELECT label FROM subject_groups WHERE code = json_extract(r.data, '$.group_code')) AS group_label,
  (SELECT flag_day FROM subject_groups WHERE code = json_extract(r.data, '$.group_code')) AS group_day,
  json_extract(r.data, '$.n_teachers') AS n_teachers, json_extract(r.data, '$.n_students') AS n_students`;
// กลุ่มที่เป็นเวรวันนั้นขึ้นก่อน แล้วจึงตามลำดับการจอง
const flagSort = (a, b) => (a.on_date < b.on_date ? -1 : a.on_date > b.on_date ? 1 : (b.duty - a.duty) || a.id - b.id);
export async function listFlag(env, url, user) {
  requireUser(user);
  const db = env.DB;
  const student = !STAFF(user);
  const from = student ? todayTH() : (isDate(url.searchParams.get('from')) ? url.searchParams.get('from') : addDays(todayTH(), -7));
  const to = student ? addDays(todayTH(), 1) : addDays(from, 60);
  const rows = (await all(db, `SELECT ${flagCols} FROM requests r JOIN users u ON u.id = r.user_id
    WHERE r.kind = 'flag_booking' AND r.starts_on BETWEEN ? AND ? AND r.status IN (${student ? "'approved'" : "'pending','approved','rejected'"}) ORDER BY r.starts_on, r.id`, from, to))
    .map((r) => ({ ...r, duty: r.group_day && r.group_day === weekdayOf(r.on_date) ? 1 : 0 })).sort(flagSort);
  const groups = student ? [] : await all(db, 'SELECT code, label, flag_day FROM subject_groups ORDER BY sort_order, label');
  const mine = STAFF(user) ? (await one(db, 'SELECT group_code FROM staff_profiles WHERE user_id = ?', user.id))?.group_code || null : null;
  return json({ from, to, rows, groups, my_group: mine, max_per_day: FLAG_MAX, can_decide: hasRole(user, 'discipline', 'director') });
}
export async function bookFlag(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครู', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  need(isDate(b.on_date) && b.on_date > todayTH(), 'จองล่วงหน้าได้ตั้งแต่พรุ่งนี้');
  need(weekdayOf(b.on_date) <= 5 && !(await holidaySet(db, term.id)).has(b.on_date), 'วันที่เลือกเป็นวันหยุด');
  need(txt(b.title, 200), 'กรอกกิจกรรมที่จะทำหน้าเสาธง');
  // จำนวนครูและนักเรียนที่ร่วมกิจกรรม (ตามระบบเดิม 22 ธ.ค.)
  const cnt = (v, max) => (v === undefined || v === null || v === '' ? null : Math.trunc(Number(v)));
  const nT = cnt(b.n_teachers), nS = cnt(b.n_students);
  need((nT === null || (nT >= 0 && nT <= 300)) && (nS === null || (nS >= 0 && nS <= 5000)), 'จำนวนผู้ร่วมกิจกรรมไม่ถูกต้อง');
  const g = (await one(db, 'SELECT group_code FROM staff_profiles WHERE user_id = ?', user.id))?.group_code;
  need(g, 'ยังไม่ได้ตั้งกลุ่มสาระของท่าน แจ้งผู้ดูแลระบบ');
  const taken = (await one(db, "SELECT COUNT(*) AS n FROM requests WHERE kind = 'flag_booking' AND starts_on = ? AND status IN ('pending','approved')", b.on_date)).n;
  const dutyDay = (await one(db, 'SELECT flag_day FROM subject_groups WHERE code = ?', g))?.flag_day === weekdayOf(b.on_date);
  need(taken < FLAG_MAX || dutyDay, `วันนี้มีการจองครบ ${FLAG_MAX} รายการแล้ว`, 409);
  need(!(await one(db, "SELECT 1 FROM requests WHERE kind = 'flag_booking' AND starts_on = ? AND status IN ('pending','approved') AND json_extract(data, '$.group_code') = ?", b.on_date, g)), 'กลุ่มสาระของท่านจองวันนี้ไว้แล้ว', 409);
  const id = (await run(db, `INSERT INTO requests (term_id, kind, user_id, subject, starts_on, ends_on, data, note, created_by) VALUES (?, 'flag_booking', ?, ?, ?, ?, ?, ?, ?)`,
    term.id, user.id, txt(b.title, 200), b.on_date, b.on_date, JSON.stringify({ group_code: g, n_teachers: nT, n_students: nS }), txt(b.note, 300) || null, user.id)).meta.last_row_id;
  await notify(db, await usersWithRole(db, 'discipline'), 'flag', `จองหน้าเสาธง ${b.on_date}`, txt(b.title, 200), 'requests', id, user.id);
  return json({ ok: true, id, duty: dutyDay });
}
export async function decideFlag(env, request, user, id) {
  requireRole(user, 'discipline', 'director');
  const db = env.DB;
  const { approve, note } = await readJson(request);
  const r = await one(db, "SELECT * FROM requests WHERE id = ? AND kind = 'flag_booking' AND status = 'pending'", id);
  need(r, 'ไม่พบการจองที่รออนุมัติ', 404);
  await db.batch([step(db, id, 'approve', user.id, approve ? 'yes' : 'no', note), db.prepare("UPDATE requests SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(approve ? 'approved' : 'rejected', id)]);
  await notify(db, [r.user_id], 'flag', approve ? `อนุมัติกิจกรรมหน้าเสาธง ${r.starts_on}` : `ไม่อนุมัติกิจกรรมหน้าเสาธง ${r.starts_on}`, note || r.subject, 'requests', id, user.id);
  return json({ ok: true });
}
export async function cancelFlag(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const r = await one(db, "SELECT * FROM requests WHERE id = ? AND kind = 'flag_booking' AND status IN ('pending','approved')", id);
  need(r && (r.user_id === user.id || hasRole(user, 'discipline', 'director')), 'ไม่พบการจอง', 404);
  await run(db, "UPDATE requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?", id);
  return json({ ok: true });
}
// งานตามเวลา: เตือนครูที่จองหน้าเสาธงของวันพรุ่งนี้ (ครั้งเดียวต่อวัน)
export async function flagReminders(db) {
  const tmr = addDays(todayTH(), 1);
  const rows = await all(db, `SELECT r.id, r.user_id, r.subject FROM requests r WHERE r.kind = 'flag_booking' AND r.status = 'approved' AND r.starts_on = ?
    AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.entity = 'requests' AND n.entity_id = CAST(r.id AS TEXT) AND n.kind = 'flag_remind')`, tmr);
  for (const r of rows) await notify(db, [r.user_id], 'flag_remind', 'พรุ่งนี้มีกิจกรรมหน้าเสาธง 08.00 น.', r.subject, 'requests', r.id, null);
  return rows.length;
}

// =====================================================================================
// คำสั่งไปราชการ (งานบุคคล / ผู้บริหาร / ธุรการ)
// ค่าใช้จ่าย: 1 เบี้ยเลี้ยง (ตามสิทธิ์/2 ใน 3/1 ใน 3/ไม่เบิก + เฉพาะวันไป-กลับ) 2 ค่าพาหนะ 3 ที่พัก 4 ผู้จัดออกให้ (ระบุหน่วยงาน) 5 ไม่ผูกพันงบ (เลือกแล้วห้ามมี 1–4)
// =====================================================================================
const ALLOW = ['full', '2of3', '1of3', 'none'];
function readExpenses(e = {}) {
  const x = {
    allowance: ALLOW.includes(e.allowance) ? e.allowance : null, travel_days_only: !!e.travel_days_only,
    vehicle: ['public', 'private', 'school', null].includes(e.vehicle ?? null) ? e.vehicle ?? null : null, driver: !!e.driver,
    lodging: !!e.lodging, organizer: txt(e.organizer, 200) || null, no_budget: !!e.no_budget,
  };
  need(!(x.no_budget && (x.allowance && x.allowance !== 'none' || x.vehicle || x.lodging || x.organizer)), 'ข้อ 5 (ไม่ผูกพันงบ) เลือกร่วมกับข้อ 1–4 ไม่ได้');
  need(!(e.from_organizer && !x.organizer), 'ข้อ 4 ต้องระบุชื่อหน่วยงานผู้จัด');
  return x;
}
export async function listTravel(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะบุคลากร', 403);
  const db = env.DB;
  const all_ = hasRole(user, 'hr', 'director', 'news');
  const rows = await all(db, `SELECT r.id, r.subject AS title, r.starts_on, r.ends_on, r.status, r.data, r.created_at, u.display_name AS by_name,
      (SELECT group_concat(pu.display_name, ', ') FROM request_people p JOIN users pu ON pu.id = p.user_id WHERE p.request_id = r.id) AS people
    FROM requests r LEFT JOIN users u ON u.id = r.created_by WHERE r.kind = 'travel'
    ${all_ ? '' : 'AND r.id IN (SELECT request_id FROM request_people WHERE user_id = ?)'} ORDER BY r.starts_on DESC LIMIT 200`, ...(all_ ? [] : [user.id]));
  return json({ rows: rows.map((r) => ({ ...r, data: JSON.parse(r.data || '{}') })), can_issue: all_ });
}
export async function saveTravel(env, request, user) {
  requireRole(user, 'hr', 'director', 'news');
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  need(txt(b.title, 300), 'กรอกเรื่องที่ไปราชการ');
  need(isDate(b.starts_on) && isDate(b.ends_on) && b.ends_on >= b.starts_on, 'วันที่ไม่ถูกต้อง');
  const people = [...new Set((b.people || []).map((p) => Number(p.user_id || p)).filter(Boolean))];
  need(people.length, 'เลือกผู้ไปราชการอย่างน้อย 1 คน');
  const ok = await all(db, `SELECT id FROM users WHERE kind = 'staff' AND status = 'active' AND id IN (${people.map(() => '?').join(',')})`, ...people);
  need(ok.length === people.length, 'มีรายชื่อที่ไม่ใช่บุคลากร');
  const year = Number(String(b.starts_on).slice(0, 4)) + 543;
  const no = (await one(db, "SELECT COUNT(*) + 1 AS n FROM requests WHERE kind = 'travel' AND CAST(json_extract(data, '$.year_be') AS INTEGER) = ?", year)).n;
  const data = { order_no: `${no}/${year}`, year_be: year, place: txt(b.place, 200) || null, expenses: readExpenses(b.expenses), thai_digits: !!b.thai_digits };
  const id = (await run(db, `INSERT INTO requests (term_id, kind, user_id, subject, starts_on, ends_on, data, status, created_by) VALUES (?, 'travel', ?, ?, ?, ?, ?, 'approved', ?)`,
    term.id, user.id, txt(b.title, 300), b.starts_on, b.ends_on, JSON.stringify(data), user.id)).meta.last_row_id;
  const duty = new Map((b.people || []).filter((p) => p && p.user_id).map((p) => [Number(p.user_id), txt(p.duty, 120) || null]));
  const r = { id, kind: 'travel', starts_on: b.starts_on, ends_on: b.ends_on };
  await db.batch([...people.map((u) => db.prepare('INSERT INTO request_people (request_id, user_id, duty) VALUES (?, ?, ?)').bind(id, u, duty.get(u) || null)),
    ...(await staffDayStmts(db, term.id, people, r, user.id))]);
  // ลงข่าว E-Office ประเภทคำสั่ง ให้ทุกคนในคำสั่งกดรับทราบ
  const newsId = (await run(db, `INSERT INTO news (category, title, body, doc_no, doc_date, audience, recipients_only, must_ack, created_by, source, source_ref)
    VALUES ('คำสั่ง', ?, ?, ?, ?, 'staff', 1, 1, ?, 'travel', ?)`, `คำสั่งไปราชการ: ${txt(b.title, 200)}`, `${b.starts_on} ถึง ${b.ends_on}${data.place ? ' ณ ' + data.place : ''}`,
    `ที่ ${data.order_no}`, todayTH(), user.id, String(id))).meta.last_row_id;
  await db.batch(people.map((u) => db.prepare('INSERT INTO news_recipients (news_id, user_id) VALUES (?, ?)').bind(newsId, u)));
  await notify(db, people, 'news', `คำสั่งไปราชการ ที่ ${data.order_no}`, txt(b.title, 200), 'news', newsId, user.id);
  await audit(db, user.id, 'travel.issue', 'requests', id, undefined, { people: people.length, order_no: data.order_no });
  return json({ ok: true, id, order_no: data.order_no, news_id: newsId });
}
export async function cancelTravel(env, user, id) {
  requireRole(user, 'hr', 'director', 'news');
  const db = env.DB;
  const r = await one(db, "SELECT * FROM requests WHERE id = ? AND kind = 'travel' AND status = 'approved'", id);
  need(r, 'ไม่พบคำสั่ง', 404);
  await db.batch([db.prepare("UPDATE requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").bind(id),
    db.prepare("DELETE FROM staff_attendance WHERE request_id = ? AND status = 'official'").bind(id),
    db.prepare("UPDATE news SET status = 'archived', updated_at = datetime('now') WHERE source = 'travel' AND source_ref = ?").bind(String(id))]);
  await audit(db, user.id, 'travel.cancel', 'requests', id);
  return json({ ok: true });
}
// คำสั่งฉบับเต็ม (พิมพ์ A4): รายชื่อพร้อมตำแหน่ง/หน้าที่ และผู้ลงนาม
export async function travelDetail(env, user, id) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะบุคลากร', 403);
  const db = env.DB;
  const r = await one(db, "SELECT id, subject AS title, starts_on, ends_on, status, data, created_at FROM requests WHERE id = ? AND kind = 'travel'", id);
  need(r, 'ไม่พบคำสั่ง', 404);
  const people = await all(db, `SELECT u.id, u.display_name, sp.position, sp.academic_rank, p.duty FROM request_people p JOIN users u ON u.id = p.user_id
    LEFT JOIN staff_profiles sp ON sp.user_id = u.id WHERE p.request_id = ? ORDER BY sp.staff_code, u.display_name`, id);
  need(hasRole(user, 'hr', 'director', 'news') || people.some((p) => p.id === user.id), 'ไม่มีสิทธิ์', 403);
  const signer = await one(db, `SELECT u.display_name, sp.position FROM users u JOIN user_roles r ON r.user_id = u.id AND r.role_key = 'director' LEFT JOIN staff_profiles sp ON sp.user_id = u.id
    WHERE u.status = 'active' AND u.kind = 'staff' AND NOT EXISTS (SELECT 1 FROM user_roles d WHERE d.user_id = u.id AND d.role_key = 'deputy') ORDER BY u.id LIMIT 1`);
  return json({ ...r, data: JSON.parse(r.data || '{}'), people, signer });
}
