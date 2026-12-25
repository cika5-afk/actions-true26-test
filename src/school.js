// ระบบรวม: หน้าแรกตามบทบาท ตารางสอน ธนาคารความดี เช็คสาย/กักแถว ข้อมูลนักเรียน ภาพรวมผู้บริหาร
import { councilToday } from './people.js';
import { all, one, run, audit, currentTerm, getSetting, getStageRules, stageGroup } from './db.js';
import { hasRole, requireUser, requireRole, createInvite } from './auth.js';
import { HttpError, json, need, readJson, isDate, todayTH, chunk, hashPassword, PBKDF2_ITER_TEMP } from './util.js';
import { voidWindowOk } from './goodness.js';
import { addQuestBonus } from './extra.js';
import { homeBadges } from './modules.js';
import { releaseState, clearReleaseNotes } from './admin.js';

const STAFF = (u) => u && u.kind === 'staff';
const nowHM = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);
const weekdayOf = (date) => ((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1; // 1 = จันทร์
const fullName = (s) => `${s.prefix || ''}${s.first_name} ${s.last_name}`;

async function termOrNull(db) {
  return currentTerm(db);
}
async function needTerm(db) {
  const t = await currentTerm(db);
  need(t, 'ยังไม่มีภาคเรียนปัจจุบัน แจ้งผู้ดูแลระบบ', 409);
  return t;
}

// ---------- สิทธิ์ดูข้อมูลนักเรียนรายคน ----------
// ครู/บุคลากรดูได้ทุกคน · นักเรียนดูของตัวเอง · ผู้ปกครองดูลูกของตัวเอง
export async function canSeeStudent(db, user, studentId) {
  requireUser(user);
  if (STAFF(user)) return true;
  if (user.kind === 'student') return !!(await one(db, 'SELECT 1 FROM students WHERE id = ? AND user_id = ?', studentId, user.id));
  if (user.kind === 'guardian') return !!(await one(db, 'SELECT 1 FROM guardians WHERE student_id = ? AND user_id = ?', studentId, user.id));
  return false;
}

// ---------- หน้าแรก ----------
export async function home(env, user) {
  requireUser(user);
  const db = env.DB;
  const term = await termOrNull(db);
  const today = todayTH();
  const out = { user, term, today, weekday: weekdayOf(today) };
  // ทุกส่วนของหน้าแรกไม่ขึ้นต่อกัน จึงถามฐานข้อมูลพร้อมกัน
  const badges = homeBadges(db, user, term);
  const release = STAFF(user) && user.roles.includes('admin') ? releaseState(env).catch(() => null) : null;
  if (STAFF(user)) {
    const [prof, homerooms, todayPeriods, pending] = await Promise.all([
      one(db, 'SELECT staff_code, position, (SELECT label FROM subject_groups WHERE code = group_code) AS subject_group, photo_url FROM staff_profiles WHERE user_id = ?', user.id),
      term
        ? all(
            db,
            `SELECT c.id, c.label,
                    (SELECT COUNT(*) FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.classroom_id = c.id AND s.status = 'active') AS students,
                    (SELECT a.taken_at FROM attendance_sessions a WHERE a.classroom_id = c.id AND a.on_date = ? AND a.slot = 0) AS lineup_taken_at
               FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id
              WHERE ct.user_id = ? AND c.term_id = ? ORDER BY c.label`,
            today, user.id, term.id,
          )
        : null,
      term
        ? all(
            db,
            `SELECT t.slot, p.starts, p.ends, c.id AS classroom_id, c.label AS classroom, sb.code, sb.name, t.place,
                    (SELECT a.taken_at FROM attendance_sessions a WHERE a.classroom_id = c.id AND a.on_date = ? AND a.slot = t.slot) AS taken_at
               FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id
               LEFT JOIN subjects sb ON sb.id = t.subject_id
               LEFT JOIN period_slots p ON p.term_id = t.term_id AND p.slot = t.slot
              WHERE t.term_id = ? AND t.teacher_id = ? AND t.weekday = ? ORDER BY t.slot`,
            today, term.id, user.id, out.weekday,
          )
        : null,
      term && hasRole(user, 'director', 'goodness_approver')
        ? one(db, "SELECT COUNT(*) AS n FROM good_logs WHERE status = 'pending' AND term_id = ?", term.id).then((r) => r.n)
        : 0,
    ]);
    out.profile = prof || {};
    if (term) {
      out.homerooms = homerooms;
      out.today_periods = todayPeriods;
      out.pending_goodness = pending;
    }
  } else if (user.kind === 'student') {
    const s = await one(db, 'SELECT id FROM students WHERE user_id = ?', user.id);
    out.children = s ? [await studentCard(db, term, s.id)] : [];
    out.council_today = await councilToday(db, user);
  } else if (user.kind === 'guardian') {
    const kids = await all(db, 'SELECT student_id FROM guardians WHERE user_id = ? ORDER BY student_id', user.id);
    out.children = await Promise.all(kids.map((k) => studentCard(db, term, k.student_id)));
  }
  out.badges = await badges;
  const rel = await release;
  if (rel?.update) out.update = rel.update;
  else if (rel && out.badges.unread) out.badges.unread -= await clearReleaseNotes(env, user.id);
  return json(out);
}

async function studentCard(db, term, studentId) {
  const s = await one(db, 'SELECT id, student_code, prefix, first_name, last_name, nickname, photo_url, photo_ok_at, motto, uniform_activity, user_id FROM students WHERE id = ?', studentId);
  if (!s) return null;
  const [room, good] = term
    ? await Promise.all([
        one(db, 'SELECT c.id, c.label, e.number FROM enrollments e JOIN classrooms c ON c.id = e.classroom_id WHERE e.student_id = ? AND e.term_id = ?', studentId, term.id),
        one(db, "SELECT COALESCE(SUM(points), 0) AS net FROM good_logs WHERE student_id = ? AND term_id = ? AND status = 'ok'", studentId, term.id),
      ])
    : [null, { net: 0 }];
  const { user_id, ...rest } = s;
  return { ...rest, name: fullName(s), classroom: room, good_net: good.net };
}

// ---------- นักเรียนแก้ข้อมูลของตัวเอง (ชื่อเล่น คติประจำใจ กิจกรรมเครื่องแบบ เบอร์โทร อีเมล ตามระบบเดิม) ----------
export const UNIFORM_ACTIVITIES = ['ลูกเสือ', 'เนตรนารี', 'บำเพ็ญประโยชน์', 'รักษาดินแดน', 'ยุวกาชาด'];
export async function updateOwnProfile(env, req, user) {
  requireUser(user);
  need(user.kind === 'student', 'นักเรียนเท่านั้นที่แก้ข้อมูลส่วนนี้ได้', 403);
  const db = env.DB;
  const st = await one(db, 'SELECT id, nickname, motto, uniform_activity, phone, email FROM students WHERE user_id = ?', user.id);
  need(st, 'ไม่พบข้อมูลนักเรียนของบัญชีนี้', 404);
  const b = await readJson(req);
  const allowed = ['nickname', 'motto', 'uniform_activity', 'phone', 'email'];
  const extra = Object.keys(b || {}).filter((k) => !allowed.includes(k));
  need(!extra.length, 'แก้ได้เฉพาะชื่อเล่น คติประจำใจ กิจกรรมเครื่องแบบ เบอร์โทร และอีเมล');
  const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) || null;
  const next = {
    nickname: 'nickname' in b ? clean(b.nickname, 30) : st.nickname,
    motto: 'motto' in b ? clean(b.motto, 120) : st.motto,
    uniform_activity: 'uniform_activity' in b ? clean(b.uniform_activity, 30) : st.uniform_activity,
    phone: 'phone' in b ? (String(b.phone ?? '').replace(/[\s-]/g, '') || null) : st.phone,
    email: 'email' in b ? (String(b.email ?? '').trim().toLowerCase() || null) : st.email,
  };
  need(next.uniform_activity == null || UNIFORM_ACTIVITIES.includes(next.uniform_activity), 'เลือกกิจกรรมเครื่องแบบจากรายการ');
  need(next.phone == null || /^0\d{8,9}$/.test(next.phone), 'เบอร์โทรต้องขึ้นต้นด้วย 0 และมี 9–10 หลัก');
  need(next.email == null || (next.email.length <= 100 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(next.email)), 'รูปแบบอีเมลไม่ถูกต้อง');
  await run(db, 'UPDATE students SET nickname = ?, motto = ?, uniform_activity = ?, phone = ?, email = ? WHERE id = ?', next.nickname, next.motto, next.uniform_activity, next.phone, next.email, st.id);
  await audit(db, user.id, 'student.profile', 'students', st.id, { nickname: st.nickname, motto: st.motto, uniform_activity: st.uniform_activity, phone: st.phone, email: st.email }, next);
  return json({ ok: true, ...next });
}

// ---------- ข้อมูลนักเรียนรายคน (ครู นักเรียน ผู้ปกครอง ใช้หน้าเดียวกัน) ----------
export async function studentSummary(env, user, studentId) {
  const db = env.DB;
  need(await canSeeStudent(db, user, studentId), 'ไม่มีสิทธิ์ดูข้อมูลนักเรียนคนนี้', 403);
  const term = await termOrNull(db);
  const card = await studentCard(db, term, studentId);
  need(card, 'ไม่พบนักเรียน', 404);
  if (!term) return json({ student: card, term: null });

  const att = await all(
    db,
    `SELECT CASE WHEN a.slot = 0 THEN 'lineup' ELSE 'period' END AS part, k.counts_as, k.code, COUNT(*) AS n
       FROM attendance_marks m JOIN attendance_sessions a ON a.id = m.session_id JOIN attendance_codes k ON k.code = m.code
      WHERE m.student_id = ? AND a.on_date BETWEEN ? AND ?
      GROUP BY part, k.code`,
    studentId, term.starts_on, term.ends_on,
  );
  const sum = { lineup: { present: 0, absent: 0, late: 0, leave: 0 }, period: { present: 0, absent: 0, late: 0, leave: 0 } };
  for (const r of att) sum[r.part][r.counts_as] += r.n;
  const pct = (p) => { const t = p.present + p.absent + p.late + p.leave; return t ? Math.round(((p.present + p.late) * 1000) / t) / 10 : null; };

  const recentAbs = await all(
    db,
    `SELECT a.on_date, a.slot, k.label, k.counts_as FROM attendance_marks m
       JOIN attendance_sessions a ON a.id = m.session_id JOIN attendance_codes k ON k.code = m.code
      WHERE m.student_id = ? AND k.counts_as <> 'present' AND a.on_date BETWEEN ? AND ?
      ORDER BY a.on_date DESC, a.slot LIMIT 20`,
    studentId, term.starts_on, term.ends_on,
  );
  const good = await all(
    db,
    `SELECT g.id, g.label, g.points, g.note, g.on_date, g.status, g.source, u.display_name AS given_by
       FROM good_logs g LEFT JOIN users u ON u.id = g.given_by
      WHERE g.student_id = ? AND g.term_id = ? AND g.status <> 'void' ORDER BY g.on_date DESC, g.id DESC LIMIT 50`,
    studentId, term.id,
  );
  const goodTot = await one(
    db,
    `SELECT COALESCE(SUM(CASE WHEN points > 0 THEN points END), 0) AS plus, COALESCE(SUM(CASE WHEN points < 0 THEN points END), 0) AS minus
       FROM good_logs WHERE student_id = ? AND term_id = ? AND status = 'ok'`,
    studentId, term.id,
  );
  const gate = await all(db, 'SELECT on_date, kind, at_time FROM gate_logs WHERE student_id = ? AND term_id = ? ORDER BY on_date DESC LIMIT 30', studentId, term.id);
  const homeroom = card.classroom
    ? await all(db, 'SELECT u.display_name, sp.phone FROM classroom_teachers ct JOIN users u ON u.id = ct.user_id LEFT JOIN staff_profiles sp ON sp.user_id = u.id WHERE ct.classroom_id = ?', card.classroom.id)
    : [];
  // เบอร์และอีเมลของนักเรียน: เห็นเฉพาะตัวนักเรียน ผู้ปกครอง ครูประจำชั้นของห้อง และผู้ดูแล/งานทะเบียน
  const isHomeroom = STAFF(user) && card.classroom && !!(await one(db, 'SELECT 1 FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?', card.classroom.id, user.id));
  if (!STAFF(user) || isHomeroom || hasRole(user, 'registrar')) {
    const ct = await one(db, 'SELECT phone, email FROM students WHERE id = ?', studentId);
    card.contact = { phone: ct?.phone || null, email: ct?.email || null };
  }
  return json({
    student: card,
    term,
    homeroom_teachers: homeroom.map((h) => ({ name: h.display_name, phone: STAFF(user) || user.kind === 'guardian' ? h.phone : null })),
    attendance: { lineup: { ...sum.lineup, pct: pct(sum.lineup) }, period: { ...sum.period, pct: pct(sum.period) }, recent: recentAbs },
    goodness: { ...goodTot, net: goodTot.plus + goodTot.minus, logs: good },
    gate: { late: gate.filter((g) => g.kind === 'late').length, detention: gate.filter((g) => g.kind === 'detention').length, recent: gate.slice(0, 10) },
  });
}

// รายชื่อในห้อง + สรุปสั้น (ห้องประจำชั้น / ธนาคารความดี)
export async function classroomRoster(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const cid = Number(url.searchParams.get('classroom_id'));
  const room = await one(db, 'SELECT id, label FROM classrooms WHERE id = ? AND term_id = ?', cid, term.id);
  need(room, 'ไม่พบห้องเรียน', 404);
  const rows = await all(
    db,
    `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, s.nickname, s.photo_url, s.photo_ok_at, e.number,
            (SELECT COALESCE(SUM(points), 0) FROM good_logs g WHERE g.student_id = s.id AND g.term_id = ? AND g.status = 'ok') AS good_net,
            (SELECT COUNT(*) FROM attendance_marks m JOIN attendance_sessions a ON a.id = m.session_id JOIN attendance_codes k ON k.code = m.code
              WHERE m.student_id = s.id AND k.counts_as = 'absent' AND a.on_date BETWEEN ? AND ?) AS absent,
            (SELECT COUNT(*) FROM gate_logs gl WHERE gl.student_id = s.id AND gl.term_id = ?) AS gate_n,
            (SELECT COUNT(*) FROM guardians gd WHERE gd.student_id = s.id) AS guardians,
            s.user_id IS NOT NULL AS has_login
       FROM enrollments e JOIN students s ON s.id = e.student_id
      WHERE e.classroom_id = ? AND s.status = 'active'
      ORDER BY e.number IS NULL, e.number, s.student_code`,
    term.id, term.starts_on, term.ends_on, term.id, cid,
  );
  const mine = !!(await one(db, 'SELECT 1 FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?', cid, user.id));
  return json({ classroom: room, mine, students: rows.map((r) => ({ ...r, name: fullName(r) })) });
}

// ---------- ตารางสอน ----------
export async function timetable(env, url, user) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  const slots = await all(db, 'SELECT slot, label, starts, ends FROM period_slots WHERE term_id = ? ORDER BY slot', term.id);
  let where, arg, title;
  let cid = Number(url.searchParams.get('classroom_id'));
  const tid = url.searchParams.get('teacher_id');
  if (!cid && !STAFF(user)) {
    // นักเรียน/ผู้ปกครองเปิดเมนูตารางเรียนโดยไม่ระบุห้อง: ใช้ห้องของตัวเอง หรือของบุตรหลานคนแรก
    const own = await one(
      db,
      `SELECT e.classroom_id AS id FROM enrollments e JOIN students s ON s.id = e.student_id
        WHERE e.term_id = ? AND (s.user_id = ? OR s.id IN (SELECT student_id FROM guardians WHERE user_id = ?))
        ORDER BY (s.user_id = ?) DESC, s.id LIMIT 1`,
      term.id, user.id, user.id, user.id,
    );
    need(own, 'ยังไม่มีห้องเรียนในภาคเรียนนี้', 404);
    cid = own.id;
  }
  if (cid) {
    if (!STAFF(user)) {
      // นักเรียน/ผู้ปกครองดูได้เฉพาะห้องของตัวเอง/ลูก
      const ok = await one(
        db,
        `SELECT 1 FROM enrollments e JOIN students s ON s.id = e.student_id
          WHERE e.classroom_id = ? AND e.term_id = ? AND (s.user_id = ? OR s.id IN (SELECT student_id FROM guardians WHERE user_id = ?))`,
        cid, term.id, user.id, user.id,
      );
      need(ok, 'ไม่มีสิทธิ์ดูตารางห้องนี้', 403);
    }
    const room = await one(db, 'SELECT label FROM classrooms WHERE id = ?', cid);
    need(room, 'ไม่พบห้องเรียน', 404);
    where = 't.classroom_id = ?'; arg = cid; title = `ตารางเรียน ${room.label}`;
  } else {
    need(STAFF(user), 'เลือกห้องเรียน', 400);
    const teacherId = tid && tid !== 'me' ? Number(tid) : user.id;
    const t = await one(db, 'SELECT display_name FROM users WHERE id = ?', teacherId);
    need(t, 'ไม่พบครู', 404);
    where = 't.teacher_id = ?'; arg = teacherId; title = `ตารางสอน ${t.display_name}`;
  }
  const entries = await all(
    db,
    `SELECT t.id, t.weekday, t.slot, t.place, c.id AS classroom_id, c.label AS classroom, sb.code, sb.name, u.id AS teacher_id, u.display_name AS teacher
       FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id
       LEFT JOIN subjects sb ON sb.id = t.subject_id LEFT JOIN users u ON u.id = t.teacher_id
      WHERE t.term_id = ? AND ${where} ORDER BY t.weekday, t.slot`,
    term.id, arg,
  );
  return json({ title, term, slots, entries });
}

// นำเข้าตารางสอน: rows = [{teacher: รหัสครู/อีเมล, day: จันทร์|1, slot: 1, classroom: ม.4/2, code: ค31101, name: คณิตศาสตร์, place}]
const DAYS = { จันทร์: 1, อังคาร: 2, พุธ: 3, พฤหัสบดี: 4, พฤหัส: 4, ศุกร์: 5, เสาร์: 6, อาทิตย์: 7, จ: 1, อ: 2, พ: 3, พฤ: 4, ศ: 5 };
export async function importTimetable(env, request, user) {
  requireRole(user, 'admin', 'timetable');
  const db = env.DB;
  const { rows, replace, dry_run } = await readJson(request);
  need(Array.isArray(rows) && rows.length && rows.length <= 10000, 'ไม่มีข้อมูล หรือเกิน 10,000 แถว');
  const term = await needTerm(db);
  const rooms = Object.fromEntries((await all(db, 'SELECT id, label FROM classrooms WHERE term_id = ?', term.id)).map((c) => [c.label.replace(/\s/g, ''), c.id]));
  const staff = await all(db, "SELECT u.id, u.email, u.display_name, sp.staff_code FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id WHERE u.kind = 'staff'");
  const byKey = new Map();
  for (const s of staff) {
    if (s.email) byKey.set(s.email.toLowerCase(), s.id);
    if (s.staff_code) byKey.set(s.staff_code.toLowerCase(), s.id);
    byKey.set(s.display_name.replace(/\s+/g, ' ').trim().toLowerCase(), s.id);
  }
  const maxSlot = (await one(db, 'SELECT MAX(slot) AS m FROM period_slots WHERE term_id = ?', term.id)).m || 8;
  const errors = [], clean = [], seen = new Set();
  rows.forEach((r, i) => {
    const line = i + 2;
    const day = DAYS[String(r.day || '').trim()] || Number(r.day);
    const slot = Number(String(r.slot || '').replace(/\D/g, ''));
    const room = rooms[String(r.classroom || '').replace(/\s/g, '')];
    const teacher = byKey.get(String(r.teacher || '').replace(/\s+/g, ' ').trim().toLowerCase());
    const code = String(r.code || r.name || '').trim();
    const tm = String(r.term || '').replace(/\s/g, '');
    if (tm && tm !== `${term.term_no}/${term.year_be}`) return errors.push({ line, error: `ภาคเรียน ${r.term} ไม่ตรงกับภาคปัจจุบัน ${term.term_no}/${term.year_be}` });
    if (!(day >= 1 && day <= 7)) return errors.push({ line, error: `วันไม่ถูกต้อง: ${r.day}` });
    if (!(slot >= 1 && slot <= maxSlot)) return errors.push({ line, error: `คาบไม่ถูกต้อง: ${r.slot}` });
    if (!room) return errors.push({ line, error: `ไม่พบห้อง ${r.classroom}` });
    if (!teacher) return errors.push({ line, error: `ไม่พบครู ${r.teacher}` });
    if (!code) return errors.push({ line, error: 'ไม่มีรหัสหรือชื่อวิชา' });
    const k = `${day}|${slot}|${room}|${teacher}`;
    if (seen.has(k)) return errors.push({ line, error: 'แถวซ้ำ (ครู ห้อง วัน คาบ เดียวกัน)' });
    seen.add(k);
    clean.push({ day, slot, room, teacher, code, name: String(r.name || code).trim(), place: String(r.place || '').trim() || null });
  });
  if (dry_run || errors.length) return json({ ok: !errors.length, valid: clean.length, errors: errors.slice(0, 200) });

  const stmts = [];
  if (replace) stmts.push(db.prepare('DELETE FROM timetable_entries WHERE term_id = ?').bind(term.id));
  const subj = new Map();
  for (const c of clean) if (!subj.has(c.code)) subj.set(c.code, c.name);
  for (const [code, name] of subj) {
    stmts.push(db.prepare('INSERT INTO subjects (term_id, code, name) VALUES (?, ?, ?) ON CONFLICT(term_id, code) DO UPDATE SET name = excluded.name').bind(term.id, code, name));
  }
  for (const c of clean) {
    stmts.push(
      db.prepare(
        `INSERT INTO timetable_entries (term_id, weekday, slot, classroom_id, subject_id, teacher_id, place)
         VALUES (?, ?, ?, ?, (SELECT id FROM subjects WHERE term_id = ? AND code = ?), ?, ?)
         ON CONFLICT(term_id, weekday, slot, classroom_id, teacher_id) DO UPDATE SET subject_id = excluded.subject_id, place = excluded.place`,
      ).bind(term.id, c.day, c.slot, c.room, term.id, c.code, c.teacher, c.place),
    );
  }
  // ลบทั้งหมด + ใส่ใหม่ ต้องสำเร็จพร้อมกัน จึงส่งเป็นชุดเดียวเมื่อแทนที่ทั้งตาราง
  if (replace) await db.batch(stmts);
  else for (const c of chunk(stmts, 50)) await db.batch(c);
  await audit(db, user.id, 'timetable.import', 'timetable_entries', term.id, undefined, { count: clean.length, replace: !!replace });
  return json({ ok: true, imported: clean.length, subjects: subj.size });
}

// ---------- ธนาคารความดี ----------
const AUTO_CATS = new Set(['meditation', 'waste', 'photo', 'attendance']);
export async function goodItems(env, user) {
  requireUser(user);
  const items = await all(env.DB, 'SELECT id, kind, label, points, icon, needs_approval, enabled, sort_order, category FROM good_items ORDER BY kind, sort_order, id');
  // หมวดที่ระบบให้เอง (สมาธิ ขยะ รูป) ไม่ขึ้นในรายการให้คะแนนของครู
  if (STAFF(user) && hasRole(user, 'admin')) return json({ items: items.map((i) => ({ ...i, auto_only: AUTO_CATS.has(i.category) ? 1 : 0 })) });
  return json({ items: items.filter((i) => i.enabled && !AUTO_CATS.has(i.category)) });
}

export async function putGoodItems(env, request, user) {
  requireRole(user, 'admin', 'director');
  const { items } = await readJson(request);
  need(Array.isArray(items) && items.length <= 200, 'ข้อมูลไม่ถูกต้อง');
  const stmts = [];
  items.forEach((it, i) => {
    const kind = it.kind === 'N' ? 'N' : 'P';
    const pts = Math.trunc(Number(it.points));
    need(String(it.label || '').trim(), `รายการที่ ${i + 1} ไม่มีชื่อ`);
    need(pts && Math.abs(pts) <= 1000 && (kind === 'P' ? pts > 0 : pts < 0), `คะแนนรายการ "${it.label}" ไม่ถูกต้อง (ความดีต้องเป็นบวก หักต้องเป็นลบ)`);
    const vals = [kind, String(it.label).trim().slice(0, 80), pts, String(it.icon || 'star').slice(0, 20), it.needs_approval ? 1 : 0, it.enabled === false || it.enabled === 0 ? 0 : 1, i + 1];
    stmts.push(
      it.id
        ? env.DB.prepare('UPDATE good_items SET kind = ?, label = ?, points = ?, icon = ?, needs_approval = ?, enabled = ?, sort_order = ? WHERE id = ?').bind(...vals, it.id)
        : env.DB.prepare('INSERT INTO good_items (kind, label, points, icon, needs_approval, enabled, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(...vals),
    );
  });
  for (const c of chunk(stmts, 50)) await env.DB.batch(c);
  await audit(env.DB, user.id, 'good_items.update', 'good_items', null, undefined, { count: items.length });
  return goodItems(env, user);
}

// ให้/หักคะแนน: {student_ids, item_id, date, note, op_id}
export async function giveGood(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  const ids = [...new Set((b.student_ids || []).map(Number).filter(Boolean))];
  need(ids.length && ids.length <= 200, 'เลือกนักเรียน 1-200 คน');
  const item = await one(db, 'SELECT * FROM good_items WHERE id = ? AND enabled = 1', b.item_id);
  need(item, 'ไม่พบรายการคะแนน');
  need(!AUTO_CATS.has(item.category) || hasRole(user, 'admin'), 'คะแนนหมวดนี้ระบบให้เอง ครูให้เองไม่ได้', 403);
  const note = String(b.note || '').trim().slice(0, 200);
  if (item.kind === 'N') need(note, 'กรุณาระบุเหตุผลการหักคะแนน');
  const date = b.date || todayTH();
  need(isDate(date) && date <= todayTH() && date >= term.starts_on, 'วันที่ต้องอยู่ในภาคเรียนนี้และไม่เกินวันนี้');
  // ย้อนหลัง 0-7 วัน บันทึกได้ทันที · 8-30 วัน ต้องมีเหตุผลและรอผู้บริหารอนุมัติ · เกิน 30 วัน ไม่รับ
  const back = Math.round((Date.parse(todayTH()) - Date.parse(date)) / 864e5);
  need(back <= 30, 'บันทึกย้อนหลังได้ไม่เกิน 30 วัน');
  const backdateReason = back > 7 ? String(b.backdate_reason || '').trim().slice(0, 300) : null;
  if (back > 7) need(backdateReason, 'บันทึกย้อนหลังเกิน 7 วัน ต้องระบุเหตุผล');
  if (b.op_id) {
    need(typeof b.op_id === 'string' && b.op_id.length >= 8 && b.op_id.length <= 64, 'op_id ไม่ถูกต้อง');
    const fresh = await run(db, 'INSERT OR IGNORE INTO applied_ops (op_id) VALUES (?)', b.op_id);
    if (!fresh.meta.changes) return json({ ok: true, duplicate: true, count: 0 });
  }
  const valid = await all(
    db,
    `SELECT s.id, gl.stage FROM students s JOIN enrollments e ON e.student_id = s.id AND e.term_id = ?
       LEFT JOIN classrooms c ON c.id = e.classroom_id LEFT JOIN grade_levels gl ON gl.code = c.grade_code
      WHERE s.status = 'active' AND s.id IN (${ids.map(() => '?').join(',')})`,
    term.id, ...ids,
  );
  need(valid.length === ids.length, 'มีนักเรียนที่ไม่อยู่ในภาคเรียนนี้');
  const approver = hasRole(user, 'director', 'goodness_approver');
  // เกณฑ์แยก ป./ม.: คะแนนครั้งละเกินค่าที่ตั้ง (0 = ไม่ใช้) ต้องรอผู้บริหารอนุมัติ
  const gr = approver ? null : await getStageRules(db, term.id, 'goodness');
  const overLimit = (stage) => { const lim = Number(gr?.[stageGroup(stage)]?.big_score_needs_approval_over || 0); return lim > 0 && Math.abs(item.points) > lim; };
  const statusOf = (stage) => (!approver && (item.needs_approval || back > 7 || overLimit(stage)) ? 'pending' : 'ok');
  const stmts = valid.map((v) =>
    db.prepare('INSERT INTO good_logs (term_id, student_id, item_id, label, points, note, on_date, status, given_by, backdate_reason, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(term.id, v.id, item.id, item.label, item.points, note || null, date, statusOf(v.stage), user.id, backdateReason, b.source === 'qr' ? 'qr' : 'teacher'),
  );
  const status = valid.some((v) => statusOf(v.stage) === 'pending') ? 'pending' : 'ok';
  for (const c of chunk(stmts, 50)) await db.batch(c);
  await audit(db, user.id, 'good.give', 'good_logs', item.id, undefined, { count: ids.length, points: item.points, status });
  // ภารกิจครูพิเศษ: นักเรียนได้โบนัส (เฉพาะรายการที่บันทึกแล้ว ไม่ใช่รอนุมัติ)
  let quest = 0;
  try { quest = await addQuestBonus(db, term, user.id, item, valid.filter((v) => statusOf(v.stage) === 'ok').map((v) => v.id), date); } catch (e) { console.error('quest', e); }
  return json({ ok: true, count: ids.length, status, points: item.points, label: item.label, quest_bonus: quest });
}

export async function voidGood(env, user, id) {
  requireUser(user);
  const g = await one(env.DB, 'SELECT id, given_by, status FROM good_logs WHERE id = ?', id);
  need(g, 'ไม่พบรายการ', 404);
  need(g.given_by === user.id || hasRole(user, 'director', 'goodness_approver'), 'ยกเลิกได้เฉพาะรายการที่ตนเองบันทึก', 403);
  need(g.status !== 'void', 'รายการนี้ถูกยกเลิกแล้ว');
  need(await voidWindowOk(env.DB, user, id), 'ยกเลิกได้ภายใน 7 วันหลังบันทึก');
  await run(env.DB, "UPDATE good_logs SET status = 'void', reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?", user.id, id);
  await audit(env.DB, user.id, 'good.void', 'good_logs', id, { status: g.status }, { status: 'void' });
  return json({ ok: true });
}

export async function pendingGood(env, user) {
  requireRole(user, 'director', 'goodness_approver');
  const term = await needTerm(env.DB);
  const rows = await all(
    env.DB,
    `SELECT g.id, g.label, g.points, g.note, g.on_date, g.backdate_reason, g.created_at, s.student_code, s.prefix, s.first_name, s.last_name, c.label AS classroom, u.display_name AS given_by
       FROM good_logs g JOIN students s ON s.id = g.student_id
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = g.term_id LEFT JOIN classrooms c ON c.id = e.classroom_id
       LEFT JOIN users u ON u.id = g.given_by
      WHERE g.status = 'pending' AND g.term_id = ? ORDER BY g.created_at`,
    term.id,
  );
  return json({ rows: rows.map((r) => ({ ...r, name: fullName(r) })) });
}

export async function reviewGood(env, request, user) {
  requireRole(user, 'director', 'goodness_approver');
  const { ids, approve } = await readJson(request);
  need(Array.isArray(ids) && ids.length && ids.length <= 200, 'เลือกรายการ');
  const status = approve ? 'ok' : 'void';
  const stmts = ids.map((id) => env.DB.prepare("UPDATE good_logs SET status = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ? AND status = 'pending'").bind(status, user.id, Number(id)));
  for (const c of chunk(stmts, 50)) await env.DB.batch(c);
  await audit(env.DB, user.id, approve ? 'good.approve' : 'good.reject', 'good_logs', null, undefined, { ids });
  return json({ ok: true });
}

// ---------- เช็คสาย/กักแถวที่ประตู ----------
const canGate = (u) => hasRole(u, 'gate', 'discipline', 'director');

export async function gateLookup(env, url, user) {
  requireUser(user);
  need(canGate(user), 'ยังไม่ได้รับสิทธิ์เช็คสาย/กักแถว', 403);
  const term = await needTerm(env.DB);
  const q = String(url.searchParams.get('q') || '').trim();
  need(q.length >= 2, 'พิมพ์อย่างน้อย 2 ตัว');
  const rows = await all(
    env.DB,
    `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, s.nickname, s.photo_url, c.label AS classroom
       FROM students s JOIN enrollments e ON e.student_id = s.id AND e.term_id = ? JOIN classrooms c ON c.id = e.classroom_id
      WHERE s.status = 'active' AND (s.student_code LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ? OR s.nickname = ?)
      ORDER BY s.student_code LIMIT 12`,
    term.id, q + '%', '%' + q + '%', '%' + q + '%', q,
  );
  return json({ rows: rows.map((r) => ({ ...r, name: fullName(r) })) });
}

// {student_id, kind: late|detention} → บันทึก + ตั้งสถานะเข้าแถวของวันนี้ (ถ้ายังไม่เช็กหรือเช็กว่าขาด)
export async function gateMark(env, request, user) {
  requireUser(user);
  need(canGate(user), 'ยังไม่ได้รับสิทธิ์เช็คสาย/กักแถว', 403);
  const db = env.DB;
  const term = await needTerm(db);
  const { student_id, kind } = await readJson(request);
  need(['late', 'detention'].includes(kind), 'ประเภทไม่ถูกต้อง');
  const today = todayTH();
  const enr = await one(db, 'SELECT e.classroom_id FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.student_id = ? AND e.term_id = ? AND s.status = ?', student_id, term.id, 'active');
  need(enr, 'ไม่พบนักเรียนในภาคเรียนนี้', 404);
  const at = nowHM();
  const res = await run(db, 'INSERT OR IGNORE INTO gate_logs (term_id, student_id, on_date, kind, at_time, recorded_by) VALUES (?, ?, ?, ?, ?, ?)', term.id, student_id, today, kind, at, user.id);
  if (!res.meta.changes) return json({ ok: true, duplicate: true });

  const code = kind === 'detention' ? 7 : 3;
  const enabled = await one(db, 'SELECT code FROM attendance_codes WHERE code = ? AND enabled = 1', code);
  const useCode = enabled ? code : 3;
  await run(db, 'INSERT OR IGNORE INTO attendance_sessions (classroom_id, on_date, slot, taken_by) VALUES (?, ?, 0, ?)', enr.classroom_id, today, user.id);
  const sess = await one(db, 'SELECT id FROM attendance_sessions WHERE classroom_id = ? AND on_date = ? AND slot = 0', enr.classroom_id, today);
  await run(
    db,
    `INSERT INTO attendance_marks (session_id, student_id, code, note, marked_by) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(session_id, student_id) DO UPDATE SET code = excluded.code, note = excluded.note, marked_by = excluded.marked_by, marked_at = datetime('now')
     WHERE attendance_marks.code IN (2)`,
    sess.id, student_id, useCode, `ประตู ${at}`, user.id,
  );
  await audit(db, user.id, 'gate.mark', 'gate_logs', student_id, undefined, { kind, at });
  return json({ ok: true, at });
}

export async function gateUndo(env, user, id) {
  requireUser(user);
  need(canGate(user), 'ไม่มีสิทธิ์', 403);
  const g = await one(env.DB, 'SELECT id, on_date FROM gate_logs WHERE id = ?', id);
  need(g, 'ไม่พบรายการ', 404);
  need(g.on_date === todayTH() || hasRole(user, 'director', 'discipline'), 'ยกเลิกได้เฉพาะรายการของวันนี้', 403);
  await run(env.DB, 'DELETE FROM gate_logs WHERE id = ?', id);
  await audit(env.DB, user.id, 'gate.undo', 'gate_logs', id);
  return json({ ok: true });
}

export async function gateToday(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const date = url.searchParams.get('date') || todayTH();
  need(isDate(date), 'วันที่ไม่ถูกต้อง');
  const rows = await all(
    env.DB,
    `SELECT g.id, g.kind, g.at_time, s.student_code, s.prefix, s.first_name, s.last_name, c.label AS classroom, u.display_name AS recorded_by
       FROM gate_logs g JOIN students s ON s.id = g.student_id
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = g.term_id LEFT JOIN classrooms c ON c.id = e.classroom_id
       LEFT JOIN users u ON u.id = g.recorded_by
      WHERE g.on_date = ? ORDER BY g.at_time DESC, g.id DESC`,
    date,
  );
  return json({ date, can_mark: canGate(user), rows: rows.map((r) => ({ ...r, name: fullName(r) })) });
}

// ---------- ภาพรวมผู้บริหาร ----------
export async function dashboard(env, url, user) {
  requireRole(user, 'director', 'registrar', 'discipline');
  const db = env.DB;
  const term = await needTerm(db);
  const date = url.searchParams.get('date') || todayTH();
  need(isDate(date), 'วันที่ไม่ถูกต้อง');
  const byGrade = await all(
    db,
    `SELECT g.code, g.label,
            COUNT(DISTINCT c.id) AS rooms,
            COUNT(DISTINCT a.classroom_id) AS rooms_done,
            (SELECT COUNT(*) FROM enrollments e JOIN students s ON s.id = e.student_id JOIN classrooms c2 ON c2.id = e.classroom_id
              WHERE c2.grade_code = g.code AND c2.term_id = ? AND s.status = 'active') AS students,
            SUM(CASE WHEN k.counts_as = 'present' THEN 1 ELSE 0 END) AS present,
            SUM(CASE WHEN k.counts_as = 'absent' THEN 1 ELSE 0 END) AS absent,
            SUM(CASE WHEN k.counts_as = 'late' THEN 1 ELSE 0 END) AS late,
            SUM(CASE WHEN k.counts_as = 'leave' THEN 1 ELSE 0 END) AS leave
       FROM grade_levels g JOIN classrooms c ON c.grade_code = g.code AND c.term_id = ?
       LEFT JOIN attendance_sessions a ON a.classroom_id = c.id AND a.on_date = ? AND a.slot = 0
       LEFT JOIN attendance_marks m ON m.session_id = a.id LEFT JOIN attendance_codes k ON k.code = m.code
      GROUP BY g.code ORDER BY g.sort_order`,
    term.id, term.id, date,
  );
  const gate = await one(db, "SELECT SUM(kind = 'late') AS late, SUM(kind = 'detention') AS detention FROM gate_logs WHERE on_date = ?", date);
  const good = await one(
    db,
    "SELECT COALESCE(SUM(CASE WHEN points > 0 THEN points END), 0) AS plus, COALESCE(SUM(CASE WHEN points < 0 THEN points END), 0) AS minus, COUNT(*) AS n FROM good_logs WHERE on_date = ? AND status = 'ok'",
    date,
  );
  const topRooms = await all(
    db,
    `SELECT c.label, SUM(g.points) AS net FROM good_logs g JOIN enrollments e ON e.student_id = g.student_id AND e.term_id = g.term_id
       JOIN classrooms c ON c.id = e.classroom_id WHERE g.term_id = ? AND g.status = 'ok' GROUP BY c.id ORDER BY net DESC LIMIT 5`,
    term.id,
  );
  const week = await all(
    db,
    `SELECT a.on_date, SUM(k.counts_as = 'present') + SUM(k.counts_as = 'late') AS came, COUNT(*) AS total
       FROM attendance_sessions a JOIN attendance_marks m ON m.session_id = a.id JOIN attendance_codes k ON k.code = m.code
      WHERE a.slot = 0 AND a.on_date BETWEEN date(?, '-13 days') AND ? GROUP BY a.on_date ORDER BY a.on_date`,
    date, date,
  );
  const watch = await all(
    db,
    `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, c.label AS classroom, COUNT(*) AS absent
       FROM attendance_marks m JOIN attendance_sessions a ON a.id = m.session_id JOIN attendance_codes k ON k.code = m.code
       JOIN students s ON s.id = m.student_id LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = ? LEFT JOIN classrooms c ON c.id = e.classroom_id
      WHERE a.slot = 0 AND k.counts_as = 'absent' AND a.on_date BETWEEN date(?, '-29 days') AND ?
      GROUP BY s.id HAVING absent >= 3 ORDER BY absent DESC LIMIT 15`,
    term.id, date, date,
  );
  const pending = (await one(db, "SELECT COUNT(*) AS n FROM good_logs WHERE status = 'pending' AND term_id = ?", term.id)).n;
  return json({ date, term, by_grade: byGrade, gate: { late: gate.late || 0, detention: gate.detention || 0 }, good, top_rooms: topRooms, week, watch: watch.map((w) => ({ ...w, name: fullName(w) })), pending_goodness: pending });
}

// ---------- บัญชีนักเรียนและผู้ปกครอง ----------
// สร้างบัญชีให้นักเรียนในห้อง: เข้าระบบด้วยเลขประจำตัว + รหัสผ่านเริ่มต้นที่สุ่มให้ (แสดงครั้งเดียว)
export async function createStudentLogins(env, request, user) {
  requireUser(user);
  const db = env.DB;
  const { classroom_id, reset } = await readJson(request);
  const term = await needTerm(db);
  const mine = await one(db, 'SELECT 1 FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?', classroom_id, user.id);
  need(mine || hasRole(user, 'registrar'), 'เฉพาะครูประจำชั้นหรืองานทะเบียน', 403);
  const studs = await all(
    db,
    `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, s.user_id, e.number
       FROM enrollments e JOIN students s ON s.id = e.student_id WHERE e.classroom_id = ? AND e.term_id = ? AND s.status = 'active'
      ORDER BY e.number`,
    classroom_id, term.id,
  );
  const out = [];
  for (const s of studs) {
    if (s.user_id && !reset) continue;
    const pw = genPin();
    let uid = s.user_id;
    if (!uid) {
      uid = (await run(db, "INSERT INTO users (kind, display_name, status) VALUES ('student', ?, 'active')", fullName(s))).meta.last_row_id;
      await run(db, 'UPDATE students SET user_id = ? WHERE id = ?', uid, s.id);
    }
    await run(
      db,
      `INSERT INTO auth_identities (user_id, provider, subject, secret, must_change) VALUES (?, 'password', ?, ?, 1)
       ON CONFLICT(provider, subject) DO UPDATE SET secret = excluded.secret, user_id = excluded.user_id, must_change = 1`,
      uid, 'stu:' + s.student_code, await hashPassword(pw, PBKDF2_ITER_TEMP),
    );
    await run(db, 'DELETE FROM sessions WHERE user_id = ?', uid);
    out.push({ number: s.number, student_code: s.student_code, name: fullName(s), password: pw });
  }
  await audit(db, user.id, 'students.logins', 'classrooms', classroom_id, undefined, { count: out.length, reset: !!reset });
  return json({ ok: true, created: out });
}

function genPin() {
  // 8 ตัว อ่านง่าย (ไม่มี 0/O 1/l)
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint8Array(8));
  return [...r].map((x) => a[x % a.length]).join('');
}

// ลิงก์เชิญผู้ปกครอง 1 ลิงก์ต่อ 1 นักเรียน (ผู้ปกครองตั้งเบอร์โทร + รหัสผ่านเอง)
export async function guardianInvite(env, request, user, studentId) {
  requireUser(user);
  const db = env.DB;
  const term = await needTerm(db);
  const enr = await one(db, 'SELECT e.classroom_id FROM enrollments e WHERE e.student_id = ? AND e.term_id = ?', studentId, term.id);
  need(enr, 'ไม่พบนักเรียน', 404);
  const mine = await one(db, 'SELECT 1 FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?', enr.classroom_id, user.id);
  need(mine || hasRole(user, 'registrar'), 'เฉพาะครูประจำชั้นหรืองานทะเบียน', 403);
  const s = await one(db, 'SELECT prefix, first_name, last_name FROM students WHERE id = ?', studentId);
  const uid = (await run(db, "INSERT INTO users (kind, display_name, status) VALUES ('guardian', ?, 'invited')", 'ผู้ปกครองของ ' + fullName(s))).meta.last_row_id;
  await run(db, 'INSERT INTO guardians (student_id, user_id, relation) VALUES (?, ?, NULL)', studentId, uid);
  const url = await createInvite(db, uid, new URL(request.url).origin);
  await audit(db, user.id, 'guardian.invite', 'students', studentId);
  return json({ invite_url: url, student: fullName(s) });
}

export { weekdayOf, HttpError };
