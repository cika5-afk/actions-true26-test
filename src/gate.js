// เช็คกักแถว (ก) / มาสาย (ส) แบบระบบเดิม Actions2026:
// แป้นตัวเลขรหัสนักเรียน → ตรวจหน้า → เข้ารายการรอบันทึก → บันทึกครั้งเดียวทั้งชุด
// 1 คน 1 สถานะต่อวัน · ก ไม่เขียนทับ ส · ส เปลี่ยนจาก ก ได้ · ลบ (แจ้งผิด) ได้
import { all, one, currentTerm, audit } from './db.js';
import { hasRole, requireUser } from './auth.js';
import { json, need, readJson, isDate, todayTH, chunk } from './util.js';

const canGate = (u) => hasRole(u, 'gate', 'discipline', 'director');
const canBackdate = (u) => hasRole(u, 'discipline', 'director');
const KIND = { 'ก': 'detention', 'ส': 'late' };
const MARK = { detention: 'ก', late: 'ส' };
const CODE = { detention: 7, late: 3 };
const nowHM = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);

// ข้อมูลเริ่มต้นของหน้าเช็ค: รายชื่อนักเรียนทั้งโรงเรียน (ค้นในเครื่องได้ทันทีแบบระบบเดิม) + สิทธิ์
export async function init(env, user) {
  requireUser(user);
  need(canGate(user), 'ยังไม่ได้รับสิทธิ์เช็คสาย/กักแถว', 403);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null, students: [] });
  const students = await all(
    db,
    `SELECT s.id, s.student_code AS code, COALESCE(s.prefix, '') || s.first_name || ' ' || s.last_name AS name, s.photo_url AS photo,
            c.label AS room, e.number AS no
       FROM enrollments e JOIN students s ON s.id = e.student_id JOIN classrooms c ON c.id = e.classroom_id LEFT JOIN grade_levels gl ON gl.code = c.grade_code
      WHERE e.term_id = ? AND s.status = 'active' ORDER BY gl.sort_order, c.room_no, e.number`,
    term.id,
  );
  const line = await one(db, 'SELECT starts, ends FROM period_slots WHERE term_id = ? AND slot = 0', term.id);
  const p1 = await one(db, 'SELECT starts FROM period_slots WHERE term_id = ? AND slot = 1', term.id);
  return json({
    term, today: todayTH(), students,
    marks: ['ก', 'ส'], backdate: canBackdate(user), dash: hasRole(user, 'director', 'discipline'),
    times: { flag_start: line?.starts || '07:50', flag_end: line?.ends || '08:10', late_start: p1?.starts || '08:30' },
    pen: { 'ก': -1, 'ส': -2 },
  });
}

// สถานะของวันหนึ่ง: { student_id: 'ก' | 'ส' }
export async function day(env, url, user) {
  requireUser(user);
  need(canGate(user) || hasRole(user, 'registrar'), 'ไม่มีสิทธิ์', 403);
  const date = url.searchParams.get('date') || todayTH();
  need(isDate(date), 'วันที่ไม่ถูกต้อง');
  const rows = await all(env.DB, 'SELECT student_id, kind, at_time FROM gate_logs WHERE on_date = ?', date);
  const map = {};
  const at = {};
  for (const r of rows) if (!map[r.student_id] || r.kind === 'late') { map[r.student_id] = MARK[r.kind]; at[r.student_id] = r.at_time; }
  return json({ date, map, at });
}

// บันทึกทั้งชุด: { date, items: [{ student_id, mark: 'ก' | 'ส' | '' }] }  ('' = ลบรายการที่แจ้งผิด)
export async function save(env, request, user) {
  requireUser(user);
  need(canGate(user), 'ยังไม่ได้รับสิทธิ์เช็คสาย/กักแถว', 403);
  const db = env.DB;
  const term = await currentTerm(db);
  need(term, 'ยังไม่มีภาคเรียนปัจจุบัน');
  const body = await readJson(request);
  const today = todayTH();
  const date = body.date || today;
  need(isDate(date) && date <= today && date >= term.starts_on, 'วันที่ไม่ถูกต้อง');
  need(date === today || canBackdate(user), 'บันทึกย้อนหลังได้เฉพาะงานกิจการนักเรียน/ผู้บริหาร', 403);
  const items = (Array.isArray(body.items) ? body.items : []).filter((i) => i && Number(i.student_id) && (i.mark === '' || KIND[i.mark]));
  need(items.length && items.length <= 300, 'ไม่มีรายการ หรือมากเกินไป (สูงสุด 300)');
  const ids = [...new Set(items.map((i) => Number(i.student_id)))];

  // โหลดของเดิมทีเดียว
  const enr = new Map();
  const old = new Map();
  for (const part of chunk(ids, 90)) {
    const q = part.map(() => '?').join(',');
    (await all(db, `SELECT e.student_id, e.classroom_id FROM enrollments e WHERE e.term_id = ? AND e.student_id IN (${q})`, term.id, ...part)).forEach((r) => enr.set(r.student_id, r.classroom_id));
    (await all(db, `SELECT student_id, kind FROM gate_logs WHERE on_date = ? AND student_id IN (${q})`, date, ...part)).forEach((r) => {
      const cur = old.get(r.student_id);
      if (!cur || r.kind === 'late') old.set(r.student_id, r.kind);
    });
  }
  // รอบเช็คเข้าแถวของห้องที่เกี่ยวข้อง
  const rooms = [...new Set(ids.map((id) => enr.get(id)).filter(Boolean))];
  const sess = new Map();
  if (rooms.length) {
    await db.batch(rooms.map((c) => db.prepare('INSERT OR IGNORE INTO attendance_sessions (classroom_id, on_date, slot, taken_by) VALUES (?, ?, 0, ?)').bind(c, date, user.id)));
    const got = await db.batch(rooms.map((c) => db.prepare('SELECT id FROM attendance_sessions WHERE classroom_id = ? AND on_date = ? AND slot = 0').bind(c, date)));
    rooms.forEach((c, i) => sess.set(c, got[i].results[0].id));
  }
  const at = date === today ? nowHM() : '-';
  const stmts = [];
  const skipped = [];
  let done = 0;
  for (const it of items) {
    const sid = Number(it.student_id);
    const cid = enr.get(sid);
    if (!cid) { skipped.push(sid); continue; }
    const was = old.get(sid);
    const kind = KIND[it.mark] || null;
    if (kind === 'detention' && was === 'late') { skipped.push(sid); continue; } // ก ไม่เขียนทับ ส
    if (kind && kind === was) { skipped.push(sid); continue; }
    const session = sess.get(cid);
    stmts.push(db.prepare('DELETE FROM gate_logs WHERE student_id = ? AND on_date = ?').bind(sid, date));
    if (kind) {
      stmts.push(db.prepare('INSERT INTO gate_logs (term_id, student_id, on_date, kind, at_time, recorded_by) VALUES (?, ?, ?, ?, ?, ?)').bind(term.id, sid, date, kind, at, user.id));
      // สถานะเข้าแถว: ใส่เมื่อยังไม่เช็ก / เช็กว่าขาด / เป็นค่าที่ประตูใส่ไว้เอง
      stmts.push(db.prepare(
        `INSERT INTO attendance_marks (session_id, student_id, code, note, marked_by) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(session_id, student_id) DO UPDATE SET code = excluded.code, note = excluded.note, marked_by = excluded.marked_by, marked_at = datetime('now')
         WHERE attendance_marks.code = 2 OR attendance_marks.note LIKE 'ประตู%'`,
      ).bind(session, sid, CODE[kind], `ประตู${at !== '-' ? ' ' + at : ' (ย้อนหลัง)'}`, user.id));
    } else {
      // ลบ (แจ้งผิด): เอาสถานะที่ประตูใส่ไว้ออก ให้ครูประจำชั้นเช็กใหม่
      stmts.push(db.prepare("DELETE FROM attendance_marks WHERE session_id = ? AND student_id = ? AND note LIKE 'ประตู%'").bind(session, sid));
    }
    done++;
  }
  if (stmts.length) {
    stmts.push(db.prepare('INSERT INTO audit_log (user_id, action, entity, entity_id, after) VALUES (?, ?, ?, ?, ?)').bind(user.id, 'gate.save', 'gate_logs', date, JSON.stringify({ n: done, items: items.slice(0, 50) })));
    for (const part of chunk(stmts, 200)) await db.batch(part);
  }
  return json({ ok: true, saved: done, skipped, message: done ? `บันทึกแล้ว ${done} รายการ` + (skipped.length ? ` · ข้าม ${skipped.length} (มีอยู่แล้ว/ก ไม่เขียนทับ ส)` : '') : 'ไม่มีรายการที่ต้องบันทึก' });
}

// สรุปช่วงวัน (ผู้บริหาร/กิจการนักเรียน)
export async function summary(env, url, user) {
  requireUser(user);
  need(hasRole(user, 'director', 'discipline', 'gate'), 'ไม่มีสิทธิ์', 403);
  const db = env.DB;
  const term = await currentTerm(db);
  const to = url.searchParams.get('to') || todayTH();
  const from = url.searchParams.get('from') || to;
  need(isDate(from) && isDate(to), 'วันที่ไม่ถูกต้อง');
  const rows = await all(
    db,
    `SELECT g.on_date, g.kind, g.at_time, s.id AS student_id, s.student_code AS code, COALESCE(s.prefix, '') || s.first_name || ' ' || s.last_name AS name,
            c.label AS room, c.grade_code AS grade, e.number AS no
       FROM gate_logs g JOIN students s ON s.id = g.student_id
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = ? LEFT JOIN classrooms c ON c.id = e.classroom_id LEFT JOIN grade_levels gl ON gl.code = c.grade_code
      WHERE g.on_date BETWEEN ? AND ? ORDER BY g.on_date, gl.sort_order, c.room_no, e.number`,
    term?.id || 0, from, to,
  );
  return json({ from, to, rows: rows.map((r) => ({ ...r, mark: MARK[r.kind] })) });
}
