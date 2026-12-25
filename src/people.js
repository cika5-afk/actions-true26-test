// รุ่น 0.6: ระบบที่ระบบเดิมมีแต่ ActionsTrue26 ยังขาด
//   งานบุคคล (ทะเบียนบุคลากร สถานะ มาสาย สรุปการมาปฏิบัติราชการ ลาค่อมวันหยุด) · ปฏิทินผู้บริหารอยู่/ไม่อยู่
//   งานทะเบียน (ค้นหา เปลี่ยนสถานะ) · ข้อมูลเชิงลึก DMC ตามสิทธิ์ · บันทึกดูแลนักเรียน/เยี่ยมบ้าน
//   รูปนักเรียน (อัปโหลด ครูที่ปรึกษาตรวจ +10 ความดี) · เช็คแต่งกาย · ให้ความดีด้วย QR · เวรสภานักเรียนที่ประตู · ขอบคุณครู
import { all, one, run, audit, currentTerm, getSetting, setSetting } from './db.js';
import { hasRole, requireUser, requireRole } from './auth.js';
import { HttpError, json, need, readJson, isDate, isTime, todayTH, addDays, chunk, encryptSecret, decryptSecret, randomToken } from './util.js';
import { notify, usersWithRole, isHomeroomOf, weekdayOf } from './requests.js';

const STAFF = (u) => u && u.kind === 'staff';
const fullName = (s) => `${s.prefix || ''}${s.first_name} ${s.last_name}`;
const txt = (v, n) => { const s = String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n); return s || null; };
async function needTerm(db) {
  const t = await currentTerm(db);
  need(t, 'ยังไม่มีภาคเรียนปัจจุบัน แจ้งผู้ดูแลระบบ', 409);
  return t;
}
const days = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
const nowHM = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);

// =====================================================================================
// งานบุคคล
// =====================================================================================
const HR_STATUS = ['active', 'moved', 'retired', 'left', 'died'];
const HR_FIELDS = ['position', 'group_code', 'phone', 'employment', 'academic_rank', 'position_no', 'qualification', 'major', 'division'];
// ขอบเขต: งานบุคคล/ผู้บริหาร เห็นทุกคน · หัวหน้ากลุ่มสาระเห็นกลุ่มตัวเอง (ดูอย่างเดียว)
async function hrScope(db, user) {
  if (hasRole(user, 'hr', 'director')) return { all: true, edit: hasRole(user, 'hr'), group: null };
  if (user.roles.includes('subject_head')) return { all: false, edit: false, group: (await one(db, 'SELECT group_code FROM staff_profiles WHERE user_id = ?', user.id))?.group_code || '-' };
  throw new HttpError(403, 'สำหรับงานบุคคล ผู้บริหาร และหัวหน้ากลุ่มสาระ');
}
export async function hrStaff(env, url, user) {
  requireUser(user);
  const db = env.DB;
  const sc = await hrScope(db, user);
  const showOut = url.searchParams.get('all') === '1';
  const rows = await all(db, `SELECT u.id, u.display_name, u.email, u.status AS account, sp.staff_code, sp.position, sp.group_code,
      (SELECT label FROM subject_groups WHERE code = sp.group_code) AS group_label, sp.phone, sp.employment, sp.academic_rank, sp.position_no,
      sp.qualification, sp.major, sp.division, COALESCE(sp.hr_status, 'active') AS hr_status, sp.hr_effective_on, sp.hr_updated_at
    FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id WHERE u.kind = 'staff'
    ${sc.all ? '' : 'AND sp.group_code = ?'} ${showOut ? '' : "AND COALESCE(sp.hr_status, 'active') = 'active'"}
    ORDER BY sp.group_code, sp.staff_code, u.display_name`, ...(sc.all ? [] : [sc.group]));
  const groups = await all(db, 'SELECT code, label, sort_order, flag_day FROM subject_groups ORDER BY sort_order, label');
  return json({ rows, groups, can_edit: sc.edit, statuses: HR_STATUS });
}
export async function hrSave(env, request, user, id) {
  requireRole(user, 'hr');
  const db = env.DB;
  const u = await one(db, "SELECT id, status FROM users WHERE id = ? AND kind = 'staff'", id);
  need(u, 'ไม่พบบุคลากร', 404);
  const b = await readJson(request);
  const before = await one(db, 'SELECT * FROM staff_profiles WHERE user_id = ?', id);
  const v = {};
  for (const k of HR_FIELDS) v[k] = k in b ? txt(b[k], 120) : before?.[k] ?? null;
  if (v.group_code) need(await one(db, 'SELECT 1 FROM subject_groups WHERE code = ?', v.group_code), 'ไม่พบกลุ่มสาระ');
  const st = b.hr_status && HR_STATUS.includes(b.hr_status) ? b.hr_status : before?.hr_status || 'active';
  const eff = b.hr_effective_on ? b.hr_effective_on : null;
  need(st === 'active' || isDate(eff), 'สถานะย้าย/เกษียณ/ลาออก ต้องระบุวันที่มีผล');
  await run(db, `INSERT INTO staff_profiles (user_id, ${HR_FIELDS.join(', ')}, hr_status, hr_effective_on, hr_updated_by, hr_updated_at)
    VALUES (?, ${HR_FIELDS.map(() => '?').join(', ')}, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET ${HR_FIELDS.map((k) => `${k} = excluded.${k}`).join(', ')}, hr_status = excluded.hr_status,
      hr_effective_on = excluded.hr_effective_on, hr_updated_by = excluded.hr_updated_by, hr_updated_at = excluded.hr_updated_at`,
    id, ...HR_FIELDS.map((k) => v[k]), st, st === 'active' ? null : eff, user.id);
  // ไม่ลบบัญชี: พ้นวันที่มีผลแล้วปิดการเข้าระบบ และซ่อนจากทำเนียบ/เว็บ
  if (st !== 'active' && eff <= todayTH()) await run(db, "UPDATE users SET status = 'disabled' WHERE id = ?", id);
  if (st === 'active' && before?.hr_status && before.hr_status !== 'active') await run(db, "UPDATE users SET status = 'active' WHERE id = ? AND status = 'disabled'", id);
  await audit(db, user.id, 'hr.save', 'staff_profiles', id, before, { ...v, hr_status: st, hr_effective_on: eff });
  return json({ ok: true });
}
// งานตามเวลา: ปิดบัญชีบุคลากรที่ถึงวันมีผลของการย้าย/เกษียณ/ลาออก
export const hrNightly = (db) => run(db, "UPDATE users SET status = 'disabled' WHERE status <> 'disabled' AND id IN (SELECT user_id FROM staff_profiles WHERE hr_status <> 'active' AND hr_effective_on <= ?)", todayTH());

// ครูมาสาย (บันทึกโดยงานบุคคล/ผู้บริหาร)
export async function hrLate(env, request, user) {
  requireRole(user, 'hr', 'director');
  const db = env.DB;
  const term = await currentTerm(db);
  const b = await readJson(request);
  const date = b.on_date || todayTH();
  need(isDate(date), 'วันที่ไม่ถูกต้อง');
  if (b.remove) {
    await run(db, "DELETE FROM staff_attendance WHERE user_id = ? AND on_date = ? AND status = 'late'", Number(b.user_id), date);
    return json({ ok: true });
  }
  need(isTime(b.at_time), 'กรอกเวลามาถึง (HH:MM)');
  const r = await run(db, `INSERT INTO staff_attendance (term_id, user_id, on_date, status, at_time, note, recorded_by) VALUES (?, ?, ?, 'late', ?, ?, ?)
    ON CONFLICT(user_id, on_date) DO UPDATE SET status = 'late', at_time = excluded.at_time, note = excluded.note, recorded_by = excluded.recorded_by, recorded_at = datetime('now')
    WHERE staff_attendance.request_id IS NULL`, term?.id || null, Number(b.user_id), date, b.at_time, txt(b.note, 200), user.id);
  need(r.meta.changes, 'วันนี้ครูท่านนี้มีใบลาหรือไปราชการอยู่แล้ว', 409);
  return json({ ok: true });
}

// รอบประเมิน: 1 ต.ค.–31 มี.ค. / 1 เม.ย.–30 ก.ย.
function roundOf(date) {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  if (m >= 10) return [`${y}-10-01`, `${y + 1}-03-31`];
  if (m <= 3) return [`${y - 1}-10-01`, `${y}-03-31`];
  return [`${y}-04-01`, `${y}-09-30`];
}
// วันหยุดทั้งโรงเรียน (ไม่นับวันที่หยุดเฉพาะนักเรียน เช่น สอบ แข่ง กีฬา ปิดภาค)
const NOT_OFF = /ปิดภาค|สอบ|แข่ง|กีฬา|ค่าย|ทัศนศึกษา|นักเรียน/;
async function offDays(db, from, to) {
  const rows = await all(db, "SELECT on_date, COALESCE(ends_on, on_date) AS ends_on, label FROM holidays WHERE scope_kind = 'all' AND on_date <= ? AND COALESCE(ends_on, on_date) >= ?", to, from);
  const set = new Set();
  for (const h of rows) if (!NOT_OFF.test(h.label)) for (const d of days(h.on_date, h.ends_on)) set.add(d);
  return set;
}
export async function hrSummary(env, url, user) {
  requireUser(user);
  const db = env.DB;
  const sc = await hrScope(db, user);
  let [from, to] = roundOf(todayTH());
  if (isDate(url.searchParams.get('from'))) from = url.searchParams.get('from');
  if (isDate(url.searchParams.get('to'))) to = url.searchParams.get('to');
  need(from <= to && to <= addDays(from, 400), 'ช่วงวันที่ไม่ถูกต้อง');
  const off = await offDays(db, addDays(from, -10), addDays(to, 10));
  const isOff = (d) => weekdayOf(d) > 5 || off.has(d);
  const staff = await all(db, `SELECT u.id, u.display_name, sp.staff_code, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS group_label FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id
    WHERE u.kind = 'staff' AND COALESCE(sp.hr_status, 'active') = 'active' ${sc.all ? '' : 'AND sp.group_code = ?'} ORDER BY sp.group_code, sp.staff_code`, ...(sc.all ? [] : [sc.group]));
  const leaves = await all(db, `SELECT user_id, leave_kind, starts_on, ends_on, slot_from FROM requests WHERE kind = 'staff_leave' AND status = 'approved' AND starts_on <= ? AND ends_on >= ?`, to, from);
  const travel = await all(db, `SELECT p.user_id, r.starts_on, r.ends_on FROM requests r JOIN request_people p ON p.request_id = r.id WHERE r.kind = 'travel' AND r.status = 'approved' AND r.starts_on <= ? AND r.ends_on >= ?`, to, from);
  const late = await all(db, "SELECT user_id, COUNT(*) AS n FROM staff_attendance WHERE status = 'late' AND on_date BETWEEN ? AND ? GROUP BY user_id", from, to);
  const lateBy = new Map(late.map((r) => [r.user_id, r.n]));
  const by = new Map(staff.map((s) => [s.id, { ...s, sick: 0, personal: 0, official: 0, late: lateBy.get(s.id) || 0, times: 0, flags: [] }]));
  const clip = (a, b) => [a < from ? from : a, b > to ? to : b];
  for (const l of leaves) {
    const o = by.get(l.user_id); if (!o) continue;
    const [a, b] = clip(l.starts_on, l.ends_on);
    const n = l.starts_on === l.ends_on && l.slot_from ? 0.5 : l.leave_kind === 'sick' ? days(a, b).length : days(a, b).filter((d) => !isOff(d)).length;
    const k = l.leave_kind === 'sick' ? 'sick' : l.leave_kind === 'official' ? 'official' : 'personal';
    o[k] += n; o.times++;
    // ลาค่อมวันหยุด: ลาวันทำการก่อนและหลังช่วงหยุดเดียวกัน · ลาติดวันหยุดยาว: ติดช่วงหยุดตั้งแต่ 3 วันด้านเดียว
    if (k !== 'official') {
      const before = addDays(l.starts_on, -1), after = addDays(l.ends_on, 1);
      let s = before, n1 = 0; while (isOff(s) && n1 < 15) { s = addDays(s, -1); n1++; }
      let e = after, n2 = 0; while (isOff(e) && n2 < 15) { e = addDays(e, 1); n2++; }
      if (n1 && leaves.some((x) => x !== l && x.user_id === l.user_id && x.ends_on === s)) o.flags.push({ kind: 'straddle', on: l.starts_on });
      else if (n1 >= 3 || n2 >= 3) o.flags.push({ kind: 'long', on: l.starts_on });
    }
  }
  for (const t of travel) {
    const o = by.get(t.user_id); if (!o) continue;
    const [a, b] = clip(t.starts_on, t.ends_on);
    o.official += days(a, b).filter((d) => !isOff(d)).length;
  }
  return json({ from, to, rows: [...by.values()] });
}

// =====================================================================================
// ปฏิทินผู้บริหาร อยู่/ไม่อยู่ (ธุรการลงรายเดือน · ครูทุกคนดูได้)
// =====================================================================================
const EXEC_ST = ['present', 'absent', 'official', 'leave'];
export async function execCalendar(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะบุคลากร', 403);
  const db = env.DB;
  const month = /^\d{4}-\d{2}$/.test(url.searchParams.get('month') || '') ? url.searchParams.get('month') : todayTH().slice(0, 7);
  const execs = await all(db, `SELECT DISTINCT u.id, u.display_name, sp.position FROM users u JOIN user_roles r ON r.user_id = u.id LEFT JOIN staff_profiles sp ON sp.user_id = u.id
    WHERE u.status = 'active' AND u.kind = 'staff' AND (r.role_key IN ('director','deputy') OR sp.position LIKE '%ผู้อำนวยการ%')
    ORDER BY (sp.position LIKE '%รอง%'), u.display_name`);
  const marks = execs.length ? await all(db, `SELECT user_id, on_date, status, note, request_id FROM staff_attendance WHERE substr(on_date, 1, 7) = ? AND user_id IN (${execs.map(() => '?').join(',')})`, month, ...execs.map((e) => e.id)) : [];
  return json({ month, execs, marks, can_edit: hasRole(user, 'news', 'hr', 'director') });
}
export async function putExecCalendar(env, request, user) {
  requireRole(user, 'news', 'hr', 'director');
  const db = env.DB;
  const term = await currentTerm(db);
  const { items } = await readJson(request);
  need(Array.isArray(items) && items.length <= 1000, 'ข้อมูลไม่ถูกต้อง');
  const stmts = [];
  for (const x of items) {
    need(isDate(x.on_date), 'วันที่ไม่ถูกต้อง');
    if (!x.status) stmts.push(db.prepare('DELETE FROM staff_attendance WHERE user_id = ? AND on_date = ? AND request_id IS NULL').bind(Number(x.user_id), x.on_date));
    else {
      need(EXEC_ST.includes(x.status), 'สถานะไม่ถูกต้อง');
      stmts.push(db.prepare(`INSERT INTO staff_attendance (term_id, user_id, on_date, status, note, recorded_by) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, on_date) DO UPDATE SET status = excluded.status, note = excluded.note, recorded_by = excluded.recorded_by, recorded_at = datetime('now')
        WHERE staff_attendance.request_id IS NULL`).bind(term?.id || null, Number(x.user_id), x.on_date, x.status, txt(x.note, 120), user.id));
    }
  }
  for (const p of chunk(stmts, 100)) await db.batch(p);
  await audit(db, user.id, 'exec_calendar.save', 'staff_attendance', null, undefined, { n: items.length });
  return json({ ok: true, saved: items.length });
}

// =====================================================================================
// งานทะเบียน: ค้นหา · เปลี่ยนสถานะ (ย้ายออก/จบ/ออกกลางคัน/กลับมาเรียน)
// =====================================================================================
const STU_STATUS = { active: 'กำลังศึกษา', moved: 'ย้ายออก', graduated: 'จบการศึกษา', left: 'ออกกลางคัน' };
export async function registrarStudents(env, url, user) {
  requireRole(user, 'registrar', 'director');
  const db = env.DB;
  const term = await needTerm(db);
  const q = String(url.searchParams.get('q') || '').trim();
  const status = url.searchParams.get('status') || '';
  const grade = url.searchParams.get('grade') || '';
  const like = `%${q}%`;
  const rows = await all(db, `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, s.nickname, s.gender, s.status, c.label AS classroom, c.grade_code, e.number,
      (SELECT 1 FROM student_records r WHERE r.student_id = s.id) AS has_dmc
    FROM students s LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = ? LEFT JOIN classrooms c ON c.id = e.classroom_id
    WHERE (? = '' OR s.student_code LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ? OR s.nickname LIKE ?)
      AND (? = '' OR s.status = ?) AND (? = '' OR c.grade_code = ?)
    ORDER BY c.grade_code, c.room_no, e.number, s.student_code LIMIT 2000`, term.id, q, like, like, like, like, status, status, grade, grade);
  const counts = await all(db, 'SELECT status, COUNT(*) AS n FROM students GROUP BY status');
  return json({ rows: rows.map((r) => ({ ...r, name: fullName(r) })), counts, statuses: STU_STATUS });
}
export async function setStudentStatus(env, request, user, id) {
  requireRole(user, 'registrar');
  const db = env.DB;
  const { status, note } = await readJson(request);
  need(STU_STATUS[status], 'สถานะไม่ถูกต้อง');
  const s = await one(db, 'SELECT id, status, user_id FROM students WHERE id = ?', id);
  need(s, 'ไม่พบนักเรียน', 404);
  await run(db, 'UPDATE students SET status = ? WHERE id = ?', status, id);
  // นักเรียนที่ไม่ได้ศึกษาอยู่ ปิดการเข้าระบบ (ข้อมูลเดิมยังอยู่ครบ)
  if (s.user_id) await run(db, 'UPDATE users SET status = ? WHERE id = ?', status === 'active' ? 'active' : 'disabled', s.user_id);
  await audit(db, user.id, 'student.status', 'students', id, { status: s.status }, { status, note: txt(note, 200) });
  return json({ ok: true });
}

// =====================================================================================
// ข้อมูลเชิงลึก DMC (อ่อนไหว)
//   ทะเบียน/ผู้บริหาร/ผู้ดูแล: ทุกคน + เลขบัตรเต็ม · แนะแนว: ทุกคน เลขบัตร 4 ตัวท้าย · ครูที่ปรึกษา: เฉพาะห้องตัวเอง เลขบัตร 4 ตัวท้าย
//   ครูอื่น: ตัวเลขรวมเท่านั้น · นักเรียน/ผู้ปกครอง: ของตัวเอง (เลขบัตร 4 ตัวท้าย)
// =====================================================================================
const DMC_SKIP = /เลขประจำตัวนักเรียน|^ชื่อ$|^นามสกุล$|^คำนำหน้า/;
export async function importDmc(env, request, user) {
  requireRole(user, 'registrar');
  const db = env.DB;
  const { rows, dry_run } = await readJson(request);
  need(Array.isArray(rows) && rows.length && rows.length <= 5000, 'ไม่มีข้อมูลหรือข้อมูลมากเกินไป');
  const codes = new Map((await all(db, 'SELECT id, student_code FROM students')).map((s) => [String(s.student_code), s.id]));
  let matched = 0; const missing = []; const stmts = [];
  for (const r of rows) {
    // คอลัมน์ "เลขประจำตัวนักเรียน" มีสองคอลัมน์: 13 หลัก = เลขบัตรประชาชน, 5 หลัก = รหัสนักเรียน
    const vals = Object.entries(r || {});
    const code = String(r.student_code || vals.find(([k, v]) => /เลขประจำตัวนักเรียน/.test(k) && /^\d{4,6}$/.test(String(v).trim()))?.[1] || '').trim();
    const nid = String(r.national_id || vals.find(([, v]) => /^\d{13}$/.test(String(v).replace(/\D/g, '')))?.[1] || '').replace(/\D/g, '');
    const sid = codes.get(code);
    if (!sid) { if (missing.length < 50) missing.push(code || '(ไม่มีรหัส)'); continue; }
    matched++;
    const data = {};
    for (const [k, v] of vals) if (!DMC_SKIP.test(k) && k !== 'student_code' && k !== 'national_id' && v !== '' && v != null) data[String(k).slice(0, 60)] = String(v).slice(0, 200);
    if (nid) data.__nid = nid;
    const bd = String(r['วันเกิด'] || r.birth_date || '');
    const m = bd.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const birth = m ? `${Number(m[3]) > 2400 ? Number(m[3]) - 543 : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : isDate(bd) ? bd : null;
    if (!dry_run) stmts.push(db.prepare(`INSERT INTO student_records (student_id, birth_date, data, imported_by) VALUES (?, ?, ?, ?)
      ON CONFLICT(student_id) DO UPDATE SET birth_date = excluded.birth_date, data = excluded.data, imported_at = datetime('now'), imported_by = excluded.imported_by`)
      .bind(sid, birth, await encryptSecret(JSON.stringify(data), env.APP_SECRET), user.id));
  }
  for (const p of chunk(stmts, 100)) await db.batch(p);
  if (!dry_run) await audit(db, user.id, 'dmc.import', 'student_records', null, undefined, { matched, missing: missing.length });
  return json({ ok: true, dry_run: !!dry_run, matched, missing });
}
async function dmcScope(db, user, studentId, termId) {
  if (hasRole(user, 'registrar', 'director')) return 'full';
  if (user.roles.includes('guidance')) return 'masked';
  if (STAFF(user)) return (await isHomeroomOf(db, user.id, studentId, termId)) ? 'masked' : null;
  if (user.kind === 'student') return (await one(db, 'SELECT 1 FROM students WHERE id = ? AND user_id = ?', studentId, user.id)) ? 'masked' : null;
  if (user.kind === 'guardian') return (await one(db, 'SELECT 1 FROM guardians WHERE student_id = ? AND user_id = ?', studentId, user.id)) ? 'masked' : null;
  return null;
}
export async function studentDmc(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const term = await currentTerm(db);
  const scope = await dmcScope(db, user, id, term?.id);
  need(scope, 'ข้อมูล DMC ดูได้เฉพาะงานทะเบียน แนะแนว และครูที่ปรึกษาของนักเรียน', 403);
  const r = await one(db, 'SELECT birth_date, data, imported_at FROM student_records WHERE student_id = ?', id);
  if (!r) return json({ found: false });
  const data = JSON.parse(await decryptSecret(r.data, env.APP_SECRET));
  const nid = data.__nid || ''; delete data.__nid;
  if (scope === 'full') await audit(db, user.id, 'dmc.view', 'students', id);
  return json({ found: true, scope, birth_date: r.birth_date, imported_at: r.imported_at, national_id: nid ? (scope === 'full' ? nid : 'x-xxxx-xxxxx-' + nid.slice(-4)) : null, data });
}
// ตัวเลขรวม (ครูทุกคนเห็นได้) ไม่มีข้อมูลรายคน
export async function dmcSummary(env, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const r = await one(db, `SELECT COUNT(*) AS students, COUNT(sr.student_id) AS with_dmc,
      SUM(s.gender = 'M') AS male, SUM(s.gender = 'F') AS female
    FROM students s JOIN enrollments e ON e.student_id = s.id AND e.term_id = ? LEFT JOIN student_records sr ON sr.student_id = s.id WHERE s.status = 'active'`, term.id);
  const byGrade = await all(db, `SELECT c.grade_code, g.label, COUNT(*) AS n FROM enrollments e JOIN classrooms c ON c.id = e.classroom_id JOIN grade_levels g ON g.code = c.grade_code
    JOIN students s ON s.id = e.student_id WHERE e.term_id = ? AND s.status = 'active' GROUP BY c.grade_code ORDER BY g.sort_order`, term.id);
  return json({ ...r, by_grade: byGrade });
}

// =====================================================================================
// บันทึกดูแลช่วยเหลือนักเรียน / เยี่ยมบ้าน (ครูที่ปรึกษา แนะแนว ผู้บริหาร)
// =====================================================================================
async function canCare(db, user, studentId, termId) {
  return hasRole(user, 'guidance', 'director', 'discipline') || (STAFF(user) && (await isHomeroomOf(db, user.id, studentId, termId)));
}
export async function studentNotes(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  need(await canCare(db, user, id, term.id), 'เฉพาะครูที่ปรึกษา แนะแนว และผู้บริหาร', 403);
  const rows = await all(db, `SELECT n.*, u.display_name AS teacher FROM student_notes n JOIN users u ON u.id = n.teacher_id WHERE n.student_id = ? ORDER BY n.on_date DESC, n.id DESC LIMIT 200`, id);
  return json({ rows });
}
export async function addStudentNote(env, request, user, id) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  need(await canCare(db, user, id, term.id), 'เฉพาะครูที่ปรึกษา แนะแนว และผู้บริหาร', 403);
  const b = await readJson(request);
  const kind = b.kind === 'visit' ? 'visit' : 'note';
  const date = b.on_date || todayTH();
  need(isDate(date) && date <= todayTH(), 'วันที่ไม่ถูกต้อง');
  need(txt(b.detail, 2000), 'กรอกรายละเอียด');
  const nid = (await run(db, 'INSERT INTO student_notes (term_id, student_id, teacher_id, kind, on_date, method, detail, result, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    term.id, id, user.id, kind, date, txt(b.method, 120), txt(b.detail, 2000), txt(b.result, 1000), b.closed ? 'closed' : 'open')).meta.last_row_id;
  await audit(db, user.id, 'student.note', 'student_notes', nid, undefined, { student_id: id, kind });
  return json({ ok: true, id: nid });
}
export async function closeStudentNote(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const n = await one(db, 'SELECT * FROM student_notes WHERE id = ?', id);
  need(n && (n.teacher_id === user.id || hasRole(user, 'guidance', 'director')), 'ไม่พบบันทึก', 404);
  await run(db, "UPDATE student_notes SET status = 'closed' WHERE id = ?", id);
  return json({ ok: true });
}

// =====================================================================================
// รูปนักเรียน: นักเรียนอัปโหลดเอง → ครูที่ปรึกษาตรวจผ่าน → +10 ความดีครั้งเดียว และแจ้งในแอป
// หลังผ่านแล้วนักเรียนเปลี่ยนรูปเองไม่ได้ ครูที่ปรึกษาเปลี่ยนให้ได้ · รูปไม่เปิดสาธารณะ (ต้องเข้าระบบ)
// =====================================================================================
const bucket = (env) => env.FILES || env.BACKUP;
const PHOTO_MAX = 2 * 1024 * 1024;
export async function uploadStudentPhoto(env, request, user, id) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  const s = await one(db, 'SELECT id, user_id, photo_ok_at FROM students WHERE id = ?', id);
  need(s, 'ไม่พบนักเรียน', 404);
  const own = user.kind === 'student' && s.user_id === user.id;
  const advisor = STAFF(user) && ((await isHomeroomOf(db, user.id, id, term.id)) || hasRole(user, 'registrar'));
  need(own || advisor, 'อัปโหลดได้เฉพาะรูปของตัวเอง หรือครูที่ปรึกษา', 403);
  need(!own || !s.photo_ok_at, 'รูปผ่านการตรวจแล้ว ถ้าจะเปลี่ยนให้แจ้งครูที่ปรึกษา', 409);
  const b = await readJson(request);
  need(/^image\/(jpeg|png|webp)$/.test(b.mime || ''), 'รองรับรูป JPG PNG WEBP');
  const bin = Uint8Array.from(atob(String(b.b64 || '')), (c) => c.charCodeAt(0));
  need(bin.length > 1000 && bin.length <= PHOTO_MAX, 'รูปต้องไม่เกิน 2 MB');
  const r2 = bucket(env); need(r2, 'ยังไม่ได้ผูกที่เก็บไฟล์ (R2) กับระบบ', 503);
  const key = `students/${id}/${Date.now().toString(36)}-${randomToken(6).replace(/[^A-Za-z0-9]/g, '')}.${b.mime.split('/')[1]}`;
  await r2.put(key, bin, { httpMetadata: { contentType: b.mime } });
  await run(db, "INSERT INTO files (r2_key, filename, mime, size, entity, entity_id, uploaded_by) VALUES (?, 'photo', ?, ?, 'student_photo', ?, ?)", key, b.mime, bin.length, String(id), user.id);
  await run(db, 'UPDATE students SET photo_url = ? WHERE id = ?', `/api/students/${id}/photo?k=${encodeURIComponent(key.split('/').pop())}`, id);
  if (own) await notify(db, (await all(db, 'SELECT ct.user_id FROM classroom_teachers ct JOIN enrollments e ON e.classroom_id = ct.classroom_id WHERE e.student_id = ? AND e.term_id = ?', id, term.id)).map((r) => r.user_id),
    'photo', 'นักเรียนส่งรูปให้ตรวจ', null, 'students', id, user.id);
  return json({ ok: true });
}
export async function studentPhoto(env, request, user, id) {
  requireUser(user);
  const db = env.DB;
  if (!STAFF(user)) {
    const mine = await one(db, 'SELECT 1 FROM students s WHERE s.id = ? AND (s.user_id = ? OR EXISTS (SELECT 1 FROM guardians g WHERE g.student_id = s.id AND g.user_id = ?))', id, user.id, user.id);
    need(mine, 'ไม่มีสิทธิ์', 403);
  }
  const f = await one(db, "SELECT r2_key, mime FROM files WHERE entity = 'student_photo' AND entity_id = ? ORDER BY id DESC LIMIT 1", String(id));
  const obj = f && bucket(env) ? await bucket(env).get(f.r2_key) : null;
  if (!obj) throw new HttpError(404, 'ไม่พบรูป');
  return new Response(obj.body, { headers: { 'content-type': f.mime, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } });
}
export async function approvePhoto(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  need((STAFF(user) && (await isHomeroomOf(db, user.id, id, term.id))) || hasRole(user, 'registrar', 'director'), 'เฉพาะครูที่ปรึกษา', 403);
  const s = await one(db, 'SELECT id, user_id, photo_url, photo_ok_at FROM students WHERE id = ?', id);
  need(s && s.photo_url, 'นักเรียนยังไม่มีรูป', 409);
  need(!s.photo_ok_at, 'ตรวจผ่านไปแล้ว', 409);
  const item = await one(db, "SELECT id, label, points FROM good_items WHERE category = 'photo' AND enabled = 1 ORDER BY id LIMIT 1");
  const stmts = [db.prepare("UPDATE students SET photo_ok_by = ?, photo_ok_at = datetime('now') WHERE id = ?").bind(user.id, id)];
  if (item) stmts.push(db.prepare("INSERT INTO good_logs (term_id, student_id, item_id, label, points, on_date, status, given_by, source) VALUES (?, ?, ?, ?, ?, ?, 'ok', ?, 'system')")
    .bind(term.id, id, item.id, item.label, item.points, todayTH(), user.id));
  await db.batch(stmts);
  if (s.user_id && item) await notify(db, [s.user_id], 'good', `รูปผ่านการตรวจแล้ว ได้ความดี +${item.points}`, item.label, 'students', id, user.id);
  return json({ ok: true, points: item?.points || 0 });
}

// =====================================================================================
// เช็คแต่งกาย (หน้าแยก ทำงานแบบเดียวกับหน้าสาย/กักแถว: ค้นด้วยแป้นตัวเลข เลือกเป็นรายการ แล้วบันทึกครั้งเดียว)
// หักคะแนนได้เฉพาะครูที่ได้รับสิทธิ์ (บทบาท dress) สภานักเรียนไม่มีส่วน
// =====================================================================================
const canDress = (u) => STAFF(u) && hasRole(u, 'dress', 'discipline', 'director');
export async function dressInit(env, user) {
  requireUser(user);
  need(canDress(user), 'ยังไม่ได้รับสิทธิ์เช็คแต่งกาย', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const items = await all(db, "SELECT id, label, points, icon FROM good_items WHERE category = 'dress' AND enabled = 1 ORDER BY sort_order, id");
  const today = await all(db, `SELECT g.id, g.student_id, g.label, g.points, g.created_at, s.student_code, s.prefix, s.first_name, s.last_name, c.label AS classroom
    FROM good_logs g JOIN students s ON s.id = g.student_id LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = g.term_id LEFT JOIN classrooms c ON c.id = e.classroom_id
    WHERE g.source = 'dress' AND g.on_date = ? AND g.status = 'ok' ORDER BY g.id DESC LIMIT 300`, todayTH());
  return json({ items, today: today.map((r) => ({ ...r, name: fullName(r) })), term_id: term.id });
}
export async function lookupStudent(env, url, user) {
  requireUser(user);
  need(STAFF(user) || (await councilToday(env.DB, user)), 'ไม่มีสิทธิ์', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const code = String(url.searchParams.get('code') || '').trim();
  need(/^\d{3,10}$/.test(code), 'พิมพ์เลขประจำตัวนักเรียน');
  const s = await one(db, `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, s.nickname, s.photo_url, c.label AS classroom, e.number
    FROM students s JOIN enrollments e ON e.student_id = s.id AND e.term_id = ? JOIN classrooms c ON c.id = e.classroom_id WHERE s.student_code = ? AND s.status = 'active'`, term.id, code);
  need(s, 'ไม่พบนักเรียนเลขนี้', 404);
  return json({ ...s, name: fullName(s) });
}
export async function dressSave(env, request, user) {
  requireUser(user);
  need(canDress(user), 'ยังไม่ได้รับสิทธิ์เช็คแต่งกาย', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const { rows, op_id } = await readJson(request);
  need(Array.isArray(rows) && rows.length && rows.length <= 300, 'ยังไม่มีรายการ');
  if (op_id) { const f = await run(db, 'INSERT OR IGNORE INTO applied_ops (op_id) VALUES (?)', 'dress:' + String(op_id).slice(0, 60)); if (!f.meta.changes) return json({ ok: true, duplicate: true }); }
  const items = new Map((await all(db, "SELECT id, label, points FROM good_items WHERE category = 'dress' AND enabled = 1")).map((i) => [i.id, i]));
  const ids = [...new Set(rows.map((r) => Number(r.student_id)))];
  const ok = new Set((await all(db, `SELECT student_id FROM enrollments WHERE term_id = ? AND student_id IN (${ids.map(() => '?').join(',')})`, term.id, ...ids)).map((r) => r.student_id));
  const stmts = [];
  for (const r of rows) {
    need(ok.has(Number(r.student_id)), 'มีนักเรียนที่ไม่อยู่ในภาคเรียนนี้');
    for (const iid of [...new Set(r.item_ids || [])]) {
      const it = items.get(Number(iid)); need(it, 'ไม่พบรายการแต่งกาย');
      stmts.push(db.prepare("INSERT INTO good_logs (term_id, student_id, item_id, label, points, on_date, status, given_by, source) VALUES (?, ?, ?, ?, ?, ?, 'ok', ?, 'dress')")
        .bind(term.id, Number(r.student_id), it.id, it.label, it.points, todayTH(), user.id));
    }
  }
  need(stmts.length, 'เลือกรายการที่ผิดระเบียบอย่างน้อย 1 รายการ');
  for (const p of chunk(stmts, 100)) await db.batch(p);
  await audit(db, user.id, 'dress.save', 'good_logs', null, undefined, { students: ids.length, items: stmts.length });
  return json({ ok: true, saved: stmts.length });
}

// =====================================================================================
// ให้ความดีด้วย QR: บัตร QR ของนักเรียน = "AT26:<เลขประจำตัว>" ครูสแกนแล้วเลือกรายการ (ใช้ /api/good/give เดิม)
// =====================================================================================
export async function myQr(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const s = await one(db, 'SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name FROM students s WHERE s.id = ? AND (s.user_id = ? OR EXISTS (SELECT 1 FROM guardians g WHERE g.student_id = s.id AND g.user_id = ?))', id, user.id, user.id);
  need(s || STAFF(user), 'ไม่มีสิทธิ์', 403);
  const r = s || await one(db, 'SELECT id, student_code, prefix, first_name, last_name FROM students WHERE id = ?', id);
  need(r, 'ไม่พบนักเรียน', 404);
  return json({ text: `AT26:${r.student_code}`, name: fullName(r), student_code: r.student_code });
}

// =====================================================================================
// เวรสภานักเรียนที่ประตู (เช็คสาย/กักแถว): ตั้งรายชื่อตามวันในสัปดาห์ · นักเรียนในเวรวันนี้ใช้หน้าประตูได้ (เฉพาะวันนี้)
// =====================================================================================
export async function councilToday(db, user) {
  if (!user || user.kind !== 'student') return false;
  const cfg = await getSetting(db, 'gate.council', {});
  const list = cfg[String(weekdayOf(todayTH()))] || [];
  const s = await one(db, 'SELECT student_code FROM students WHERE user_id = ?', user.id);
  return !!(s && list.includes(String(s.student_code)));
}
export async function getCouncil(env, user) {
  requireRole(user, 'discipline', 'director');
  const db = env.DB;
  const cfg = await getSetting(db, 'gate.council', {});
  const codes = [...new Set(Object.values(cfg).flat())];
  const names = codes.length ? await all(db, `SELECT student_code, prefix, first_name, last_name FROM students WHERE student_code IN (${codes.map(() => '?').join(',')})`, ...codes) : [];
  return json({ duty: cfg, names: Object.fromEntries(names.map((n) => [n.student_code, fullName(n)])) });
}
export async function putCouncil(env, request, user) {
  requireRole(user, 'discipline', 'director');
  const db = env.DB;
  const { duty } = await readJson(request);
  const out = {};
  for (let w = 1; w <= 5; w++) out[w] = [...new Set((duty?.[w] || []).map((c) => String(c).trim()).filter((c) => /^\d{3,10}$/.test(c)))].slice(0, 30);
  const all_ = [...new Set(Object.values(out).flat())];
  if (all_.length) {
    const found = new Set((await all(db, `SELECT student_code FROM students WHERE status = 'active' AND student_code IN (${all_.map(() => '?').join(',')})`, ...all_)).map((r) => r.student_code));
    const bad = all_.filter((c) => !found.has(c));
    need(!bad.length, `ไม่พบเลขประจำตัว ${bad.slice(0, 5).join(', ')}`);
  }
  await setSetting(db, 'gate.council', out, user.id);
  return json({ ok: true, duty: out });
}

// =====================================================================================
// ขอบคุณครู (นักเรียน → ครู) วันละครั้งต่อครู · และเตือนครูที่ให้ความดีน้อยแบบส่วนตัวทุกสัปดาห์
// =====================================================================================
export async function thankTeacher(env, request, user) {
  requireUser(user);
  need(user.kind === 'student', 'สำหรับนักเรียน', 403);
  const db = env.DB;
  const b = await readJson(request);
  const t = await one(db, "SELECT id, display_name FROM users WHERE id = ? AND kind = 'staff' AND status = 'active'", Number(b.teacher_id));
  need(t, 'ไม่พบครู', 404);
  const msg = txt(b.message, 200) || 'ขอบคุณครูค่ะ/ครับ';
  const r = await run(db, 'INSERT OR IGNORE INTO teacher_cheers (from_user, to_user, message, on_date) VALUES (?, ?, ?, ?)', user.id, t.id, msg, todayTH());
  need(r.meta.changes, 'วันนี้ขอบคุณครูท่านนี้แล้ว', 409);
  await notify(db, [t.id], 'heart', `นักเรียนขอบคุณครู: ${user.display_name}`, msg, 'teacher_cheers', r.meta.last_row_id, user.id);
  return json({ ok: true });
}
// ครูที่สอนนักเรียนคนนี้ (ให้นักเรียนเลือกขอบคุณ)
export async function myTeachers(env, user) {
  requireUser(user);
  need(user.kind === 'student', 'สำหรับนักเรียน', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const rows = await all(db, `SELECT DISTINCT u.id, u.display_name, sp.photo_url, (SELECT group_concat(DISTINCT sb.name) FROM timetable_entries t2 LEFT JOIN subjects sb ON sb.id = t2.subject_id
      WHERE t2.term_id = ? AND t2.teacher_id = u.id AND t2.classroom_id = e.classroom_id) AS subjects
    FROM students s JOIN enrollments e ON e.student_id = s.id AND e.term_id = ?
    JOIN timetable_entries t ON t.term_id = e.term_id AND t.classroom_id = e.classroom_id JOIN users u ON u.id = t.teacher_id LEFT JOIN staff_profiles sp ON sp.user_id = u.id
    WHERE s.user_id = ? AND u.status = 'active' ORDER BY u.display_name`, term.id, term.id, user.id);
  const sent = new Set((await all(db, 'SELECT to_user FROM teacher_cheers WHERE from_user = ? AND on_date = ?', user.id, todayTH())).map((r) => r.to_user));
  return json({ rows: rows.map((r) => ({ ...r, thanked_today: sent.has(r.id) })) });
}
// งานตามเวลา (วันจันทร์): ครูที่ 7 วันล่าสุดให้ความดีน้อยกว่า 3 ครั้ง ได้ข้อความชวนชมนักเรียน (เห็นคนเดียว ไม่จัดอันดับ)
export async function weeklyNudge(db) {
  if (weekdayOf(todayTH()) !== 1) return 0;
  const from = addDays(todayTH(), -7);
  const rows = await all(db, `SELECT u.id FROM users u JOIN user_roles r ON r.user_id = u.id AND r.role_key = 'teacher' WHERE u.status = 'active' AND u.kind = 'staff'
    AND (SELECT COUNT(*) FROM good_logs g WHERE g.given_by = u.id AND g.on_date >= ? AND g.status = 'ok' AND g.source = 'teacher') < 3
    AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = u.id AND n.kind = 'nudge' AND n.created_at >= datetime('now', '-6 days'))`, from);
  for (const p of chunk(rows.map((r) => r.id), 100)) await notify(db, p, 'nudge', 'สัปดาห์นี้ชมนักเรียนสักคนไหมครับ', 'การให้ความดีเล็ก ๆ ช่วยให้นักเรียนมีกำลังใจ กดธนาคารความดีหรือสแกน QR บัตรนักเรียนได้เลย', null, null, null);
  return rows.length;
}

// วันเวรหน้าเสาธงของแต่ละกลุ่มสาระ (งานบุคคล/กิจการนักเรียน/ผู้บริหาร)
export async function putGroups(env, request, user) {
  requireRole(user, 'hr', 'discipline', 'director');
  const db = env.DB;
  const { groups } = await readJson(request);
  need(Array.isArray(groups) && groups.length <= 50, 'ข้อมูลไม่ถูกต้อง');
  const stmts = groups.map((g) => {
    const d = g.flag_day ? Number(g.flag_day) : null;
    need(d === null || (d >= 1 && d <= 5), 'วันเวรต้องเป็นจันทร์–ศุกร์');
    return db.prepare('UPDATE subject_groups SET flag_day = ?, sort_order = COALESCE(?, sort_order) WHERE code = ?').bind(d, g.sort_order ?? null, String(g.code));
  });
  if (stmts.length) await db.batch(stmts);
  await audit(db, user.id, 'groups.save', 'subject_groups', null, undefined, { n: stmts.length });
  return json({ ok: true });
}
