// หัวใจครู (ตามเอกสารออกแบบ: คำนวณจากการเช็คแถว เช็คคาบ และการให้ความดี 30 วันล่าสุด ไม่เก็บซ้ำ)
// - ครูดูหัวใจของตัวเอง และส่งกำลังใจเพื่อนครูได้วันละครั้งต่อคน
// - ผู้บริหาร/งานบุคคลดูรายงานทั้งโรงเรียน และปรับน้ำหนักคะแนนได้
import { all, one, run, audit, currentTerm, getSetting, setSetting } from './db.js';
import { hasRole, requireUser, requireRole } from './auth.js';
import { json, need, readJson, todayTH, addDays } from './util.js';
import { cleanHeartBonus } from './extra.js';

// ค่าเริ่มต้นตามระบบเดิม Actions2026: เช็คแถว (ครูประจำชั้น) 20 · เช็คคาบ 40 · ความดี 40
// ส่วนความดีเทียบกับครูทั้งโรงเรียน (n − ต่ำสุด) ÷ (สูงสุด − ต่ำสุด) แบบเดิม หรือเทียบกับเป้าจำนวนครั้งที่โรงเรียนตั้ง
export const HEART_DEFAULT = { w_period: 40, w_line: 20, w_good: 40, good_target: 20, good_mode: 'relative', days: 30 };
// ระดับหัวใจครู (ตามเกณฑ์เดิม 0 / 45 / 65 / 80 / 92) ใช้คำชื่นชม ไม่เปรียบเทียบแข่งขัน
export const HEART_LEVELS = [
  { min: 92, e: '👑', name: 'ครูต้นแบบ' },
  { min: 80, e: '🏵️', name: 'งดงาม' },
  { min: 65, e: '🪔', name: 'ส่องทาง' },
  { min: 45, e: '🌳', name: 'เติบโตมั่นคง' },
  { min: 0, e: '🌱', name: 'เริ่มงอกงาม' },
];
export const levelOf = (score) => (score == null ? null : HEART_LEVELS.find((l) => score >= l.min));
const LEAVE_ACTIVE = "status NOT IN ('rejected', 'cancelled')";
const wd = (d) => { const x = new Date(d + 'T00:00:00Z').getUTCDay(); return x === 0 ? 7 : x; }; // 1 = จันทร์
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

const staffOnly = (user) => { requireUser(user); need(user.kind === 'staff', 'สำหรับครูและบุคลากร', 403); };
const isBoss = (u) => hasRole(u, 'director', 'hr');

async function config(db) {
  const s = { ...HEART_DEFAULT, ...((await getSetting(db, 'heart', {})) || {}) };
  for (const k of ['w_period', 'w_line', 'w_good', 'good_target', 'days']) s[k] = Math.max(0, Number(s[k]) || 0);
  if (!['relative', 'target'].includes(s.good_mode)) s.good_mode = 'relative';
  s.days = Math.min(120, Math.max(7, s.days || 30));
  s.good_target = Math.max(1, s.good_target || 1);
  return s;
}

// ช่วงวัน: ถึงเมื่อวาน (วันนี้ยังสอนไม่ครบ) ย้อนหลังตามที่ตั้ง แต่ไม่ก่อนเปิดภาคเรียน
function windowOf(term, cfg, today = todayTH()) {
  const to = addDays(today, -1) < term.ends_on ? addDays(today, -1) : term.ends_on;
  let from = addDays(to, -(cfg.days - 1));
  if (from < term.starts_on) from = term.starts_on;
  return { from, to };
}

// คำนวณหัวใจของครู (onlyUser = คนเดียว หรือ null = ทุกคน)
async function compute(db, term, cfg, from, to, onlyUser = null) {
  const U = onlyUser ? ' AND u.id = ?' : '';
  const ua = onlyUser ? [onlyUser] : [];
  const [lineRows, hol, tt, sess, subs, leaves, hr, goods, cheers, staff] = await db.batch([
    db.prepare('SELECT classroom_id AS cid, on_date AS d FROM attendance_sessions WHERE slot = 0 AND on_date BETWEEN ? AND ?').bind(from, to),
    db.prepare('SELECT on_date AS d FROM holidays WHERE term_id = ? AND on_date BETWEEN ? AND ?').bind(term.id, from, to),
    db.prepare('SELECT t.id, t.weekday AS w, t.slot, t.classroom_id AS cid, t.teacher_id AS tid, c.label AS room FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id WHERE t.term_id = ? AND t.teacher_id IS NOT NULL').bind(term.id),
    db.prepare('SELECT classroom_id AS cid, on_date AS d, slot FROM attendance_sessions WHERE slot > 0 AND on_date BETWEEN ? AND ?').bind(from, to),
    db.prepare("SELECT timetable_entry_id AS eid, on_date AS d, owner_id AS owner, substitute_id AS sub FROM substitutions WHERE status <> 'cancelled' AND on_date BETWEEN ? AND ?").bind(from, to),
    db.prepare(`SELECT user_id AS uid, starts_on AS a, ends_on AS b, slot_from AS sf, slot_to AS st FROM requests WHERE kind = 'staff_leave' AND ${LEAVE_ACTIVE} AND ends_on >= ? AND starts_on <= ? UNION ALL SELECT p.user_id, r.starts_on, r.ends_on, NULL, NULL FROM requests r JOIN request_people p ON p.request_id = r.id WHERE r.kind = 'travel' AND r.status = 'approved' AND r.ends_on >= ? AND r.starts_on <= ?`).bind(from, to, from, to),
    db.prepare('SELECT ct.user_id AS uid, c.id AS cid, c.label AS room FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE c.term_id = ?').bind(term.id),
    // จำนวนครั้งที่ครูทุกคนให้ความดี "สะสมทั้งหมด" (ระบบเดิม ธ.ค. 2569: ไม่ใช่ 30 วัน) นับเฉพาะที่ครูให้เอง/QR ไม่นับคะแนนอัตโนมัติ
    db.prepare(`SELECT u.id AS uid, (SELECT COUNT(*) FROM good_logs g WHERE g.status = 'ok' AND g.given_by = u.id AND g.source IN ('teacher','qr') AND g.on_date <= ?) AS n
                  FROM users u WHERE u.kind = 'staff' AND u.status = 'active'`).bind(to),
    db.prepare('SELECT to_user AS uid, COUNT(*) AS n FROM teacher_cheers WHERE on_date BETWEEN ? AND ? GROUP BY to_user').bind(from, todayTH()), // กำลังใจนับถึงวันนี้
    db.prepare(`SELECT u.id, u.display_name AS name, sp.staff_code AS code, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS grp FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id
                 WHERE u.kind = 'staff' AND u.status = 'active'${U} ORDER BY (SELECT label FROM subject_groups WHERE code = sp.group_code), sp.staff_code, u.display_name`).bind(...ua),
  ]);
  const H = new Set(hol.results.map((h) => h.d));
  // วันเรียน = วันที่มีการเช็คเข้าแถว (ยกเว้นวันหยุด)
  const D = [...new Set(lineRows.results.map((r) => r.d))].filter((d) => !H.has(d)).sort();
  const lineSet = new Set(lineRows.results.map((r) => `${r.cid}|${r.d}`));
  const sessSet = new Set(sess.results.map((r) => `${r.cid}|${r.d}|${r.slot}`));
  const entryById = new Map(tt.results.map((e) => [e.id, e]));
  const byTeacherDay = new Map(); // tid|w -> entries
  for (const e of tt.results) { const k = `${e.tid}|${e.w}`; if (!byTeacherDay.has(k)) byTeacherDay.set(k, []); byTeacherDay.get(k).push(e); }
  const subAway = new Set(subs.results.map((s) => `${s.eid}|${s.d}`)); // คาบที่มีคนสอนแทน (เจ้าของไม่ต้องเช็ค)
  const subsBy = new Map(); for (const s of subs.results) { if (!subsBy.has(s.sub)) subsBy.set(s.sub, []); subsBy.get(s.sub).push(s); }
  const leavesBy = new Map(); for (const l of leaves.results) { if (!leavesBy.has(l.uid)) leavesBy.set(l.uid, []); leavesBy.get(l.uid).push(l); }
  const onLeave = (uid, d, slot) => (leavesBy.get(uid) || []).some((l) => d >= l.a && d <= l.b && (l.sf == null || slot == null || (slot >= l.sf && slot <= (l.st ?? l.sf))));
  const hrBy = new Map(); for (const h of hr.results) { if (!hrBy.has(h.uid)) hrBy.set(h.uid, []); hrBy.get(h.uid).push(h); }
  const goodBy = new Map(goods.results.map((g) => [g.uid, g.n]));
  const gAll = goods.results.map((g) => g.n);
  const gmin = gAll.length ? Math.min(...gAll) : 0, gmax = gAll.length ? Math.max(...gAll) : 0;
  const goodRatio = (n) => (cfg.good_mode === 'target' ? Math.min(1, n / cfg.good_target) : gmax > gmin ? (n - gmin) / (gmax - gmin) : gmax > 0 ? 1 : 0);
  const cheerBy = new Map(cheers.results.map((g) => [g.uid, g.n]));
  const cleanBy = await cleanHeartBonus(db, addDays(to, -29), to).catch(() => new Map());

  const rows = staff.results.map((u) => {
    let pE = 0, pC = 0, lE = 0, lC = 0;
    const missed = [];
    for (const d of D) {
      for (const e of byTeacherDay.get(`${u.id}|${wd(d)}`) || []) {
        if (subAway.has(`${e.id}|${d}`) || onLeave(u.id, d, e.slot)) continue;
        pE++;
        if (sessSet.has(`${e.cid}|${d}|${e.slot}`)) pC++; else missed.push({ d, slot: e.slot, room: e.room, kind: 'period' });
      }
      for (const s of (subsBy.get(u.id) || []).filter((s) => s.d === d)) {
        const e = entryById.get(s.eid);
        if (!e) continue;
        pE++;
        if (sessSet.has(`${e.cid}|${d}|${e.slot}`)) pC++; else missed.push({ d, slot: e.slot, room: e.room, kind: 'sub' });
      }
      for (const h of hrBy.get(u.id) || []) {
        if (onLeave(u.id, d, null)) continue;
        lE++;
        if (lineSet.has(`${h.cid}|${d}`)) lC++; else missed.push({ d, slot: 0, room: h.room, kind: 'line' });
      }
    }
    const good = goodBy.get(u.id) || 0;
    const parts = [
      [cfg.w_period, pE ? pC / pE : null],
      [cfg.w_line, lE ? lC / lE : null],
      [cfg.w_good, pE || lE ? goodRatio(good) : null], // ไม่มีงานสอนหรือห้องประจำชั้น ไม่คิดส่วนนี้
    ].filter(([w, r]) => w > 0 && r != null);
    const wSum = parts.reduce((a, [w]) => a + w, 0);
    const cleanBonus = cleanBy.get(u.id) || 0; // โบนัสห้องสะอาดของครูที่ปรึกษา สูงสุด +5
    const score = wSum ? Math.min(100, Math.round((parts.reduce((a, [w, r]) => a + w * r, 0) / wSum) * 100) + cleanBonus) : null;
    const lv = levelOf(score);
    return {
      id: u.id, name: u.name, code: u.code, group: u.grp, score, level: lv && { e: lv.e, name: lv.name },
      good_pct: pE || lE ? Math.round(goodRatio(good) * 100) : null,
      period: { done: pC, due: pE, pct: pct(pC, pE) }, line: { done: lC, due: lE, pct: pct(lC, lE) },
      good, cheers: cheerBy.get(u.id) || 0, clean_bonus: cleanBonus,
      missed: missed.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.slot - b.slot)),
    };
  });
  return { days: D.length, rows, gmin, gmax };
}

// หัวใจของฉัน (ผู้บริหาร/งานบุคคลดูของครูคนอื่นได้ด้วย ?user_id=)
export async function myHeart(env, url, user) {
  staffOnly(user);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null });
  const want = Number(url.searchParams.get('user_id')) || user.id;
  need(want === user.id || isBoss(user), 'ไม่มีสิทธิ์ดูหัวใจของครูคนอื่น', 403);
  const cfg = await config(db);
  const { from, to } = windowOf(term, cfg);
  const [res, recv, sentToday, people] = await Promise.all([
    to < from ? { days: 0, rows: [] } : compute(db, term, cfg, from, to, want),
    all(db, `SELECT c.id, c.message, c.on_date, c.created_at, u.display_name AS from_name FROM teacher_cheers c JOIN users u ON u.id = c.from_user
              WHERE c.to_user = ? ORDER BY c.id DESC LIMIT 30`, want),
    all(db, 'SELECT to_user FROM teacher_cheers WHERE from_user = ? AND on_date = ?', user.id, todayTH()),
    want === user.id
      ? all(db, `SELECT u.id, u.display_name AS name, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS grp FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id
                  WHERE u.kind = 'staff' AND u.status = 'active' AND u.id <> ? ORDER BY (SELECT label FROM subject_groups WHERE code = sp.group_code), u.display_name`, user.id)
      : [],
  ]);
  // เปิดดูหัวใจของตัวเองแล้ว ถือว่าอ่านแจ้งเตือนกำลังใจแล้ว
  if (want === user.id) await run(db, "UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND kind = 'heart' AND read_at IS NULL", user.id);
  const me = res.rows[0] || null;
  if (me) me.missed = me.missed.slice(0, 20);
  const sent = new Set(sentToday.map((r) => r.to_user));
  return json({ term, from, to, days: res.days, cfg, levels: HEART_LEVELS, gmin: res.gmin, gmax: res.gmax, heart: me, cheers: recv, people: people.map((p) => ({ ...p, cheered: sent.has(p.id) })), can_report: isBoss(user) });
}

// ความดีทั้งโรงเรียน และครูต้นแบบ 20 ท่าน (ครูทุกคนดูได้ แสดงชื่อและระดับ ไม่แสดงคะแนน ไม่จัดอันดับ)
export async function heartSchool(env, url, user) {
  staffOnly(user);
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null });
  const cfg = await config(db);
  const { from, to } = windowOf(term, cfg);
  const [res, total, byGroup, photos] = await Promise.all([
    to < from ? { days: 0, rows: [] } : compute(db, term, cfg, from, to),
    one(db, `SELECT COUNT(*) AS n, COUNT(DISTINCT given_by) AS teachers, COUNT(DISTINCT student_id) AS students, COALESCE(SUM(CASE WHEN points > 0 THEN points ELSE 0 END), 0) AS points
               FROM good_logs WHERE status = 'ok' AND given_by IS NOT NULL AND on_date BETWEEN ? AND ?`, from, to),
    all(db, `SELECT COALESCE((SELECT label FROM subject_groups WHERE code = sp.group_code), 'อื่น ๆ') AS grp, COUNT(*) AS n, COUNT(DISTINCT g.given_by) AS teachers
               FROM good_logs g JOIN users u ON u.id = g.given_by LEFT JOIN staff_profiles sp ON sp.user_id = u.id
              WHERE g.status = 'ok' AND g.on_date BETWEEN ? AND ? GROUP BY 1 ORDER BY n DESC`, from, to),
    all(db, "SELECT user_id AS id, photo_url FROM staff_profiles WHERE photo_url IS NOT NULL AND photo_url <> ''").catch(() => []),
  ]);
  const ph = new Map(photos.map((p) => [p.id, p.photo_url]));
  // ครูต้นแบบ: 20 ท่านที่หัวใจสูงสุด เรียงตามกลุ่มสาระและชื่อ (ไม่เรียงตามคะแนน กันการแข่งขัน)
  const models = res.rows.filter((r) => r.score != null && r.score >= 45).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'th')).slice(0, 20)
    .map((r) => ({ id: r.id, name: r.name, group: r.group, level: r.level, photo_url: ph.get(r.id) || null }))
    .sort((a, b) => String(a.group || '').localeCompare(String(b.group || ''), 'th') || a.name.localeCompare(b.name, 'th'));
  const levels = HEART_LEVELS.map((l) => ({ ...l, n: res.rows.filter((r) => r.level && r.level.e === l.e).length }));
  return json({ term, from, to, days: res.days, cfg, total, groups: byGroup, models, levels });
}

// รายงานหัวใจครูทั้งโรงเรียน
export async function heartReport(env, url, user) {
  requireRole(user, 'director', 'hr');
  const db = env.DB;
  const term = await currentTerm(db);
  if (!term) return json({ term: null, rows: [] });
  const cfg = await config(db);
  const { from, to } = windowOf(term, cfg);
  const res = to < from ? { days: 0, rows: [] } : await compute(db, term, cfg, from, to);
  return json({ term, from, to, days: res.days, cfg, rows: res.rows.map(({ missed, ...r }) => ({ ...r, missed: missed.length })) });
}

// ส่งกำลังใจ (วันละครั้งต่อเพื่อนหนึ่งคน)
export async function sendCheer(env, request, user) {
  staffOnly(user);
  const db = env.DB;
  const { to_user, message } = await readJson(request);
  const to = Number(to_user);
  need(to && to !== user.id, 'เลือกเพื่อนครูที่จะส่งกำลังใจ');
  const msg = String(message || '').trim().slice(0, 120) || null;
  const target = await one(db, "SELECT id, display_name FROM users WHERE id = ? AND kind = 'staff' AND status = 'active'", to);
  need(target, 'ไม่พบเพื่อนครูคนนี้', 404);
  const today = todayTH();
  const r = await run(db, 'INSERT INTO teacher_cheers (from_user, to_user, message, on_date) VALUES (?, ?, ?, ?) ON CONFLICT(from_user, to_user, on_date) DO NOTHING', user.id, to, msg, today);
  need(r.meta?.changes, `วันนี้ส่งกำลังใจให้ ${target.display_name} แล้ว พรุ่งนี้ส่งได้อีก`, 409);
  await run(db, 'INSERT INTO notifications (user_id, kind, title, body, entity, from_user) VALUES (?, ?, ?, ?, ?, ?)',
    to, 'heart', `${user.display_name} ส่งกำลังใจให้คุณ ❤`, msg, 'heart', user.id);
  return json({ ok: true });
}

// ปรับน้ำหนักคะแนน
export async function putHeartSettings(env, request, user) {
  requireRole(user, 'director');
  const db = env.DB;
  const b = await readJson(request);
  const s = {};
  for (const k of ['w_period', 'w_line', 'w_good']) { const v = Number(b[k]); need(Number.isFinite(v) && v >= 0 && v <= 100, 'น้ำหนักต้องอยู่ระหว่าง 0–100'); s[k] = Math.round(v); }
  need(s.w_period + s.w_line + s.w_good > 0, 'ต้องมีน้ำหนักอย่างน้อยหนึ่งส่วน');
  const gt = Number(b.good_target ?? 20); need(Number.isInteger(gt) && gt >= 1 && gt <= 500, 'เป้าการให้ความดีต้องเป็น 1–500 ครั้ง');
  const mode = b.good_mode === 'target' ? 'target' : 'relative';
  const days = Number(b.days); need(Number.isInteger(days) && days >= 7 && days <= 120, 'ช่วงวันต้องเป็น 7–120 วัน');
  await setSetting(db, 'heart', { ...s, good_target: gt, good_mode: mode, days }, user.id);
  return json({ ok: true });
}
