// ธนาคารความดี (ตามระบบเดิม Actions2026):
// คะแนนสุทธิ = ความดีทั่วไป (รายการที่ครูให้/หัก) + คะแนนเข้าแถว + คะแนนมาเรียน (คำนวณจากการเช็คชื่อ ไม่สร้างแถวซ้ำ)
// ระดับเข็ม Beginner → Bronze → Silver → Gold → Diamond
import { all, one, currentTerm, getSetting } from './db.js';
import { hasRole, requireUser } from './auth.js';
import { json, need, isDate, todayTH } from './util.js';
import { ensureUpgrades } from './extra.js';

// คะแนนจากการเช็คชื่อ (รหัสสถานะ → คะแนน) line = เข้าแถว, att = คาบเรียน
export const ATTEND_POINTS = {
  1: { line: 3, att: 1 },   // มา
  6: { line: 4, att: 2 },   // ยอดเยี่ยม
  2: { line: -3, att: -2 }, // ขาด
  3: { line: -2, att: -1 }, // สาย
  7: { line: -1, att: -1 }, // กักแถว
  4: { line: 0, att: 0 },   // ลากิจ (ไม่คิดคะแนน)
  5: { line: 0, att: 0 },   // ป่วย (ไม่คิดคะแนน)
};
export const LEVELS = [
  { k: 'beginner', name: 'Beginner', th: 'ก้าวแรก', min: 0, desc: 'ทุกคนเริ่มต้นที่นี่ ทุกความดีเล็ก ๆ คือก้าวแรกที่มีค่า' },
  { k: 'bronze', name: 'Bronze', th: 'เริ่มสะสม', min: 50, desc: 'เริ่มสะสมความดีได้อย่างต่อเนื่อง' },
  { k: 'silver', name: 'Silver', th: 'สม่ำเสมอ', min: 251, desc: 'ทำความดีสม่ำเสมอจนกลายเป็นนิสัย' },
  { k: 'gold', name: 'Gold', th: 'เป็นแบบอย่าง', min: 801, desc: 'เป็นแบบอย่างที่ดีให้เพื่อนและคนรอบข้าง' },
  { k: 'diamond', name: 'Diamond', th: 'ต้นแบบความดี', min: 1501, desc: 'ต้นแบบความดีที่เปล่งประกายของโรงเรียน' },
];
const STAFF = (u) => u && u.kind === 'staff';

async function config(db) {
  const s = (await getSetting(db, 'goodness', null)) || {};
  return { points: { ...ATTEND_POINTS, ...(s.attend_points || {}) }, levels: s.levels || LEVELS, attend: s.attend !== false };
}

// คะแนนแยกส่วนของนักเรียนกลุ่มหนึ่ง (sub = SQL ที่คืน student_id)
export async function breakdown(db, term, sub, args) {
  const cfg = await config(db);
  const out = new Map();
  const get = (id) => { if (!out.has(id)) out.set(id, { gen: 0, line: 0, att: 0, bad: 0, n: 0 }); return out.get(id); };
  const gl = await all(
    db,
    `SELECT student_id, SUM(CASE WHEN points > 0 THEN points ELSE 0 END) AS p, SUM(CASE WHEN points < 0 THEN points ELSE 0 END) AS m, COUNT(*) AS n
       FROM good_logs WHERE term_id = ? AND status = 'ok' AND student_id IN (${sub}) GROUP BY student_id`,
    term.id, ...args,
  );
  for (const r of gl) { const b = get(r.student_id); b.gen += r.p; b.bad += r.m; b.n += r.n; }
  if (cfg.attend) {
    const am = await all(
      db,
      `SELECT m.student_id, CASE WHEN a.slot = 0 THEN 1 ELSE 0 END AS line, m.code, COUNT(*) AS n
         FROM attendance_marks m JOIN attendance_sessions a ON a.id = m.session_id
        WHERE a.on_date BETWEEN ? AND ? AND m.student_id IN (${sub})
        GROUP BY m.student_id, line, m.code`,
      term.starts_on, term.ends_on, ...args,
    );
    for (const r of am) {
      const p = (cfg.points[r.code] || { line: 0, att: 0 })[r.line ? 'line' : 'att'] * r.n;
      const b = get(r.student_id);
      if (p >= 0) b[r.line ? 'line' : 'att'] += p; else b.bad += p;
    }
  }
  for (const b of out.values()) b.net = b.gen + b.line + b.att + b.bad;
  return out;
}

// กระดานให้คะแนน: นักเรียนในห้อง (classroom_id) หรือค้นหาทุกห้อง (q) พร้อมคะแนนแยกส่วน
export async function board(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null, students: [] });
  const cid = Number(url.searchParams.get('classroom_id')) || 0;
  const q = String(url.searchParams.get('q') || '').trim();
  let students;
  if (q) {
    const like = `%${q.replace(/\s+/g, '%')}%`;
    students = await all(
      db,
      `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, s.nickname, s.photo_url, e.number, c.id AS classroom_id, c.label AS classroom
         FROM enrollments e JOIN students s ON s.id = e.student_id JOIN classrooms c ON c.id = e.classroom_id LEFT JOIN grade_levels gl ON gl.code = c.grade_code
        WHERE e.term_id = ? AND s.status = 'active'
          AND (s.student_code LIKE ? OR (s.first_name || ' ' || s.last_name) LIKE ? OR IFNULL(s.nickname, '') LIKE ? OR c.label LIKE ?)
        ORDER BY gl.sort_order, c.room_no, e.number LIMIT 80`,
      term.id, like, like, like, like,
    );
  } else {
    need(cid, 'เลือกห้อง');
    students = await all(
      db,
      `SELECT s.id, s.student_code, s.prefix, s.first_name, s.last_name, s.nickname, s.photo_url, e.number, c.id AS classroom_id, c.label AS classroom
         FROM enrollments e JOIN students s ON s.id = e.student_id JOIN classrooms c ON c.id = e.classroom_id
        WHERE e.classroom_id = ? AND s.status = 'active' ORDER BY e.number IS NULL, e.number, s.student_code`,
      cid,
    );
  }
  const ids = students.map((s) => s.id);
  const bk = ids.length
    ? q
      ? await breakdown(db, term, ids.map(() => '?').join(','), ids)
      : await breakdown(db, term, 'SELECT student_id FROM enrollments WHERE classroom_id = ?', [cid])
    : new Map();
  const cfg = await config(db);
  return json({
    term,
    levels: cfg.levels,
    attend: cfg.attend,
    points: cfg.points,
    students: students.map((s) => ({ ...s, ...(bk.get(s.id) || { gen: 0, line: 0, att: 0, bad: 0, n: 0, net: 0 }) })),
  });
}

// ประวัติการให้คะแนนของฉัน (ผู้บริหาร/ผู้อนุมัติ ดูทั้งโรงเรียนได้ด้วย ?all=1)
export async function history(env, url, user) {
  requireUser(user);
  need(STAFF(user), 'เฉพาะครูและบุคลากร', 403);
  const db = env.DB;
  await ensureUpgrades(db);
  const term = await currentTerm(db);
  if (!term) return json({ rows: [] });
  const to = url.searchParams.get('to') || todayTH();
  const from = url.searchParams.get('from') || to;
  need(isDate(from) && isDate(to), 'วันที่ไม่ถูกต้อง');
  const kind = url.searchParams.get('kind');
  const everyone = url.searchParams.get('all') === '1' && hasRole(user, 'director', 'goodness_approver');
  const rows = await all(
    db,
    `SELECT g.id, g.label, g.points, g.note, g.on_date, g.status, g.created_at, g.given_by, g.item_id, i.icon, g.orig_points, g.zero_note,
            s.id AS student_id, s.prefix, s.first_name, s.last_name, e.number, c.label AS classroom, u.display_name AS giver
       FROM good_logs g JOIN students s ON s.id = g.student_id
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.term_id = g.term_id
       LEFT JOIN classrooms c ON c.id = e.classroom_id
       LEFT JOIN good_items i ON i.id = g.item_id
       LEFT JOIN users u ON u.id = g.given_by
      WHERE g.term_id = ? AND g.on_date BETWEEN ? AND ? AND g.status <> 'void'
        ${everyone ? '' : 'AND g.given_by = ?'} ${kind === 'P' ? 'AND COALESCE(g.orig_points, g.points) > 0' : kind === 'N' ? 'AND COALESCE(g.orig_points, g.points) < 0' : ''}
      ORDER BY g.on_date DESC, g.id DESC LIMIT 1000`,
    term.id, from, to, ...(everyone ? [] : [user.id]),
  );
  const cut = new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 19).replace('T', ' ');
  const boss = hasRole(user, 'director', 'goodness_approver');
  return json({ rows: rows.map((r) => ({ ...r, can_void: boss || (r.given_by === user.id && r.created_at >= cut), can_zero: boss })) });
}

// รายการที่ครูคนนี้ใช้บ่อย (ใช้ทำแถบ "ใช้บ่อย")
export async function frequent(env, user) {
  requireUser(user);
  const rows = await all(
    env.DB,
    `SELECT item_id, COUNT(*) AS n FROM (SELECT item_id FROM good_logs WHERE given_by = ? AND item_id IS NOT NULL ORDER BY id DESC LIMIT 500)
      GROUP BY item_id ORDER BY n DESC LIMIT 8`,
    user.id,
  );
  return json({ items: rows.map((r) => r.item_id) });
}

export const voidWindowOk = async (db, user, id) => {
  if (hasRole(user, 'director', 'goodness_approver')) return true;
  const g = await one(db, "SELECT 1 FROM good_logs WHERE id = ? AND created_at >= datetime('now', '-7 days')", id);
  return !!g;
};
