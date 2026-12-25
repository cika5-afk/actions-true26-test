// เว็บไซต์โรงเรียน (แทนเว็บ Blogger เดิม) — ทำตามขั้นตอนระบบเดิม
// ลงข่าวแล้วเลือกขึ้นเว็บ → รอตรวจ → เจ้าหน้าที่เว็บไซต์อนุมัติ (ขึ้นเว็บ) หรือส่งกลับพร้อมเหตุผล → แจ้งผู้ลงข่าว
// หน้าเว็บแสดงฉบับที่อนุมัติ (web_title/web_body ไม่ว่าง = อยู่บนเว็บ): แก้ข่าวทีหลัง บนเว็บยังเป็นฉบับเดิมจนกว่าจะอนุมัติใหม่
// เจ้าหน้าที่เว็บไซต์ลงข่าวเอง = ขึ้นเว็บทันที
import { all, one, run, audit } from './db.js';
import { hasRole, requireUser, requireRole } from './auth.js';
import { json, need, readJson, todayTH } from './util.js';

const WEB = (u) => hasRole(u, 'web');
const ON_WEB = (aud) => aud === 'public' || aud === 'both';
const notify = (db, userIds, title, body, newsId, from) =>
  userIds.length
    ? db.batch([...new Set(userIds)].map((u) => db.prepare("INSERT INTO notifications (user_id, kind, title, body, entity, entity_id, from_user) VALUES (?, 'news', ?, ?, 'news', ?, ?)").bind(u, title, body || null, String(newsId), from ?? null)))
    : null;
const webStaff = async (db) =>
  (await all(db, "SELECT DISTINCT r.user_id FROM user_roles r JOIN users u ON u.id = r.user_id WHERE u.status = 'active' AND r.role_key = 'web'")).map((r) => r.user_id);

// เรียกหลังบันทึก/แก้ข่าว: ตั้งสถานะเว็บตามผู้อ่านที่เลือก แล้วแจ้งเจ้าหน้าที่เว็บไซต์ถ้ารอตรวจ
// คืนข้อความสั้น ๆ บอกผู้ลงข่าว
export async function syncWeb(db, user, id, { changed = true } = {}) {
  const n = await one(db, 'SELECT id, title, body, audience, recipients_only, web_status, web_title, created_by FROM news WHERE id = ?', id);
  if (!ON_WEB(n.audience) || n.recipients_only) {
    if (n.web_status) {
      await run(db, 'UPDATE news SET web_status = NULL, web_note = NULL, web_title = NULL, web_body = NULL, web_at = NULL, web_by = NULL WHERE id = ?', id);
      return n.web_status === 'approved' ? 'เอาออกจากเว็บไซต์แล้ว' : '';
    }
    return '';
  }
  if (WEB(user)) {
    await run(db, "UPDATE news SET web_status = 'approved', web_note = NULL, web_title = title, web_body = body, web_at = datetime('now'), web_by = ? WHERE id = ?", user.id, id);
    return 'ขึ้นเว็บไซต์แล้ว';
  }
  if (n.web_status === 'approved' && !changed) return '';
  await run(db, "UPDATE news SET web_status = 'pending', web_note = NULL WHERE id = ?", id);
  if (n.web_status !== 'pending') {
    const to = (await webStaff(db)).filter((u) => u !== user.id);
    await notify(db, to, `ข่าวรอตรวจขึ้นเว็บไซต์: ${n.title}`, null, id, user.id);
  }
  // ฉบับที่เคยอนุมัติ (web_title) ยังแสดงบนเว็บต่อไปจนกว่าจะอนุมัติฉบับแก้
  return n.web_title != null ? 'แก้ไขแล้ว รอเจ้าหน้าที่เว็บไซต์ตรวจอีกครั้ง (บนเว็บยังเป็นฉบับเดิม)' : 'รอเจ้าหน้าที่เว็บไซต์ตรวจก่อนขึ้นเว็บ';
}

// แก้ข่าว: ผู้ลงข่าวเอง หรือผู้บริหาร (หนังสือลับเปลี่ยนเป็นข่าวทั่วไปไม่ได้)
export async function editNews(env, request, user, id) {
  requireUser(user);
  const db = env.DB;
  const n = await one(db, "SELECT * FROM news WHERE id = ? AND status = 'published'", id);
  need(n, 'ไม่พบข่าว', 404);
  need(n.created_by === user.id || hasRole(user, 'director'), 'แก้ได้เฉพาะผู้ลงข่าวหรือผู้บริหาร', 403);
  const b = await readJson(request);
  const title = b.title !== undefined ? String(b.title).trim().slice(0, 200) : n.title;
  need(title, 'กรอกหัวข้อ');
  const body = b.body !== undefined ? (b.body ? String(b.body).slice(0, 20000) : null) : n.body;
  let audience = ['staff', 'public', 'both'].includes(b.audience) ? b.audience : n.audience;
  if (n.recipients_only) audience = 'staff';
  const category = b.category ? String(b.category).slice(0, 60) : n.category;
  const pinned = b.pinned !== undefined ? (b.pinned ? 1 : 0) : n.pinned;
  await run(db, "UPDATE news SET title = ?, body = ?, category = ?, audience = ?, pinned = ?, doc_no = ?, doc_date = ?, updated_at = datetime('now') WHERE id = ?",
    title, body, category, audience, pinned, b.doc_no !== undefined ? b.doc_no || null : n.doc_no, b.doc_date !== undefined ? b.doc_date || null : n.doc_date, id);
  const changed = title !== (n.web_title ?? n.title) || (body || '') !== ((n.web_status === 'approved' ? n.web_body : n.body) || '') || n.web_status !== 'approved';
  const web = await syncWeb(db, user, id, { changed });
  await audit(db, user.id, 'news.edit', 'news', id, { title: n.title, audience: n.audience }, { title, audience });
  return json({ ok: true, web });
}

// ลบข่าว (เก็บเข้าคลัง): ผู้ลงข่าวหรือผู้บริหาร — หายจากในแอปและจากเว็บ
export async function archiveNews(env, user, id) {
  requireUser(user);
  const db = env.DB;
  const n = await one(db, "SELECT id, created_by FROM news WHERE id = ? AND status = 'published'", id);
  need(n, 'ไม่พบข่าว', 404);
  need(n.created_by === user.id || hasRole(user, 'director'), 'ลบได้เฉพาะผู้ลงข่าวหรือผู้บริหาร', 403);
  await run(db, "UPDATE news SET status = 'archived', web_status = NULL, web_title = NULL, web_body = NULL, updated_at = datetime('now') WHERE id = ?", id);
  await audit(db, user.id, 'news.archive', 'news', id);
  return json({ ok: true });
}

// เจ้าหน้าที่เว็บไซต์: รายการรอตรวจ / ขึ้นเว็บแล้ว / ส่งกลับ
export async function webQueue(env, user) {
  requireRole(user, 'web', 'director');
  const cols = `n.id, n.category, n.title, n.body, n.audience, n.web_status, n.web_note, n.web_title, n.web_at, n.web_views, n.pinned, n.created_at, n.updated_at, u.display_name AS author, w.display_name AS web_by_name`;
  const from = "FROM news n LEFT JOIN users u ON u.id = n.created_by LEFT JOIN users w ON w.id = n.web_by WHERE n.status = 'published'";
  const [pending, approved, returned] = await Promise.all([
    all(env.DB, `SELECT ${cols} ${from} AND n.web_status = 'pending' ORDER BY n.id`),
    all(env.DB, `SELECT ${cols} ${from} AND n.web_status = 'approved' ORDER BY n.pinned DESC, n.web_at DESC LIMIT 100`),
    all(env.DB, `SELECT ${cols} ${from} AND n.web_status = 'returned' ORDER BY n.id DESC LIMIT 50`),
  ]);
  return json({ can_decide: WEB(user), pending, approved, returned });
}

// อนุมัติขึ้นเว็บ / ส่งกลับ (ต้องมีเหตุผล) — ส่งกลับข่าวที่ขึ้นเว็บแล้ว = เอาออกจากเว็บ
export async function webDecide(env, request, user, id) {
  requireRole(user, 'web');
  const db = env.DB;
  const b = await readJson(request);
  const n = await one(db, "SELECT * FROM news WHERE id = ? AND status = 'published'", id);
  need(n, 'ไม่พบข่าว', 404);
  need(n.web_status, 'ข่าวนี้ไม่ได้ส่งขึ้นเว็บไซต์', 409);
  let msg;
  if (b.action === 'approve') {
    need(n.web_status !== 'returned', 'ข่าวที่ส่งกลับแล้ว ต้องให้ผู้ลงข่าวแก้แล้วส่งใหม่', 409);
    await run(db, "UPDATE news SET web_status = 'approved', web_note = NULL, web_title = title, web_body = body, web_at = datetime('now'), web_by = ? WHERE id = ?", user.id, id);
    msg = 'ขึ้นเว็บไซต์แล้ว';
    if (n.created_by && n.created_by !== user.id) await notify(db, [n.created_by], `ข่าวขึ้นเว็บไซต์แล้ว: ${n.title}`, 'เจ้าหน้าที่เว็บไซต์อนุมัติข่าวของท่านขึ้นเว็บไซต์โรงเรียนแล้ว', id, user.id);
  } else if (b.action === 'return') {
    const reason = String(b.reason || '').trim().slice(0, 300);
    need(reason, 'กรอกเหตุผลที่ส่งกลับ');
    await run(db, "UPDATE news SET web_status = 'returned', web_note = ?, web_title = NULL, web_body = NULL, web_at = NULL, web_by = ? WHERE id = ?", reason, user.id, id);
    msg = n.web_status === 'approved' ? 'เอาออกจากเว็บไซต์และส่งกลับให้ผู้ลงข่าวแล้ว' : 'ส่งกลับให้ผู้ลงข่าวแก้ไขแล้ว';
    if (n.created_by && n.created_by !== user.id) await notify(db, [n.created_by], `ข่าวถูกส่งกลับ: ${n.title}`, `เหตุผล: ${reason} แก้ไขแล้วบันทึกอีกครั้งเพื่อส่งตรวจใหม่`, id, user.id);
  } else need(false, 'เลือกอนุมัติหรือส่งกลับ');
  await audit(db, user.id, `news.web_${b.action}`, 'news', id, { web_status: n.web_status }, { reason: b.reason || null });
  return json({ ok: true, message: msg });
}

// ---------- ภาพรวมหน้าเว็บในแอป (ผู้เข้าชม ข้อความติดต่อ) — เนื้อหาเว็บแก้บนหน้าเว็บจริงด้วยปุ่มดินสอ (sitecms.js) ----------
const addDaysISO = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export async function getWebsite(env, user) {
  requireRole(user, 'web', 'director');
  const db = env.DB;
  const [visits, msgs] = await Promise.all([
    one(db, "SELECT COALESCE(SUM(count), 0) AS total, COALESCE(SUM(CASE WHEN on_date = ? THEN count END), 0) AS today, COALESCE(SUM(CASE WHEN on_date >= ? THEN count END), 0) AS d30 FROM site_visits", todayTH(), addDaysISO(todayTH(), -29)),
    all(db, "SELECT id, sender_name, sender_contact, body, status, created_at FROM site_messages WHERE status <> 'closed' ORDER BY id DESC LIMIT 100"),
  ]);
  return json({ visits, messages: msgs, can_edit: WEB(user) });
}

// ข้อความติดต่อจากหน้าเว็บ: อ่านแล้ว / ปิดเรื่อง
export async function setMessage(env, request, user, id) {
  requireRole(user, 'web');
  const st = (await readJson(request)).status;
  need(['read', 'closed'].includes(st), 'สถานะไม่ถูกต้อง');
  const r = await run(env.DB, 'UPDATE site_messages SET status = ? WHERE id = ?', st, id);
  need(r.meta.changes, 'ไม่พบข้อความ', 404);
  return json({ ok: true });
}
