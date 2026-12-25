// แชทในระบบ (แทน anc-chat เดิม)
// ห้องครูทั้งโรงเรียน · กลุ่มที่ครูสร้าง · คุยสองคนระหว่างบุคลากร · ห้องประจำชั้นกับผู้ปกครอง
// นักเรียนไม่มีแชท ผู้ปกครองเห็นเฉพาะข้อความจากครู ของตัวเอง และที่ครูตอบถึงตัวเอง
// ไม่มี WebSocket: หน้าจอถามข้อความใหม่ทุกไม่กี่วินาทีขณะเปิดห้อง (after=id ล่าสุด)
import { all, one, run, audit, currentTerm } from './db.js';
import { requireUser } from './auth.js';
import { json, need, readJson } from './util.js';

const STAFF = (u) => u.kind === 'staff';
const PAGE = 50;
const RATE_PER_MIN = 30;
const txt = (v, n) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, n);

// ข้อความที่ผู้ใช้คนนี้มองเห็นในห้อง (ใช้ในทุกคำค้น) ?1 = ผู้ใช้ ?2 = 1 ถ้าเป็นบุคลากร
const VIS = `(r.kind <> 'homeroom' OR ?2 = 1 OR m.user_id = ?1 OR m.to_user_id = ?1
  OR (m.to_user_id IS NULL AND EXISTS (SELECT 1 FROM classroom_teachers ct WHERE ct.classroom_id = r.classroom_id AND ct.user_id = m.user_id)))`;

// ห้องประจำชั้นของผู้ใช้ในภาคเรียนปัจจุบัน
async function myClassrooms(db, user, term) {
  if (!term) return [];
  if (STAFF(user)) return all(db, 'SELECT c.id, c.label FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE ct.user_id = ? AND c.term_id = ? ORDER BY c.grade_code, c.room_no', user.id, term.id);
  return all(db, `SELECT DISTINCT c.id, c.label FROM guardians g JOIN enrollments e ON e.student_id = g.student_id AND e.term_id = ?
    JOIN classrooms c ON c.id = e.classroom_id WHERE g.user_id = ? ORDER BY c.grade_code, c.room_no`, term.id, user.id);
}

// รหัสห้องทั้งหมดที่เข้าได้ (create = สร้างห้องครูทั้งโรงเรียน/ห้องประจำชั้นที่ยังไม่มีให้ด้วย)
async function roomIds(db, user, { create = false } = {}) {
  const term = await currentTerm(db);
  const classes = await myClassrooms(db, user, term);
  if (create) {
    const stmts = classes.map((c) => db.prepare("INSERT OR IGNORE INTO chat_rooms (kind, classroom_id, name) VALUES ('homeroom', ?, ?)").bind(c.id, c.label));
    if (STAFF(user) && !(await one(db, "SELECT id FROM chat_rooms WHERE kind = 'staff'"))) stmts.push(db.prepare("INSERT INTO chat_rooms (kind, name) VALUES ('staff', 'ครูทั้งโรงเรียน')"));
    if (stmts.length) await db.batch(stmts);
  }
  const ids = [];
  if (STAFF(user)) {
    ids.push(...(await all(db, "SELECT id FROM chat_rooms WHERE kind = 'staff' AND status = 'active'")).map((r) => r.id));
    ids.push(...(await all(db, "SELECT r.id FROM chat_rooms r JOIN chat_members m ON m.room_id = r.id AND m.user_id = ? AND m.role <> 'reader' WHERE r.kind IN ('group','direct') AND r.status = 'active'", user.id)).map((r) => r.id));
  }
  if (classes.length) ids.push(...(await all(db, `SELECT id FROM chat_rooms WHERE kind = 'homeroom' AND classroom_id IN (${classes.map(() => '?').join(',')})`, ...classes.map((c) => c.id))).map((r) => r.id));
  return ids;
}

// สิทธิ์เข้าห้อง: คืนห้อง + บทบาท (teacher = ครูของห้องประจำชั้น, owner = เจ้าของกลุ่ม)
async function access(db, user, roomId) {
  requireUser(user);
  need(user.kind !== 'student', 'นักเรียนยังไม่มีแชทในระบบ', 403);
  const r = await one(db, 'SELECT * FROM chat_rooms WHERE id = ?', roomId);
  need(r && r.status === 'active', 'ไม่พบห้องแชทนี้', 404);
  const mem = await one(db, 'SELECT role, last_read_id FROM chat_members WHERE room_id = ? AND user_id = ?', r.id, user.id);
  let ok = false, teacher = false;
  if (r.kind === 'staff') ok = STAFF(user);
  else if (r.kind === 'group' || r.kind === 'direct') ok = STAFF(user) && !!mem && mem.role !== 'reader';
  else if (r.kind === 'homeroom') {
    const term = await currentTerm(db);
    teacher = STAFF(user) && !!(await one(db, 'SELECT 1 AS x FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?', r.classroom_id, user.id));
    ok = teacher || (!STAFF(user) && !!term && !!(await one(db, `SELECT 1 AS x FROM guardians g JOIN enrollments e ON e.student_id = g.student_id AND e.term_id = ?
      WHERE g.user_id = ? AND e.classroom_id = ?`, term.id, user.id, r.classroom_id)));
  }
  need(ok, 'คุณไม่ได้อยู่ในห้องแชทนี้', 403);
  return { room: r, teacher, owner: mem?.role === 'owner', lastRead: mem?.last_read_id || 0 };
}

// รายการห้อง + ข้อความล่าสุด + จำนวนที่ยังไม่อ่าน
async function roomList(db, user, ids) {
  if (!ids.length) return [];
  return all(db, `SELECT r.id, r.kind, r.classroom_id,
      CASE WHEN r.kind = 'direct' THEN (SELECT u.display_name FROM chat_members o JOIN users u ON u.id = o.user_id WHERE o.room_id = r.id AND o.user_id <> ?1 LIMIT 1)
           WHEN r.kind = 'homeroom' THEN 'ห้อง ' || COALESCE(c.label, r.name) ELSE r.name END AS name,
      (SELECT COUNT(*) FROM chat_messages m WHERE m.room_id = r.id AND m.id > COALESCE(cm.last_read_id, 0) AND m.user_id <> ?1 AND m.deleted_at IS NULL AND ${VIS}) AS unread,
      (SELECT m.id FROM chat_messages m WHERE m.room_id = r.id AND ${VIS} ORDER BY m.id DESC LIMIT 1) AS last_id,
      (SELECT CASE WHEN m.deleted_at IS NULL THEN substr(m.body, 1, 80) END FROM chat_messages m WHERE m.room_id = r.id AND ${VIS} ORDER BY m.id DESC LIMIT 1) AS last_body,
      (SELECT m.created_at FROM chat_messages m WHERE m.room_id = r.id AND ${VIS} ORDER BY m.id DESC LIMIT 1) AS last_at,
      (SELECT COUNT(*) FROM chat_members x WHERE x.room_id = r.id AND x.role <> 'reader') AS members,
      cm.role AS my_role
    FROM chat_rooms r LEFT JOIN chat_members cm ON cm.room_id = r.id AND cm.user_id = ?1 LEFT JOIN classrooms c ON c.id = r.classroom_id
    WHERE r.id IN (${ids.map(() => '?').join(',')})
    ORDER BY COALESCE(last_at, r.created_at) DESC`, user.id, STAFF(user) ? 1 : 0, ...ids);
}

export async function listRooms(env, user) {
  requireUser(user);
  need(user.kind !== 'student', 'นักเรียนยังไม่มีแชทในระบบ', 403);
  const rooms = await roomList(env.DB, user, await roomIds(env.DB, user, { create: true }));
  return json({ rooms, can_create: STAFF(user) });
}

// ตัวเลขบนหน้าแรก (ไม่สร้างห้องใหม่)
export async function chatUnread(db, user) {
  if (user.kind === 'student') return 0;
  const rows = await roomList(db, user, await roomIds(db, user));
  return rows.reduce((s, r) => s + r.unread, 0);
}

export async function people(env, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const rows = await all(env.DB, `SELECT u.id, u.display_name, sp.position, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS subject_group FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id
    WHERE u.kind = 'staff' AND u.status = 'active' AND u.id <> ? ORDER BY sp.group_code, u.display_name`, user.id);
  return json({ rows });
}

const activeStaff = async (db, ids) => {
  if (!ids.length) return [];
  return (await all(db, `SELECT id FROM users WHERE kind = 'staff' AND status = 'active' AND id IN (${ids.map(() => '?').join(',')})`, ...ids)).map((r) => r.id);
};

// สร้างกลุ่ม หรือเปิดห้องคุยสองคน (ถ้ามีอยู่แล้วคืนห้องเดิม)
export async function createRoom(env, request, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากรสร้างห้องแชทได้', 403);
  const db = env.DB;
  const b = await readJson(request);
  if (b.kind === 'direct') {
    const other = Number(b.user_id);
    need(other && other !== user.id && (await activeStaff(db, [other])).length, 'เลือกบุคลากรที่จะคุยด้วย');
    const key = [user.id, other].sort((x, y) => x - y).join(':');
    let r = await one(db, "SELECT id, status FROM chat_rooms WHERE direct_key = ?", key);
    if (!r) {
      const id = (await run(db, "INSERT INTO chat_rooms (kind, direct_key, created_by) VALUES ('direct', ?, ?)", key, user.id)).meta.last_row_id;
      await db.batch([user.id, other].map((u) => db.prepare("INSERT INTO chat_members (room_id, user_id, role) VALUES (?, ?, 'member')").bind(id, u)));
      r = { id };
    }
    return json({ ok: true, id: r.id });
  }
  need(b.kind === 'group', 'ชนิดห้องไม่ถูกต้อง');
  const name = txt(b.name, 60);
  need(name, 'ตั้งชื่อกลุ่ม');
  const ids = await activeStaff(db, [...new Set((Array.isArray(b.member_ids) ? b.member_ids : []).map(Number).filter((x) => x && x !== user.id))].slice(0, 200));
  need(ids.length, 'เลือกสมาชิกอย่างน้อย 1 คน');
  const id = (await run(db, "INSERT INTO chat_rooms (kind, name, created_by) VALUES ('group', ?, ?)", name, user.id)).meta.last_row_id;
  await db.batch([db.prepare("INSERT INTO chat_members (room_id, user_id, role) VALUES (?, ?, 'owner')").bind(id, user.id),
    ...ids.map((u) => db.prepare("INSERT INTO chat_members (room_id, user_id, role) VALUES (?, ?, 'member')").bind(id, u))]);
  await audit(db, user.id, 'chat.group_create', 'chat_rooms', id, undefined, { name, members: ids.length + 1 });
  return json({ ok: true, id });
}

// ป้ายชื่อผู้ปกครองที่ครูเห็นในห้องประจำชั้น: "ผู้ปกครองของ ชื่อเล่น/ชื่อ"
async function guardianLabels(db, classroomId) {
  const rows = await all(db, `SELECT g.user_id, s.first_name, s.nickname, e.number FROM guardians g JOIN enrollments e ON e.student_id = g.student_id AND e.classroom_id = ?
    JOIN students s ON s.id = g.student_id ORDER BY e.number`, classroomId);
  const m = new Map();
  for (const r of rows) m.set(r.user_id, [...(m.get(r.user_id) || []), `${r.first_name}${r.number ? ` (เลขที่ ${r.number})` : ''}`]);
  return m;
}

export async function messages(env, user, roomId, url) {
  const db = env.DB;
  const { room, teacher, owner, lastRead } = await access(db, user, roomId);
  const after = Number(url.searchParams.get('after')) || 0, before = Number(url.searchParams.get('before')) || 0;
  const rows = await all(db, `SELECT m.id, m.user_id, u.display_name AS name, u.kind AS sender_kind, CASE WHEN m.deleted_at IS NULL THEN m.body END AS body,
      m.to_user_id, tu.display_name AS to_name, m.reply_to, m.created_at, m.deleted_at IS NOT NULL AS deleted, m.user_id = ?1 AS mine,
      CASE WHEN q.deleted_at IS NULL THEN substr(q.body, 1, 80) END AS reply_body, qu.display_name AS reply_name
    FROM chat_messages m JOIN chat_rooms r ON r.id = m.room_id JOIN users u ON u.id = m.user_id LEFT JOIN users tu ON tu.id = m.to_user_id
    LEFT JOIN chat_messages q ON q.id = m.reply_to LEFT JOIN users qu ON qu.id = q.user_id
    WHERE m.room_id = ?3 AND ${VIS} ${after ? 'AND m.id > ?4' : before ? 'AND m.id < ?4' : ''}
    ORDER BY m.id ${after ? 'ASC' : 'DESC'} LIMIT ${PAGE}`, user.id, STAFF(user) ? 1 : 0, room.id, ...(after || before ? [after || before] : []));
  if (!after) rows.reverse();
  // ครูประจำชั้นเห็นว่าผู้ปกครองคนไหนเป็นของนักเรียนคนใด ผู้ปกครองไม่เห็นชื่อผู้ปกครองคนอื่น (ไม่มีข้อความให้เห็นอยู่แล้ว)
  if (room.kind === 'homeroom' && teacher) {
    const lab = await guardianLabels(db, room.classroom_id);
    for (const m of rows) if (m.sender_kind === 'guardian') m.label = `ผู้ปกครองของ ${(lab.get(m.user_id) || []).join(', ') || 'นักเรียน'}`;
  }
  for (const m of rows) { m.mine = !!m.mine; m.deleted = !!m.deleted; delete m.sender_kind; }
  // บันทึกว่าอ่านถึงไหน
  const maxId = rows.reduce((x, m) => Math.max(x, m.id), 0);
  if (maxId > lastRead) await run(db, `INSERT INTO chat_members (room_id, user_id, role, last_read_id) VALUES (?, ?, 'reader', ?)
      ON CONFLICT(room_id, user_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`, room.id, user.id, maxId);
  const out = { messages: rows, more: !after && rows.length === PAGE };
  if (!after && !before) {
    out.room = { id: room.id, kind: room.kind, name: room.name, classroom_id: room.classroom_id, teacher, owner };
    if (room.kind === 'direct') out.room.name = (await one(db, 'SELECT u.display_name AS n FROM chat_members o JOIN users u ON u.id = o.user_id WHERE o.room_id = ? AND o.user_id <> ?', room.id, user.id))?.n || 'คุยสองคน';
    if (room.kind === 'homeroom') out.room.name = `ห้อง ${room.name}`;
    if (room.kind === 'group') out.members = await all(db, `SELECT u.id, u.display_name, m.role FROM chat_members m JOIN users u ON u.id = m.user_id
      WHERE m.room_id = ? AND m.role <> 'reader' ORDER BY m.role = 'owner' DESC, u.display_name`, room.id);
    if (room.kind === 'homeroom') {
      out.room.teachers = await all(db, 'SELECT u.id, u.display_name FROM classroom_teachers ct JOIN users u ON u.id = ct.user_id WHERE ct.classroom_id = ? ORDER BY u.display_name', room.classroom_id);
      if (!teacher) out.room.note = 'ข้อความของคุณครูประจำชั้นเห็นเท่านั้น ผู้ปกครองคนอื่นไม่เห็น';
      else out.room.note = 'ข้อความที่ส่งตรงนี้ ผู้ปกครองทุกคนในห้องเห็น · กด "ตอบ" ที่ข้อความของผู้ปกครองเพื่อตอบเฉพาะคนนั้น';
    }
  }
  return json(out);
}

export async function send(env, request, user, roomId) {
  const db = env.DB;
  const { room, teacher } = await access(db, user, roomId);
  const b = await readJson(request);
  const body = txt(b.body, 2000);
  need(body, 'พิมพ์ข้อความก่อนส่ง');
  const recent = await one(db, "SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = ? AND created_at >= datetime('now', '-1 minute')", user.id);
  need(recent.n < RATE_PER_MIN, 'ส่งข้อความเร็วเกินไป รอสักครู่', 429);
  let to = null, reply = null;
  if (b.reply_to) {
    const q = await one(db, `SELECT m.id, m.user_id, u.kind FROM chat_messages m JOIN chat_rooms r ON r.id = m.room_id JOIN users u ON u.id = m.user_id
      WHERE m.id = ?3 AND m.room_id = ?4 AND m.deleted_at IS NULL AND ${VIS}`, user.id, STAFF(user) ? 1 : 0, Number(b.reply_to), room.id);
    need(q, 'ไม่พบข้อความที่จะตอบ', 404);
    reply = q.id;
    // ครูตอบข้อความของผู้ปกครอง = ตอบเฉพาะคนนั้นเสมอ (ไม่ให้ข้อความผู้ปกครองหลุดไปให้ผู้ปกครองคนอื่นเห็น)
    if (room.kind === 'homeroom' && q.kind === 'guardian') to = q.user_id;
  }
  if (b.to_user_id != null && room.kind === 'homeroom') {
    need(teacher, 'ผู้ปกครองส่งข้อความถึงครูประจำชั้นได้อย่างเดียว', 403);
    need(!to || to === Number(b.to_user_id), 'ข้อความที่ตอบเป็นของผู้ปกครองอีกคน');
    const term = await currentTerm(db);
    need(await one(db, `SELECT 1 AS x FROM guardians g JOIN enrollments e ON e.student_id = g.student_id AND e.term_id = ? WHERE g.user_id = ? AND e.classroom_id = ?`,
      term.id, Number(b.to_user_id), room.classroom_id), 'ผู้รับไม่ใช่ผู้ปกครองในห้องนี้');
    to = Number(b.to_user_id);
  }
  const id = (await run(db, 'INSERT INTO chat_messages (room_id, user_id, body, to_user_id, reply_to) VALUES (?, ?, ?, ?, ?)', room.id, user.id, body, to, reply)).meta.last_row_id;
  await db.batch([db.prepare("UPDATE chat_rooms SET last_message_at = datetime('now') WHERE id = ?").bind(room.id),
    db.prepare(`INSERT INTO chat_members (room_id, user_id, role, last_read_id) VALUES (?, ?, 'reader', ?)
      ON CONFLICT(room_id, user_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`).bind(room.id, user.id, id)]);
  return json({ ok: true, id });
}

// ลบข้อความของตัวเอง (เหลือว่า "ลบข้อความแล้ว")
export async function removeMessage(env, user, id) {
  const db = env.DB;
  const m = await one(db, 'SELECT id, room_id, user_id, deleted_at FROM chat_messages WHERE id = ?', id);
  need(m && !m.deleted_at, 'ไม่พบข้อความ', 404);
  await access(db, user, m.room_id);
  need(m.user_id === user.id, 'ลบได้เฉพาะข้อความของตัวเอง', 403);
  await run(db, "UPDATE chat_messages SET deleted_at = datetime('now') WHERE id = ?", id);
  await audit(db, user.id, 'chat.delete', 'chat_messages', id);
  return json({ ok: true });
}

// เจ้าของกลุ่ม: เปลี่ยนชื่อ เพิ่ม/เอาสมาชิกออก ปิดกลุ่ม
export async function updateRoom(env, request, user, roomId) {
  const db = env.DB;
  const { room, owner } = await access(db, user, roomId);
  need(room.kind === 'group', 'แก้ได้เฉพาะกลุ่ม');
  need(owner, 'เฉพาะผู้สร้างกลุ่ม', 403);
  const b = await readJson(request);
  const stmts = [];
  if (b.name != null) { const name = txt(b.name, 60); need(name, 'ตั้งชื่อกลุ่ม'); stmts.push(db.prepare('UPDATE chat_rooms SET name = ? WHERE id = ?').bind(name, room.id)); }
  const add = await activeStaff(db, [...new Set((b.add || []).map(Number).filter(Boolean))].slice(0, 200));
  for (const u of add) stmts.push(db.prepare(`INSERT INTO chat_members (room_id, user_id, role) VALUES (?, ?, 'member')
    ON CONFLICT(room_id, user_id) DO UPDATE SET role = CASE WHEN role = 'reader' THEN 'member' ELSE role END`).bind(room.id, u));
  for (const u of [...new Set((b.remove || []).map(Number))].filter((u) => u && u !== user.id)) stmts.push(db.prepare("DELETE FROM chat_members WHERE room_id = ? AND user_id = ? AND role <> 'owner'").bind(room.id, u));
  if (b.archive) stmts.push(db.prepare("UPDATE chat_rooms SET status = 'archived' WHERE id = ?").bind(room.id));
  if (stmts.length) await db.batch(stmts);
  await audit(db, user.id, b.archive ? 'chat.group_archive' : 'chat.group_edit', 'chat_rooms', room.id, undefined, { add: add.length, remove: (b.remove || []).length });
  return json({ ok: true });
}

// ออกจากกลุ่ม (เจ้าของออก = ส่งต่อให้สมาชิกที่อยู่นานที่สุด ถ้าไม่เหลือใครปิดกลุ่ม)
export async function leaveRoom(env, user, roomId) {
  const db = env.DB;
  const { room, owner } = await access(db, user, roomId);
  need(room.kind === 'group', 'ออกได้เฉพาะกลุ่ม');
  await run(db, 'DELETE FROM chat_members WHERE room_id = ? AND user_id = ?', room.id, user.id);
  if (owner) {
    const next = await one(db, "SELECT user_id FROM chat_members WHERE room_id = ? AND role = 'member' ORDER BY joined_at, user_id LIMIT 1", room.id);
    if (next) await run(db, "UPDATE chat_members SET role = 'owner' WHERE room_id = ? AND user_id = ?", room.id, next.user_id);
    else await run(db, "UPDATE chat_rooms SET status = 'archived' WHERE id = ?", room.id);
  }
  await audit(db, user.id, 'chat.group_leave', 'chat_rooms', room.id);
  return json({ ok: true });
}
