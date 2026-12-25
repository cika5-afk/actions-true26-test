// แก้ตารางสอนในระบบ (เฉพาะงานตารางสอนและผู้ดูแล · ครูแก้ตารางของตัวเองไม่ได้)
// เพิ่ม ย้าย ลบคาบทีละช่อง · เช็คครูสอนสองห้องพร้อมกัน และห้องมีสองวิชาในคาบเดียว · คัดลอกตารางจากภาคเรียนก่อน
// คาบที่มีประวัติสอนแทนแล้ว ย้ายวัน/คาบ/ห้อง หรือลบไม่ได้ (ประวัติสอนแทนจะผิด) แต่เปลี่ยนครู วิชา สถานที่ได้
import { all, one, audit, currentTerm } from './db.js';
import { requireRole } from './auth.js';
import { json, need, readJson } from './util.js';

const EDIT = (user) => requireRole(user, 'admin', 'timetable');

async function needTerm(db) {
  const t = await currentTerm(db);
  need(t, 'ยังไม่มีภาคเรียนปัจจุบัน แจ้งผู้ดูแลระบบ', 409);
  return t;
}

// ช่องที่ชนกันทั้งภาค: ครูอยู่สองห้องในคาบเดียว · ห้องเดียวมีสองวิชาในคาบเดียว
async function clashes(db, termId) {
  const teacher = await all(
    db,
    `SELECT t.weekday, t.slot, t.teacher_id, u.display_name AS teacher, group_concat(c.label, ', ') AS rooms, COUNT(*) AS n
       FROM timetable_entries t JOIN users u ON u.id = t.teacher_id JOIN classrooms c ON c.id = t.classroom_id
      WHERE t.term_id = ? AND t.teacher_id IS NOT NULL
      GROUP BY t.weekday, t.slot, t.teacher_id HAVING COUNT(DISTINCT t.classroom_id) > 1
      ORDER BY t.weekday, t.slot`,
    termId,
  );
  const room = await all(
    db,
    `SELECT t.weekday, t.slot, t.classroom_id, c.label AS classroom, group_concat(DISTINCT sb.code) AS codes
       FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id LEFT JOIN subjects sb ON sb.id = t.subject_id
      WHERE t.term_id = ?
      GROUP BY t.weekday, t.slot, t.classroom_id HAVING COUNT(DISTINCT IFNULL(t.subject_id, 0)) > 1
      ORDER BY t.weekday, t.slot`,
    termId,
  );
  return { teacher, room };
}

export async function editData(env, user) {
  EDIT(user);
  const db = env.DB;
  const term = await needTerm(db);
  const [slots, classrooms, teachers, subjects, entries, other] = await Promise.all([
    all(db, 'SELECT slot, label, starts, ends FROM period_slots WHERE term_id = ? AND slot > 0 ORDER BY slot', term.id),
    all(db, 'SELECT c.id, c.label FROM classrooms c JOIN grade_levels g ON g.code = c.grade_code WHERE c.term_id = ? ORDER BY g.sort_order, c.room_no', term.id),
    all(
      db,
      `SELECT u.id, u.display_name AS name, sp.staff_code AS code, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS grp
         FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id
        WHERE u.kind = 'staff' AND u.status != 'disabled' ORDER BY (SELECT label FROM subject_groups WHERE code = sp.group_code) IS NULL, (SELECT label FROM subject_groups WHERE code = sp.group_code), u.display_name`,
    ),
    all(db, 'SELECT id, code, name FROM subjects WHERE term_id = ? ORDER BY code', term.id),
    all(
      db,
      `SELECT t.id, t.weekday AS w, t.slot AS s, t.classroom_id AS c, t.teacher_id AS t, t.subject_id AS sub, t.place,
              (SELECT COUNT(*) FROM substitutions x WHERE x.timetable_entry_id = t.id) AS subs
         FROM timetable_entries t WHERE t.term_id = ? ORDER BY t.weekday, t.slot`,
      term.id,
    ),
    all(
      db,
      `SELECT a.id, a.year_be, a.term_no, COUNT(t.id) AS n FROM academic_terms a JOIN timetable_entries t ON t.term_id = a.id
        WHERE a.id != ? GROUP BY a.id ORDER BY a.year_be DESC, a.term_no DESC`,
      term.id,
    ),
  ]);
  return json({ term, slots, classrooms, teachers, subjects, entries, other_terms: other, clashes: await clashes(db, term.id) });
}

// เพิ่ม (id ว่าง) หรือแก้คาบ · ถ้าชนและยังไม่ยืนยัน (force) ตอบ ok:false พร้อมรายการที่ชน ยังไม่บันทึก
export async function saveEntry(env, request, user, id) {
  EDIT(user);
  const db = env.DB;
  const term = await needTerm(db);
  const b = await readJson(request);
  const w = Number(b.weekday), s = Number(b.slot), cid = Number(b.classroom_id), tid = Number(b.teacher_id);
  const place = String(b.place || '').trim().slice(0, 60) || null;
  need(w >= 1 && w <= 7, 'วันไม่ถูกต้อง');
  need(await one(db, 'SELECT 1 FROM period_slots WHERE term_id = ? AND slot = ? AND slot > 0', term.id, s), 'คาบไม่ถูกต้อง');
  const room = await one(db, 'SELECT id, label FROM classrooms WHERE id = ? AND term_id = ?', cid, term.id);
  need(room, 'ไม่พบห้องเรียนในภาคนี้', 404);
  const teacher = await one(db, "SELECT id, display_name FROM users WHERE id = ? AND kind = 'staff' AND status != 'disabled'", tid);
  need(teacher, 'เลือกครูผู้สอน');

  // วิชา: เลือกจากรายการ หรือพิมพ์รหัส+ชื่อใหม่
  let subjectId = Number(b.subject_id) || null;
  const code = String(b.code || '').trim().slice(0, 20), name = String(b.name || '').trim().slice(0, 80);
  if (subjectId) need(await one(db, 'SELECT 1 FROM subjects WHERE id = ? AND term_id = ?', subjectId, term.id), 'ไม่พบวิชา', 404);
  else need(code, 'ใส่รหัสวิชาหรือชื่อกิจกรรม');

  let before = null;
  if (id) {
    before = await one(db, 'SELECT * FROM timetable_entries WHERE id = ? AND term_id = ?', id, term.id);
    need(before, 'ไม่พบคาบนี้', 404);
    const moved = before.weekday !== w || before.slot !== s || before.classroom_id !== cid;
    if (moved) {
      const subs = await one(db, 'SELECT COUNT(*) AS n FROM substitutions WHERE timetable_entry_id = ?', id);
      need(!subs.n, 'คาบนี้มีประวัติสอนแทนแล้ว ย้ายวัน คาบ หรือห้องไม่ได้ เปลี่ยนได้เฉพาะครู วิชา และสถานที่ หรือเพิ่มคาบใหม่ในช่องที่ต้องการ', 409);
    }
  }
  const self = id || 0;
  const dup = await one(db, 'SELECT id FROM timetable_entries WHERE term_id = ? AND weekday = ? AND slot = ? AND classroom_id = ? AND teacher_id = ? AND id != ?', term.id, w, s, cid, tid, self);
  need(!dup, `${teacher.display_name} มีคาบนี้ในห้อง ${room.label} อยู่แล้ว`, 409);

  if (!b.force) {
    const found = [];
    const busy = await all(
      db,
      `SELECT c.label FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id
        WHERE t.term_id = ? AND t.weekday = ? AND t.slot = ? AND t.teacher_id = ? AND t.classroom_id != ? AND t.id != ?`,
      term.id, w, s, tid, cid, self,
    );
    if (busy.length) found.push(`${teacher.display_name} สอนห้อง ${busy.map((r) => r.label).join(', ')} ในคาบนี้อยู่แล้ว`);
    const sid = subjectId || (await one(db, 'SELECT id FROM subjects WHERE term_id = ? AND code = ?', term.id, code))?.id || -1;
    const other = await all(
      db,
      `SELECT sb.code, u.display_name AS teacher FROM timetable_entries t LEFT JOIN subjects sb ON sb.id = t.subject_id LEFT JOIN users u ON u.id = t.teacher_id
        WHERE t.term_id = ? AND t.weekday = ? AND t.slot = ? AND t.classroom_id = ? AND IFNULL(t.subject_id, 0) != ? AND t.id != ?`,
      term.id, w, s, cid, sid, self,
    );
    if (other.length) found.push(`ห้อง ${room.label} มีวิชา ${other.map((r) => `${r.code || '-'} (${r.teacher || '-'})`).join(', ')} ในคาบนี้แล้ว`);
    if (found.length) return json({ ok: false, clashes: found });
  }

  const stmts = [];
  if (!subjectId) {
    stmts.push(db.prepare('INSERT INTO subjects (term_id, code, name) VALUES (?, ?, ?) ON CONFLICT(term_id, code) DO NOTHING').bind(term.id, code, name || code));
  }
  const subjSql = subjectId ? '?' : '(SELECT id FROM subjects WHERE term_id = ? AND code = ?)';
  const subjArgs = subjectId ? [subjectId] : [term.id, code];
  if (id) {
    stmts.push(db.prepare(`UPDATE timetable_entries SET weekday = ?, slot = ?, classroom_id = ?, teacher_id = ?, place = ?, subject_id = ${subjSql} WHERE id = ?`).bind(w, s, cid, tid, place, ...subjArgs, id));
  } else {
    stmts.push(db.prepare(`INSERT INTO timetable_entries (term_id, weekday, slot, classroom_id, teacher_id, place, subject_id) VALUES (?, ?, ?, ?, ?, ?, ${subjSql})`).bind(term.id, w, s, cid, tid, place, ...subjArgs));
  }
  await db.batch(stmts);
  const after = id
    ? await one(db, 'SELECT * FROM timetable_entries WHERE id = ?', id)
    : await one(db, 'SELECT * FROM timetable_entries WHERE term_id = ? AND weekday = ? AND slot = ? AND classroom_id = ? AND teacher_id = ?', term.id, w, s, cid, tid);
  await audit(db, user.id, id ? 'timetable.edit' : 'timetable.add', 'timetable_entries', after.id, before || undefined, after);
  return json({ ok: true, id: after.id, forced: !!b.force });
}

export async function deleteEntry(env, user, id) {
  EDIT(user);
  const db = env.DB;
  const term = await needTerm(db);
  const e = await one(db, 'SELECT * FROM timetable_entries WHERE id = ? AND term_id = ?', id, term.id);
  need(e, 'ไม่พบคาบนี้', 404);
  const subs = await one(db, 'SELECT COUNT(*) AS n FROM substitutions WHERE timetable_entry_id = ?', id);
  need(!subs.n, 'คาบนี้มีประวัติสอนแทนแล้ว ลบไม่ได้ เปลี่ยนครูหรือวิชาแทนได้', 409);
  await db.prepare('DELETE FROM timetable_entries WHERE id = ?').bind(id).run();
  await audit(db, user.id, 'timetable.delete', 'timetable_entries', id, e, undefined);
  return json({ ok: true });
}

// คัดลอกตารางจากภาคเรียนอื่นมาภาคปัจจุบัน: จับคู่ห้องด้วยชื่อห้อง วิชาด้วยรหัส ครูคนเดิม (ที่ยังไม่ถูกปิดบัญชี)
export async function copyTerm(env, request, user) {
  EDIT(user);
  const db = env.DB;
  const term = await needTerm(db);
  const { from_term_id, replace, dry_run } = await readJson(request);
  const from = await one(db, 'SELECT id, year_be, term_no FROM academic_terms WHERE id = ?', Number(from_term_id));
  need(from && from.id !== term.id, 'เลือกภาคเรียนต้นทาง');
  const have = (await one(db, 'SELECT COUNT(*) AS n FROM timetable_entries WHERE term_id = ?', term.id)).n;
  need(!have || replace, `ภาคนี้มีตารางแล้ว ${have} คาบ ติ๊ก "แทนที่ตารางเดิม" ถ้าต้องการคัดลอกทับ`, 409);
  if (have && replace) {
    const subs = (await one(db, 'SELECT COUNT(*) AS n FROM substitutions WHERE term_id = ?', term.id)).n;
    need(!subs, 'ภาคนี้มีประวัติสอนแทนแล้ว คัดลอกทับทั้งตารางไม่ได้ แก้ทีละคาบแทน', 409);
  }
  const src = await all(
    db,
    `SELECT t.slot, c.label
       FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id
       JOIN users u ON u.id = t.teacher_id AND u.status != 'disabled'
      WHERE t.term_id = ?`,
    from.id,
  );
  const rooms = Object.fromEntries((await all(db, 'SELECT id, label FROM classrooms WHERE term_id = ?', term.id)).map((r) => [r.label.replace(/\s/g, ''), r.id]));
  const slots = new Set((await all(db, 'SELECT slot FROM period_slots WHERE term_id = ? AND slot > 0', term.id)).map((r) => r.slot));
  const skippedRooms = new Set();
  let skippedSlots = 0;
  const rows = [];
  for (const r of src) {
    const cid = rooms[r.label.replace(/\s/g, '')];
    if (!cid) { skippedRooms.add(r.label); continue; }
    if (!slots.has(r.slot)) { skippedSlots++; continue; }
    rows.push({ ...r, cid });
  }
  const out = { ok: true, from: `${from.term_no}/${from.year_be}`, copy: rows.length, skipped_rooms: [...skippedRooms], skipped_slots: skippedSlots };
  if (dry_run) return json(out);
  need(rows.length, 'ไม่มีคาบที่คัดลอกได้ (ชื่อห้องหรือคาบไม่ตรงกับภาคนี้)');
  // 3 คำสั่งในชุดเดียว (ไม่ส่งทีละแถว) เพื่อไม่ชนเพดานจำนวนคำสั่งต่อครั้งของ D1
  const stmts = [];
  if (have) stmts.push(db.prepare('DELETE FROM timetable_entries WHERE term_id = ?').bind(term.id));
  stmts.push(
    db.prepare(
      `INSERT INTO subjects (term_id, code, name, grade_code, periods)
       SELECT ?, code, name, grade_code, periods FROM subjects
        WHERE term_id = ? AND id IN (SELECT subject_id FROM timetable_entries WHERE term_id = ?)
       ON CONFLICT(term_id, code) DO NOTHING`,
    ).bind(term.id, from.id, from.id),
    db.prepare(
      `INSERT INTO timetable_entries (term_id, weekday, slot, classroom_id, subject_id, teacher_id, place)
       SELECT ?, t.weekday, t.slot, nc.id, ns.id, t.teacher_id, t.place
         FROM timetable_entries t
         JOIN classrooms oc ON oc.id = t.classroom_id
         JOIN classrooms nc ON nc.term_id = ? AND replace(nc.label, ' ', '') = replace(oc.label, ' ', '')
         JOIN users u ON u.id = t.teacher_id AND u.status != 'disabled'
         LEFT JOIN subjects os ON os.id = t.subject_id
         LEFT JOIN subjects ns ON ns.term_id = ? AND ns.code = os.code
        WHERE t.term_id = ? AND t.slot IN (SELECT slot FROM period_slots WHERE term_id = ? AND slot > 0)
       ON CONFLICT(term_id, weekday, slot, classroom_id, teacher_id) DO NOTHING`,
    ).bind(term.id, term.id, term.id, from.id, term.id),
  );
  await db.batch(stmts); // ลบของเดิม + ใส่ใหม่ สำเร็จพร้อมกันทั้งชุด
  const copied = (await one(db, 'SELECT COUNT(*) AS n FROM timetable_entries WHERE term_id = ?', term.id)).n;
  await audit(db, user.id, 'timetable.copy', 'timetable_entries', term.id, undefined, { from: from.id, copied, replace: !!have });
  return json({ ...out, copied });
}
