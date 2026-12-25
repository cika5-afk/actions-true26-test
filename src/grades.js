// คะแนนและ ปพ.5 (แทน EClassRoom เดิม)
// - รายวิชาสร้างเองจากตารางสอน: วิชา × ห้อง = 1 แบบบันทึก ปพ.5
// - เวลาเรียนคิดจากการเช็คชื่อรายคาบของวิชานั้นในห้องนั้น (ไม่ต้องกรอกซ้ำ) ต่ำกว่าเกณฑ์ = มส.
// - คะแนนครบทุกช่องจึงคิดเกรด ขาดช่องใด = ร · กิจกรรมพัฒนาผู้เรียนได้ ผ/มผ
// - ส่ง → หัวหน้ากลุ่มสาระเห็นชอบ → งานวัดผล/ผู้บริหารอนุมัติ (ล็อกผล เก็บผล ณ วันอนุมัติ) → แก้ 0/ร/มส ภายหลังได้โดยขออนุมัติ
import { all, one, run, audit, currentTerm, getSetting } from './db.js';
import { hasRole, requireUser } from './auth.js';
import { HttpError, json, need, readJson, chunk, mapLimit } from './util.js';
import { buildXlsx } from './xlsx.js';

export const DEFAULT_RULES = {
  min_att: 80,
  count_leave: true, // ลา/ป่วย นับเป็นเวลาเรียน (เหมือนรายงาน มส. เดิม) โรงเรียนปิดได้
  scale: [[80, '4'], [75, '3.5'], [70, '3'], [65, '2.5'], [60, '2'], [55, '1.5'], [50, '1'], [0, '0']],
};
export const TRAITS = ['รักชาติ ศาสน์ กษัตริย์', 'ซื่อสัตย์สุจริต', 'มีวินัย', 'ใฝ่เรียนรู้', 'อยู่อย่างพอเพียง', 'มุ่งมั่นในการทำงาน', 'รักความเป็นไทย', 'มีจิตสาธารณะ'];
const PARTS = ['before_mid', 'mid', 'after_mid', 'final'];
const DEFAULT_ITEMS = [['before_mid', 'คะแนนเก็บก่อนกลางภาค', 30], ['mid', 'สอบกลางภาค', 20], ['after_mid', 'คะแนนเก็บหลังกลางภาค', 30], ['final', 'สอบปลายภาค', 20]];
const NUM_GRADES = ['4', '3.5', '3', '2.5', '2', '1.5', '1', '0'];
const WEEKS = 20; // สัปดาห์เรียนต่อภาคเรียน ใช้ตั้งเวลาเรียนเริ่มต้น (แก้ได้)

const STAFF = (u) => u && u.kind === 'staff';
const approver = (u) => hasRole(u, 'measurement', 'registrar', 'director');
const notify = (db, userIds, title, body, id, from) => {
  const ids = [...new Set(userIds)].filter((u) => u && u !== from);
  return ids.length ? db.batch(ids.map((u) => db.prepare('INSERT INTO notifications (user_id, kind, title, body, entity, entity_id, from_user) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(u, 'grades', title, body || null, 'courses', String(id), from ?? null))) : null;
};
const roleUsers = async (db, ...roles) =>
  (await all(db, `SELECT DISTINCT r.user_id FROM user_roles r JOIN users u ON u.id = r.user_id WHERE u.status = 'active' AND r.role_key IN (${roles.map(() => '?').join(',')})`, ...roles)).map((r) => r.user_id);

async function rules(db) {
  const r = await getSetting(db, 'grade_rules', null);
  return { ...DEFAULT_RULES, ...(r || {}) };
}
async function needTerm(db) {
  const t = await currentTerm(db);
  need(t, 'ยังไม่มีภาคเรียนปัจจุบัน แจ้งผู้ดูแลระบบ', 409);
  return t;
}

export function gradeFor(total, scale) {
  for (const [min, g] of scale) if (total >= min) return g;
  return '0';
}
export function traitLevel(arr) {
  const v = Array.isArray(arr) ? arr.filter((n) => Number.isFinite(n)) : [];
  if (!v.length) return null;
  return Math.round(v.reduce((a, b) => a + b, 0) / v.length);
}
const isActivity = (code, name) => /แนะแนว|ชุมนุม|กิจกรรม|ลูกเสือ|เนตรนารี|ยุวกาชาด|ผู้บำเพ็ญ|นักศึกษาวิชาทหาร|สาธารณประโยชน์/.test(`${code} ${name}`);

// สร้างรายวิชาที่ยังไม่มีจากตารางสอน (ทำซ้ำได้ ไม่ซ้อน)
export async function ensureCourses(db, term) {
  const missing = await all(db,
    `SELECT t.subject_id AS sid, t.classroom_id AS cid, MIN(t.teacher_id) AS tid, COUNT(*) AS per_week, sb.code, sb.name
       FROM timetable_entries t JOIN subjects sb ON sb.id = t.subject_id
      WHERE t.term_id = ? AND t.subject_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM courses c WHERE c.term_id = t.term_id AND c.subject_id = t.subject_id AND c.classroom_id = t.classroom_id)
      GROUP BY t.subject_id, t.classroom_id`, term.id);
  if (!missing.length) return 0;
  for (const part of chunk(missing, 50)) {
    await db.batch(part.map((m) => {
      const act = isActivity(m.code, m.name), hours = m.per_week * WEEKS;
      return db.prepare('INSERT OR IGNORE INTO courses (term_id, subject_id, classroom_id, teacher_id, kind, credits, hours) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(term.id, m.sid, m.cid, m.tid, act ? 'activity' : 'basic', act ? null : hours / 40, hours);
    }));
  }
  // ช่องคะแนนเริ่มต้น 30/20/30/20 (กิจกรรมไม่มีช่องคะแนน ประเมินจากเวลาเข้าร่วม)
  const d = DEFAULT_ITEMS.map(() => 'SELECT ? AS part, ? AS label, ? AS mx, ? AS so').join(' UNION ALL ');
  await run(db, `INSERT INTO score_items (course_id, part, label, max_score, sort_order)
     SELECT c.id, d.part, d.label, d.mx, d.so FROM courses c, (${d}) d
      WHERE c.term_id = ? AND c.kind <> 'activity' AND NOT EXISTS (SELECT 1 FROM score_items s WHERE s.course_id = c.id)`,
    ...DEFAULT_ITEMS.flatMap(([part, label, max], i) => [part, label, max, i + 1]), term.id);
  return missing.length;
}

async function courseRow(db, id) {
  const c = await one(db,
    `SELECT c.*, sb.code, sb.name, cl.label AS room, cl.grade_code, u.display_name AS teacher, sp.group_code, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS subject_group,
            t.year_be, t.term_no, t.starts_on, t.ends_on
       FROM courses c JOIN subjects sb ON sb.id = c.subject_id JOIN classrooms cl ON cl.id = c.classroom_id
       JOIN academic_terms t ON t.id = c.term_id
       LEFT JOIN users u ON u.id = c.teacher_id LEFT JOIN staff_profiles sp ON sp.user_id = c.teacher_id
      WHERE c.id = ?`, id);
  need(c, 'ไม่พบรายวิชา', 404);
  return c;
}

// สิทธิ์: ครูผู้สอน (ตามตารางสอน) แก้ได้ · หัวหน้ากลุ่มสาระเดียวกัน · งานวัดผล/ทะเบียน/ผู้บริหาร · ครูประจำชั้น (ดูอย่างเดียว)
async function access(db, user, c) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const teaches = c.teacher_id === user.id || !!(await one(db, 'SELECT 1 FROM timetable_entries WHERE term_id = ? AND subject_id = ? AND classroom_id = ? AND teacher_id = ?', c.term_id, c.subject_id, c.classroom_id, user.id));
  const head = user.roles.includes('subject_head') && !!c.group_code
    && !!(await one(db, 'SELECT 1 FROM staff_profiles WHERE user_id = ? AND group_code = ?', user.id, c.group_code));
  const appr = approver(user);
  const homeroom = !!(await one(db, 'SELECT 1 FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?', c.classroom_id, user.id));
  need(teaches || head || appr || homeroom || hasRole(user, 'admin'), 'ดูได้เฉพาะรายวิชาที่สอน หรือที่มีหน้าที่ตรวจ', 403);
  return { teaches: teaches || hasRole(user, 'admin'), head, approver: appr };
}

// ข้อมูลทั้งหมดของรายวิชาหนึ่ง + คิดคะแนนรวม เกรด เวลาเรียน
async function loadCourse(db, c) {
  const R = await rules(db);
  const [items, people, scores, results, held, marks] = await db.batch([
    db.prepare('SELECT id, part, label, max_score FROM score_items WHERE course_id = ? ORDER BY sort_order, id').bind(c.id),
    db.prepare(`SELECT s.id, s.student_code AS code, s.prefix, s.first_name, s.last_name, e.number AS no
                  FROM enrollments e JOIN students s ON s.id = e.student_id
                 WHERE e.term_id = ? AND e.classroom_id = ? AND s.status = 'active' ORDER BY e.number, s.student_code`).bind(c.term_id, c.classroom_id),
    db.prepare('SELECT s.item_id, s.student_id, s.score FROM scores s JOIN score_items i ON i.id = s.item_id WHERE i.course_id = ?').bind(c.id),
    db.prepare('SELECT * FROM course_results WHERE course_id = ?').bind(c.id),
    db.prepare(`SELECT COUNT(DISTINCT a.id) AS n FROM attendance_sessions a
                  JOIN timetable_entries t ON t.term_id = ? AND t.subject_id = ? AND t.classroom_id = a.classroom_id AND t.slot = a.slot
                   AND CAST(strftime('%w', a.on_date) AS INTEGER) = t.weekday % 7
                 WHERE a.classroom_id = ? AND a.on_date BETWEEN ? AND ?`).bind(c.term_id, c.subject_id, c.classroom_id, c.starts_on, c.ends_on),
    db.prepare(`SELECT m.student_id AS sid, ac.counts_as AS k, COUNT(DISTINCT a.id) AS n FROM attendance_sessions a
                  JOIN timetable_entries t ON t.term_id = ? AND t.subject_id = ? AND t.classroom_id = a.classroom_id AND t.slot = a.slot
                   AND CAST(strftime('%w', a.on_date) AS INTEGER) = t.weekday % 7
                  JOIN attendance_marks m ON m.session_id = a.id JOIN attendance_codes ac ON ac.code = m.code
                 WHERE a.classroom_id = ? AND a.on_date BETWEEN ? AND ? GROUP BY m.student_id, ac.counts_as`).bind(c.term_id, c.subject_id, c.classroom_id, c.starts_on, c.ends_on),
  ]);
  const its = items.results;
  const maxSum = its.reduce((a, i) => a + i.max_score, 0);
  const S = new Map(), RS = new Map(results.results.map((r) => [r.student_id, r])), A = new Map();
  for (const s of scores.results) S.set(`${s.student_id}|${s.item_id}`, s.score);
  for (const m of marks.results) { const o = A.get(m.sid) || { present: 0, late: 0, absent: 0, leave: 0 }; o[m.k] = (o[m.k] || 0) + m.n; A.set(m.sid, o); }
  const H = held.results[0]?.n || 0;
  const frozen = c.status === 'approved';
  const students = people.results.map((p) => {
    const r = RS.get(p.id) || {};
    const sc = {};
    let sum = 0, filled = 0;
    for (const i of its) { const v = S.get(`${p.id}|${i.id}`); sc[i.id] = v ?? null; if (v != null) { sum += v; filled++; } }
    const a = A.get(p.id) || { present: 0, late: 0, absent: 0, leave: 0 };
    const attended = a.present + a.late + (R.count_leave ? a.leave : 0);
    const pct = H ? Math.round((attended / H) * 1000) / 10 : null;
    const total = its.length && filled === its.length ? Math.round((maxSum === 100 ? sum : (sum * 100) / maxSum) * 100) / 100 : null;
    let grade;
    if (c.kind === 'activity') grade = r.incomplete ? 'มผ' : pct != null && pct < R.min_att ? 'มผ' : 'ผ';
    else if (pct != null && pct < R.min_att) grade = 'มส';
    else if (r.incomplete || total == null) grade = 'ร';
    else grade = gradeFor(total, R.scale);
    const traits = r.traits ? JSON.parse(r.traits) : null;
    const out = {
      id: p.id, no: p.no, code: p.code, name: `${p.prefix || ''}${p.first_name} ${p.last_name}`,
      scores: sc, att: { held: H, attended, ...a, pct }, traits, trait_level: traitLevel(traits), rtw: r.rtw ?? null, incomplete: r.incomplete ? 1 : 0,
      total: frozen ? r.total ?? null : total, grade: frozen ? r.grade ?? grade : grade,
      fix: r.fix_status ? { grade: r.fix_grade, note: r.fix_note, status: r.fix_status } : null,
    };
    out.final = r.fix_status === 'approved' ? r.fix_grade : out.grade;
    if (frozen && r.att_pct != null) out.att.pct = r.att_pct;
    return out;
  });
  const dist = {};
  for (const s of students) dist[s.grade] = (dist[s.grade] || 0) + 1;
  return { items: its, max_sum: maxSum, held: H, students, dist, rules: R };
}

const pub = (c) => ({
  id: c.id, code: c.code, name: c.name, room: c.room, grade_code: c.grade_code, teacher: c.teacher, teacher_id: c.teacher_id,
  subject_group: c.subject_group, kind: c.kind, credits: c.credits, hours: c.hours, show_students: c.show_students,
  status: c.status, status_note: c.status_note, submitted_at: c.submitted_at, endorsed_at: c.endorsed_at, approved_at: c.approved_at,
  year_be: c.year_be, term_no: c.term_no,
});

// รายการรายวิชา: mine = ที่ฉันสอน · review = รอฉันตรวจ · all = ทั้งโรงเรียน (งานวัดผล/ผู้บริหาร)
export async function listCourses(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  await ensureCourses(db, term);
  const scope = url.searchParams.get('scope') || 'mine';
  const sel = `SELECT c.id, c.status, c.kind, c.credits, c.hours, c.status_note, c.teacher_id, sb.code, sb.name, cl.label AS room, cl.grade_code, gl.label AS grade_label, u.display_name AS teacher, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS subject_group,
                 (SELECT COUNT(*) FROM course_results r WHERE r.course_id = c.id AND r.fix_status = 'pending') AS fix_pending
                 FROM courses c JOIN subjects sb ON sb.id = c.subject_id JOIN classrooms cl ON cl.id = c.classroom_id
                 JOIN grade_levels gl ON gl.code = cl.grade_code LEFT JOIN users u ON u.id = c.teacher_id LEFT JOIN staff_profiles sp ON sp.user_id = c.teacher_id
                WHERE c.term_id = ?`;
  const order = ' ORDER BY sb.code, gl.sort_order, cl.room_no';
  let rows;
  if (scope === 'mine') {
    rows = await all(db, `${sel} AND (c.teacher_id = ? OR EXISTS (SELECT 1 FROM timetable_entries t WHERE t.term_id = c.term_id AND t.subject_id = c.subject_id AND t.classroom_id = c.classroom_id AND t.teacher_id = ?))${order}`, term.id, user.id, user.id);
  } else if (scope === 'review') {
    const parts = [];
    if (approver(user)) parts.push("c.status IN ('submitted','endorsed')", "EXISTS (SELECT 1 FROM course_results r WHERE r.course_id = c.id AND r.fix_status = 'pending')");
    if (user.roles.includes('subject_head')) parts.push("(c.status = 'submitted' AND sp.group_code = (SELECT group_code FROM staff_profiles WHERE user_id = ?))");
    rows = parts.length ? await all(db, `${sel} AND (${parts.join(' OR ')})${order}`, term.id, ...(user.roles.includes('subject_head') ? [user.id] : [])) : [];
  } else {
    need(approver(user) || user.roles.includes('subject_head'), 'เฉพาะงานวัดผล ทะเบียน หัวหน้ากลุ่มสาระ หรือผู้บริหาร', 403);
    rows = approver(user)
      ? await all(db, `${sel}${order}`, term.id)
      : await all(db, `${sel} AND sp.group_code = (SELECT group_code FROM staff_profiles WHERE user_id = ?)${order}`, term.id, user.id);
  }
  const counts = {};
  for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  return json({ term, scope, rows, counts, can_review: approver(user) || user.roles.includes('subject_head'), approver: approver(user) });
}

export async function getCourse(env, user, id) {
  const db = env.DB;
  const c = await courseRow(db, id);
  const acc = await access(db, user, c);
  const data = await loadCourse(db, c);
  return json({
    course: pub(c), ...data, traits_labels: TRAITS,
    can_edit: acc.teaches && c.status === 'draft',
    can_submit: acc.teaches && c.status === 'draft',
    can_endorse: acc.head && c.status === 'submitted',
    can_approve: acc.approver && ['submitted', 'endorsed'].includes(c.status),
    can_return: (acc.approver && c.status !== 'draft') || (acc.head && c.status === 'submitted'),
    can_fix: acc.teaches && c.status === 'approved',
    can_review_fix: acc.approver,
    is_teacher: acc.teaches,
  });
}

// ตั้งค่ารายวิชา + ช่องคะแนน (แก้ช่องคะแนนได้เฉพาะตอนยังไม่ส่ง)
export async function setupCourse(env, request, user, id) {
  const db = env.DB;
  const c = await courseRow(db, id);
  const acc = await access(db, user, c);
  need(acc.teaches, 'เฉพาะครูผู้สอนรายวิชานี้', 403);
  const b = await readJson(request);
  const stmts = [];
  if ('show_students' in b) stmts.push(db.prepare('UPDATE courses SET show_students = ? WHERE id = ?').bind(b.show_students ? 1 : 0, id));
  const structural = ['kind', 'credits', 'hours', 'items'].some((k) => k in b);
  if (structural) need(c.status === 'draft', 'ส่งแล้ว แก้โครงสร้างคะแนนไม่ได้ ขอให้ผู้ตรวจส่งคืนก่อน', 409);
  if ('kind' in b) { need(['basic', 'additional', 'activity'].includes(b.kind), 'ประเภทรายวิชาไม่ถูกต้อง'); stmts.push(db.prepare('UPDATE courses SET kind = ? WHERE id = ?').bind(b.kind, id)); }
  if ('credits' in b) { const v = b.credits === '' || b.credits == null ? null : Number(b.credits); need(v == null || (v >= 0 && v <= 20), 'หน่วยกิตไม่ถูกต้อง'); stmts.push(db.prepare('UPDATE courses SET credits = ? WHERE id = ?').bind(v, id)); }
  if ('hours' in b) { const v = b.hours === '' || b.hours == null ? null : Number(b.hours); need(v == null || (Number.isInteger(v) && v >= 0 && v <= 400), 'เวลาเรียนไม่ถูกต้อง'); stmts.push(db.prepare('UPDATE courses SET hours = ? WHERE id = ?').bind(v, id)); }
  let warn = null;
  if (Array.isArray(b.items)) {
    need(b.items.length <= 40, 'ช่องคะแนนมากเกินไป');
    const cur = new Set((await all(db, 'SELECT id FROM score_items WHERE course_id = ?', id)).map((r) => r.id));
    const keep = new Set();
    b.items.forEach((it, i) => {
      need(PARTS.includes(it.part), `ช่องที่ ${i + 1}: เลือกช่วงคะแนน`);
      need(String(it.label || '').trim(), `ช่องที่ ${i + 1}: ใส่ชื่อช่องคะแนน`);
      const max = Number(it.max_score);
      need(Number.isFinite(max) && max > 0 && max <= 100, `ช่องที่ ${i + 1}: คะแนนเต็มต้องมากกว่า 0 และไม่เกิน 100`);
      if (it.id && cur.has(Number(it.id))) {
        keep.add(Number(it.id));
        stmts.push(db.prepare('UPDATE score_items SET part = ?, label = ?, max_score = ?, sort_order = ? WHERE id = ?').bind(it.part, String(it.label).trim().slice(0, 60), max, i + 1, Number(it.id)));
      } else stmts.push(db.prepare('INSERT INTO score_items (course_id, part, label, max_score, sort_order) VALUES (?, ?, ?, ?, ?)').bind(id, it.part, String(it.label).trim().slice(0, 60), max, i + 1));
    });
    for (const old of cur) if (!keep.has(old)) {
      stmts.push(db.prepare('DELETE FROM scores WHERE item_id = ?').bind(old), db.prepare('DELETE FROM score_items WHERE id = ?').bind(old));
    }
    const sum = b.items.reduce((a, it) => a + Number(it.max_score), 0);
    if (b.items.length && Math.abs(sum - 100) > 0.001) warn = `คะแนนเต็มรวม ${sum} ไม่ใช่ 100 ต้องปรับให้ครบ 100 ก่อนส่ง`;
  }
  if (stmts.length) await db.batch(stmts);
  await audit(db, user.id, 'grades.setup', 'courses', id, undefined, { kind: b.kind, credits: b.credits, hours: b.hours, items: Array.isArray(b.items) ? b.items.length : undefined, show_students: b.show_students });
  return json({ ok: true, warn });
}

// บันทึกคะแนน/คุณลักษณะ/อ่านคิดเขียน/ร ทีละหลายคน (ใช้ทั้งหน้ากรอกและนำเข้าไฟล์)
export async function saveScores(env, request, user, id) {
  const db = env.DB;
  const c = await courseRow(db, id);
  const acc = await access(db, user, c);
  need(acc.teaches, 'เฉพาะครูผู้สอนรายวิชานี้', 403);
  need(c.status === 'draft', 'ส่งผลการเรียนแล้ว แก้คะแนนไม่ได้ ขอให้ผู้ตรวจส่งคืนก่อน', 409);
  const b = await readJson(request);
  need(Array.isArray(b.rows) && b.rows.length && b.rows.length <= 200, 'ไม่มีข้อมูลคะแนน');
  const items = new Map((await all(db, 'SELECT id, max_score, label FROM score_items WHERE course_id = ?', id)).map((i) => [i.id, i]));
  const enrolled = new Set((await all(db, 'SELECT student_id FROM enrollments WHERE term_id = ? AND classroom_id = ?', c.term_id, c.classroom_id)).map((r) => r.student_id));
  const stmts = [];
  const errors = [];
  let n = 0;
  for (const [i, row] of b.rows.entries()) {
    const sid = Number(row.student_id);
    if (!enrolled.has(sid)) { errors.push({ line: i + 1, error: 'นักเรียนไม่อยู่ในห้องนี้' }); continue; }
    for (const [k, raw] of Object.entries(row.scores || {})) {
      const it = items.get(Number(k));
      if (!it) { errors.push({ line: i + 1, error: 'ไม่พบช่องคะแนน' }); continue; }
      if (raw === '' || raw == null) { stmts.push(db.prepare('DELETE FROM scores WHERE item_id = ? AND student_id = ?').bind(it.id, sid)); n++; continue; }
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > it.max_score) { errors.push({ line: i + 1, error: `${it.label}: ${raw} ต้องอยู่ระหว่าง 0–${it.max_score}` }); continue; }
      stmts.push(db.prepare(`INSERT INTO scores (item_id, student_id, score, updated_by) VALUES (?, ?, ?, ?)
        ON CONFLICT(item_id, student_id) DO UPDATE SET score = excluded.score, updated_by = excluded.updated_by, updated_at = datetime('now')`).bind(it.id, sid, Math.round(v * 100) / 100, user.id));
      n++;
    }
    const sets = [], vals = [];
    if ('traits' in row) {
      const t = row.traits;
      if (t != null && !(Array.isArray(t) && t.length === 8 && t.every((x) => x == null || [0, 1, 2, 3].includes(Number(x))))) { errors.push({ line: i + 1, error: 'คุณลักษณะต้องเป็น 8 ข้อ ข้อละ 0–3' }); continue; }
      sets.push('traits'); vals.push(t == null ? null : JSON.stringify(t.map((x) => (x == null || x === '' ? null : Number(x)))));
    }
    if ('rtw' in row) {
      const v = row.rtw === '' || row.rtw == null ? null : Number(row.rtw);
      if (v != null && ![0, 1, 2, 3].includes(v)) { errors.push({ line: i + 1, error: 'อ่าน คิดวิเคราะห์ เขียน ต้องเป็น 0–3' }); continue; }
      sets.push('rtw'); vals.push(v);
    }
    if ('incomplete' in row) { sets.push('incomplete'); vals.push(row.incomplete ? 1 : 0); }
    if (sets.length) {
      stmts.push(db.prepare(`INSERT INTO course_results (course_id, student_id, ${sets.join(', ')}) VALUES (?, ?, ${sets.map(() => '?').join(', ')})
        ON CONFLICT(course_id, student_id) DO UPDATE SET ${sets.map((s) => `${s} = excluded.${s}`).join(', ')}`).bind(id, sid, ...vals));
      n++;
    }
  }
  if (b.dry_run) return json({ ok: !errors.length, errors, changes: n });
  need(!errors.length || b.skip_errors, errors.length ? `พบปัญหา ${errors.length} รายการ` : '', 400);
  for (const part of chunk(stmts, 90)) await db.batch(part);
  await audit(db, user.id, 'grades.scores', 'courses', id, undefined, { rows: b.rows.length, changes: n });
  return json({ ok: true, changes: n, errors });
}

// ส่งผลการเรียน (ครู)
export async function submitCourse(env, request, user, id) {
  const db = env.DB;
  const c = await courseRow(db, id);
  const acc = await access(db, user, c);
  need(acc.teaches, 'เฉพาะครูผู้สอนรายวิชานี้', 403);
  need(c.status === 'draft', 'ส่งไปแล้ว', 409);
  const data = await loadCourse(db, c);
  need(data.students.length, 'ห้องนี้ยังไม่มีนักเรียน', 409);
  if (c.kind !== 'activity') need(data.items.length && Math.abs(data.max_sum - 100) < 0.001, `คะแนนเต็มรวมต้องเท่ากับ 100 (ตอนนี้ ${data.max_sum})`, 409);
  const b = await readJson(request).catch(() => ({}));
  const pending = data.students.filter((s) => s.grade === 'ร' && !s.incomplete).length;
  need(!pending || b.confirm_incomplete, `ยังกรอกคะแนนไม่ครบ ${pending} คน ระบบจะให้ผล ร ยืนยันเพื่อส่ง`, 409);
  await run(db, "UPDATE courses SET status = 'submitted', status_note = NULL, submitted_by = ?, submitted_at = datetime('now') WHERE id = ?", user.id, id);
  const heads = (await all(db, `SELECT DISTINCT r.user_id FROM user_roles r JOIN staff_profiles h ON h.user_id = r.user_id JOIN users u ON u.id = r.user_id
    WHERE r.role_key = 'subject_head' AND u.status = 'active' AND h.group_code IS NOT NULL AND h.group_code = ?`, c.group_code || '')).map((r) => r.user_id).filter((u) => u !== user.id);
  await notify(db, heads.length ? heads : await roleUsers(db, 'measurement', 'registrar'), `ส่งผลการเรียน ${c.code} ${c.room}`, `${c.name} · ${c.teacher || ''}`, id, user.id);
  await audit(db, user.id, 'grades.submit', 'courses', id, undefined, { dist: data.dist });
  return json({ ok: true, status: 'submitted' });
}

// ตรวจ: endorse (หัวหน้ากลุ่มสาระ) · approve (งานวัดผล/ทะเบียน/ผู้บริหาร) · return (ส่งคืนให้แก้)
export async function reviewCourse(env, request, user, id) {
  const db = env.DB;
  const c = await courseRow(db, id);
  const acc = await access(db, user, c);
  const b = await readJson(request);
  const note = b.note ? String(b.note).trim().slice(0, 300) : null;
  if (b.action === 'endorse') {
    need(acc.head || acc.approver, 'เฉพาะหัวหน้ากลุ่มสาระ', 403);
    need(c.status === 'submitted', 'สถานะไม่ใช่รอหัวหน้ากลุ่มสาระ', 409);
    await run(db, "UPDATE courses SET status = 'endorsed', status_note = ?, endorsed_by = ?, endorsed_at = datetime('now') WHERE id = ?", note, user.id, id);
    await notify(db, await roleUsers(db, 'measurement', 'registrar'), `รออนุมัติผลการเรียน ${c.code} ${c.room}`, c.name, id, user.id);
  } else if (b.action === 'approve') {
    need(acc.approver, 'เฉพาะงานวัดผล งานทะเบียน หรือผู้บริหาร', 403);
    need(['submitted', 'endorsed'].includes(c.status), 'ยังไม่ได้ส่งผลการเรียน', 409);
    // เก็บผล ณ วันอนุมัติ: คะแนนรวม เกรด ร้อยละเวลาเรียน
    const data = await loadCourse(db, c);
    const stmts = data.students.map((s) => db.prepare(`INSERT INTO course_results (course_id, student_id, total, grade, att_pct) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(course_id, student_id) DO UPDATE SET total = excluded.total, grade = excluded.grade, att_pct = excluded.att_pct`).bind(id, s.id, s.total, s.grade, s.att.pct));
    stmts.push(db.prepare("UPDATE courses SET status = 'approved', status_note = ?, approved_by = ?, approved_at = datetime('now') WHERE id = ?").bind(note, user.id, id));
    for (const part of chunk(stmts, 90)) await db.batch(part);
    await notify(db, [c.teacher_id], `อนุมัติผลการเรียนแล้ว ${c.code} ${c.room}`, c.name, id, user.id);
  } else if (b.action === 'return') {
    need((acc.approver && c.status !== 'draft') || (acc.head && c.status === 'submitted'), 'ส่งคืนไม่ได้', 403);
    need(note, 'ใส่เหตุผลที่ส่งคืน');
    await run(db, "UPDATE courses SET status = 'draft', status_note = ?, endorsed_by = NULL, endorsed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?", note, id);
    await notify(db, [c.teacher_id], `ผลการเรียนถูกส่งคืนให้แก้ ${c.code} ${c.room}`, note, id, user.id);
  } else throw new HttpError(400, 'คำสั่งไม่ถูกต้อง');
  await audit(db, user.id, `grades.${b.action}`, 'courses', id, { status: c.status }, { note });
  return json({ ok: true });
}

// แก้ผลการเรียน 0 / ร / มส หลังอนุมัติ: ครูบันทึก → งานวัดผลอนุมัติ
// 0 และ มส แก้แล้วได้ไม่เกิน 1 · ร ได้ตามคะแนนจริง · กิจกรรม มผ → ผ
export async function requestFix(env, request, user, id) {
  const db = env.DB;
  const c = await courseRow(db, id);
  const acc = await access(db, user, c);
  need(acc.teaches, 'เฉพาะครูผู้สอนรายวิชานี้', 403);
  need(c.status === 'approved', 'แก้ผลได้หลังอนุมัติผลการเรียนแล้ว', 409);
  const b = await readJson(request);
  const r = await one(db, 'SELECT * FROM course_results WHERE course_id = ? AND student_id = ?', id, Number(b.student_id));
  need(r, 'ไม่พบผลการเรียนของนักเรียนคนนี้', 404);
  need(['0', 'ร', 'มส', 'มผ'].includes(r.grade), 'แก้ได้เฉพาะผล 0 ร มส หรือ มผ');
  need(r.fix_status !== 'approved', 'แก้ผลไปแล้ว', 409);
  const allowed = r.grade === 'มผ' ? ['ผ'] : r.grade === 'ร' ? NUM_GRADES : ['0', '1'];
  need(allowed.includes(String(b.grade)), `ผลหลังแก้ ${r.grade} เลือกได้: ${allowed.join(' ')}`);
  need(String(b.note || '').trim(), 'บอกวิธีแก้ เช่น สอบแก้ตัว/ส่งงานครบ');
  await run(db, "UPDATE course_results SET fix_grade = ?, fix_note = ?, fix_status = 'pending', fix_by = ?, fix_at = datetime('now'), fix_reviewed_by = NULL WHERE course_id = ? AND student_id = ?",
    String(b.grade), String(b.note).trim().slice(0, 200), user.id, id, Number(b.student_id));
  await notify(db, await roleUsers(db, 'measurement', 'registrar'), `ขออนุมัติแก้ผล ${r.grade} → ${b.grade} ${c.code} ${c.room}`, String(b.note).trim(), id, user.id);
  await audit(db, user.id, 'grades.fix_request', 'course_results', `${id}:${b.student_id}`, { grade: r.grade }, { fix: b.grade });
  return json({ ok: true });
}

export async function reviewFix(env, request, user, id) {
  const db = env.DB;
  const c = await courseRow(db, id);
  const acc = await access(db, user, c);
  need(acc.approver, 'เฉพาะงานวัดผล งานทะเบียน หรือผู้บริหาร', 403);
  const b = await readJson(request);
  need(['approve', 'reject'].includes(b.action), 'คำสั่งไม่ถูกต้อง');
  const r = await one(db, "SELECT * FROM course_results WHERE course_id = ? AND student_id = ? AND fix_status = 'pending'", id, Number(b.student_id));
  need(r, 'ไม่มีคำขอแก้ผลที่รออนุมัติ', 404);
  await run(db, 'UPDATE course_results SET fix_status = ?, fix_reviewed_by = ? WHERE course_id = ? AND student_id = ?', b.action === 'approve' ? 'approved' : 'rejected', user.id, id, r.student_id);
  await notify(db, [r.fix_by], b.action === 'approve' ? `อนุมัติแก้ผลแล้ว ${c.code} ${c.room}` : `ไม่อนุมัติการแก้ผล ${c.code} ${c.room}`, null, id, user.id);
  await audit(db, user.id, `grades.fix_${b.action}`, 'course_results', `${id}:${r.student_id}`, { grade: r.grade }, { fix: r.fix_grade });
  return json({ ok: true });
}

// นักเรียน/ผู้ปกครอง: ผลการเรียนภาคเรียนนี้ (เกรดขึ้นเมื่ออนุมัติแล้ว · คะแนนระหว่างเรียนขึ้นเมื่อครูเปิดให้ดู)
export async function myGrades(env, user) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  let ids = [];
  if (user.kind === 'guardian') ids = (await all(db, 'SELECT student_id FROM guardians WHERE user_id = ? ORDER BY student_id', user.id)).map((r) => r.student_id);
  else if (user.kind === 'student') ids = [(await one(db, 'SELECT id FROM students WHERE user_id = ?', user.id))?.id].filter(Boolean);
  else throw new HttpError(403, 'สำหรับนักเรียนและผู้ปกครอง');
  await ensureCourses(db, term);
  const children = [];
  for (const sid of ids) {
    const s = await one(db, `SELECT s.id, s.prefix, s.first_name, s.last_name, cl.label AS room, cl.id AS cid FROM students s
      LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = ? LEFT JOIN classrooms cl ON cl.id = e.classroom_id WHERE s.id = ?`, term.id, sid);
    if (!s) continue;
    const courses = s.cid ? await all(db, `SELECT c.id FROM courses c JOIN subjects sb ON sb.id = c.subject_id WHERE c.term_id = ? AND c.classroom_id = ? AND (c.status = 'approved' OR c.show_students = 1) ORDER BY c.kind, sb.code`, term.id, s.cid) : [];
    const rows = [];
    for (const { id } of courses) {
      const c = await courseRow(db, id);
      const d = await loadCourse(db, c);
      const me = d.students.find((x) => x.id === sid);
      if (!me) continue;
      const approved = c.status === 'approved';
      rows.push({
        id, code: c.code, name: c.name, kind: c.kind, credits: c.credits, teacher: c.teacher, approved,
        items: c.show_students || approved ? d.items.map((i) => ({ label: i.label, max: i.max_score, score: me.scores[i.id] })) : [],
        total: me.total, grade: approved ? me.final : null, att_pct: me.att.pct, held: me.att.held, attended: me.att.attended,
      });
    }
    let cr = 0, pts = 0;
    for (const r of rows) if (r.approved && r.kind !== 'activity' && r.credits && NUM_GRADES.includes(r.grade)) { cr += r.credits; pts += r.credits * Number(r.grade); }
    children.push({ id: s.id, name: `${s.prefix || ''}${s.first_name} ${s.last_name}`, room: s.room || '', rows, gpa: cr ? Math.round((pts / cr) * 100) / 100 : null, credits: cr });
  }
  return json({ term, children, rules: await rules(db) });
}

// สรุปผลการเรียนรายห้อง (ครูประจำชั้น · งานวัดผล/ทะเบียน · ผู้บริหาร) ใช้ส่งออกเข้าระบบอื่นได้
export async function classSummary(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  await ensureCourses(db, term);
  const [homerooms, allRooms] = await Promise.all([
    all(db, 'SELECT c.id, c.label FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE ct.user_id = ? AND c.term_id = ? ORDER BY c.label', user.id, term.id),
    approver(user) ? all(db, 'SELECT c.id, c.label FROM classrooms c JOIN grade_levels g ON g.code = c.grade_code WHERE c.term_id = ? ORDER BY g.sort_order, c.room_no', term.id) : null,
  ]);
  const rooms = allRooms || homerooms;
  need(rooms.length, 'ดูได้เฉพาะครูประจำชั้น งานวัดผล งานทะเบียน หรือผู้บริหาร', 403);
  const cid = Number(url.searchParams.get('classroom_id')) || rooms[0].id;
  need(rooms.some((r) => r.id === cid), 'ดูได้เฉพาะห้องที่รับผิดชอบ', 403);
  const ids = await all(db, 'SELECT c.id FROM courses c JOIN subjects sb ON sb.id = c.subject_id WHERE c.term_id = ? AND c.classroom_id = ? ORDER BY c.kind, sb.code', term.id, cid);
  const courses = [], grid = new Map();
  const loaded = await mapLimit(ids, 6, async ({ id }) => { const c = await courseRow(db, id); return [id, c, await loadCourse(db, c)]; });
  for (const [id, c, d] of loaded) {
    courses.push({ id, code: c.code, name: c.name, kind: c.kind, credits: c.credits, status: c.status, teacher: c.teacher });
    for (const s of d.students) {
      const g = grid.get(s.id) || { id: s.id, no: s.no, code: s.code, name: s.name, g: {} };
      g.g[id] = c.status === 'approved' ? s.final : null;
      grid.set(s.id, g);
    }
  }
  const students = [...grid.values()].sort((a, b) => (a.no ?? 999) - (b.no ?? 999)).map((s) => {
    let cr = 0, pts = 0, bad = 0;
    for (const c of courses) {
      const g = s.g[c.id];
      if (['0', 'ร', 'มส', 'มผ'].includes(g)) bad++;
      if (c.kind !== 'activity' && c.credits && NUM_GRADES.includes(g)) { cr += c.credits; pts += c.credits * Number(g); }
    }
    return { ...s, gpa: cr ? Math.round((pts / cr) * 100) / 100 : null, credits: cr, bad };
  });
  return json({ term, rooms, classroom_id: cid, courses, students, all_approved: courses.length > 0 && courses.every((c) => c.status === 'approved') });
}

// ไฟล์ Excel สำหรับกรอก SGS: 1 แผ่นต่อรายวิชา เรียงเลขที่ตามห้อง คอลัมน์ตามลำดับที่กรอกใน SGS
// SGS ไม่มีปุ่มนำเข้าไฟล์ งานวัดผลคัดลอกทีละคอลัมน์ไปวาง หรือใช้กับตัวช่วยกรอกที่โรงเรียนใช้อยู่
// course_id = รายวิชาเดียว (ครูผู้สอนก็ได้) · classroom_id = ทุกรายวิชาของห้อง · ไม่ระบุ = ทั้งโรงเรียน (งานวัดผล/ทะเบียน/ผู้บริหาร)
const STATUS_TH = { draft: 'ครูยังกรอก', submitted: 'ส่งแล้ว รอเห็นชอบ', endorsed: 'เห็นชอบแล้ว รออนุมัติ', approved: 'อนุมัติแล้ว' };
const LEVEL_TH = ['ไม่ผ่าน', 'ผ่าน', 'ดี', 'ดีเยี่ยม'];
const SGS_MAX_COURSES = 150; // กันคำสั่งฐานข้อมูลต่อคำขอเกินเพดานของ D1 โรงเรียนใหญ่ส่งออกทีละระดับชั้น
export async function exportSgs(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  await ensureCourses(db, term);
  const p = url.searchParams, courseId = Number(p.get('course_id')) || null, roomId = Number(p.get('classroom_id')) || null, grade = p.get('grade') || null;
  const onlyApproved = p.get('approved') === '1';
  let ids, scope;
  if (courseId) {
    const c = await courseRow(db, courseId);
    need(c.term_id === term.id, 'รายวิชานี้ไม่ได้อยู่ในภาคเรียนปัจจุบัน', 404);
    await access(db, user, c);
    ids = [courseId]; scope = `${c.code} ${c.room}`;
  } else {
    need(approver(user), 'ส่งออกทั้งห้องหรือทั้งโรงเรียนได้เฉพาะงานวัดผล งานทะเบียน หรือผู้บริหาร', 403);
    const order = 'ORDER BY g.sort_order, cl.room_no, c.kind, sb.code';
    const base = `SELECT c.id FROM courses c JOIN subjects sb ON sb.id = c.subject_id JOIN classrooms cl ON cl.id = c.classroom_id JOIN grade_levels g ON g.code = cl.grade_code
                  WHERE c.term_id = ?${onlyApproved ? " AND c.status = 'approved'" : ''}`;
    if (roomId) {
      const room = await one(db, 'SELECT label FROM classrooms WHERE id = ? AND term_id = ?', roomId, term.id);
      need(room, 'ไม่พบห้องเรียน', 404);
      ids = (await all(db, `${base} AND c.classroom_id = ? ${order}`, term.id, roomId)).map((r) => r.id); scope = room.label;
    } else if (grade) {
      const g = await one(db, 'SELECT label FROM grade_levels WHERE code = ?', grade);
      need(g, 'ไม่พบระดับชั้น', 404);
      ids = (await all(db, `${base} AND cl.grade_code = ? ${order}`, term.id, grade)).map((r) => r.id); scope = g.label;
    } else {
      ids = (await all(db, `${base} ${order}`, term.id)).map((r) => r.id); scope = 'ทั้งโรงเรียน';
    }
  }
  need(ids.length, 'ยังไม่มีรายวิชาที่ส่งออกได้', 404);
  need(ids.length <= SGS_MAX_COURSES, `มี ${ids.length} รายวิชา เกินครั้งละ ${SGS_MAX_COURSES} ให้ส่งออกทีละระดับชั้น`, 413);
  const sheets = [], index = [], used = new Set(['อ่านก่อน']);
  const loaded = await mapLimit(ids, 6, async (id) => { const c = await courseRow(db, id); return [c, await loadCourse(db, c)]; });
  for (const [c, d] of loaded) {
    const act = c.kind === 'activity';
    const mid = d.items.filter((i) => i.part !== 'final'), fin = d.items.filter((i) => i.part === 'final');
    const sum = (s, l) => (l.length && l.every((i) => s.scores[i.id] != null) ? Math.round(l.reduce((a, i) => a + s.scores[i.id], 0) * 100) / 100 : null);
    const max = (l) => l.reduce((a, i) => a + i.max_score, 0);
    const columns = ['เลขที่', 'เลขประจำตัว', 'ชื่อ-สกุล',
      ...(act ? [] : [...d.items.map((i) => `${i.label} (${i.max_score})`), `รวมระหว่างภาค (${max(mid)})`, `ปลายภาค (${max(fin)})`, 'รวม (100)']),
      'ร้อยละเวลาเรียน', 'ผลการเรียน', ...(act ? [] : ['ผลเดิมก่อนแก้', ...TRAITS.map((t, k) => `คุณลักษณะ ${k + 1} ${t}`), 'คุณลักษณะ (สรุป)', 'อ่าน คิดวิเคราะห์ เขียน'])];
    const rows = d.students.map((s) => {
      const fixed = s.fix?.status === 'approved';
      return [s.no ?? '', s.code, s.name,
        ...(act ? [] : [...d.items.map((i) => s.scores[i.id] ?? ''), sum(s, mid) ?? '', sum(s, fin) ?? '', s.total ?? '']),
        s.att.pct ?? '', c.status === 'approved' ? s.final : '',
        ...(act ? [] : [fixed ? s.grade : '', ...TRAITS.map((_, k) => (Array.isArray(s.traits) && Number.isFinite(s.traits[k]) ? s.traits[k] : '')),
          s.trait_level == null ? '' : LEVEL_TH[s.trait_level], s.rtw == null ? '' : LEVEL_TH[s.rtw]])];
    });
    let name = `${c.code} ${c.room}`.replace(/\//g, '-').replace(/[\\?*[\]:]/g, ' ').slice(0, 28);
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${name.slice(0, 25)}~${k}`;
    used.add(name.toLowerCase());
    sheets.push({ name, columns, rows });
    index.push([name, c.code, c.name, c.room, c.teacher || '', c.kind === 'activity' ? 'กิจกรรม' : c.kind === 'additional' ? 'เพิ่มเติม' : 'พื้นฐาน', c.credits ?? '', STATUS_TH[c.status], d.students.length]);
  }
  const school = (await getSetting(db, 'school', {})) || {};
  const readme = { name: 'อ่านก่อน', columns: ['แผ่นงาน', 'รหัสวิชา', 'ชื่อวิชา', 'ห้อง', 'ครูผู้สอน', 'ประเภท', 'หน่วยกิต', 'สถานะ', 'จำนวนนักเรียน'], rows: [
    [`ไฟล์สำหรับกรอก SGS ${school.name || ''} ภาคเรียนที่ ${term.term_no}/${term.year_be} · ${scope}`, '', '', '', '', '', '', '', ''],
    ['หนึ่งแผ่นต่อรายวิชา เรียงตามเลขที่ คอลัมน์ตามลำดับที่กรอกใน SGS: คะแนนแต่ละช่อง รวมระหว่างภาค ปลายภาค ผลการเรียน คุณลักษณะ 8 ข้อ (0-3) อ่าน คิดวิเคราะห์ เขียน', '', '', '', '', '', '', '', ''],
    ['ผลการเรียนขึ้นเฉพาะรายวิชาที่อนุมัติแล้ว ถ้าแก้ 0/ร/มส อนุมัติแล้ว ช่องผลการเรียนเป็นผลหลังแก้ และมีผลเดิมไว้ในคอลัมน์ถัดไป', '', '', '', '', '', '', '', ''],
    ['ไฟล์มีข้อมูลส่วนบุคคลของนักเรียน ใช้เฉพาะงานวัดผลและทะเบียน', '', '', '', '', '', '', '', ''], ['', '', '', '', '', '', '', '', ''], ...index] };
  const bytes = buildXlsx([readme, ...sheets]);
  await audit(db, user.id, 'grades.export_sgs', 'courses', courseId ? String(courseId) : null, undefined, { scope, courses: ids.length });
  const tag = courseId ? 'course' : roomId ? 'class' : grade ? `grade-${grade}` : 'school';
  return new Response(bytes, { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="sgs-${term.year_be}-${term.term_no}-${tag}.xlsx"; filename*=UTF-8''${encodeURIComponent(`SGS ${term.term_no}-${term.year_be} ${scope}.xlsx`)}`, 'cache-control': 'no-store' } });
}

// ตัวเลขบนไอคอนหน้าแรก
export async function gradeBadges(db, user, term) {
  const out = {};
  const q = async (sql, ...a) => (await one(db, sql, ...a))?.n || 0;
  out.grades_returned = await q(`SELECT COUNT(*) AS n FROM courses c WHERE c.term_id = ? AND c.status = 'draft' AND c.status_note IS NOT NULL
    AND (c.teacher_id = ? OR EXISTS (SELECT 1 FROM timetable_entries t WHERE t.term_id = c.term_id AND t.subject_id = c.subject_id AND t.classroom_id = c.classroom_id AND t.teacher_id = ?))`, term.id, user.id, user.id);
  if (approver(user)) {
    out.grades_review = await q("SELECT COUNT(*) AS n FROM courses WHERE term_id = ? AND status IN ('submitted','endorsed')", term.id)
      + await q("SELECT COUNT(*) AS n FROM course_results r JOIN courses c ON c.id = r.course_id WHERE c.term_id = ? AND r.fix_status = 'pending'", term.id);
  } else if (user.roles.includes('subject_head')) {
    out.grades_review = await q(`SELECT COUNT(*) AS n FROM courses c JOIN staff_profiles sp ON sp.user_id = c.teacher_id
      WHERE c.term_id = ? AND c.status = 'submitted' AND sp.group_code = (SELECT group_code FROM staff_profiles WHERE user_id = ?)`, term.id, user.id);
  }
  return out;
}
