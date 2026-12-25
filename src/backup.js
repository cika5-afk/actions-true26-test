// สำรองและย้ายออก (ตามเอกสารออกแบบ: "สำรองฐานข้อมูลทุกคืนลง R2 ของโรงเรียนเอง" และ "ปุ่มส่งออกข้อมูลทั้งโรงเรียนเป็นไฟล์ชีต")
// - สำรองทุกคืน: ทุกตาราง (ยกเว้นเซสชันและการลองเข้าระบบ) เป็นไฟล์ NDJSON บีบอัด gzip ลง R2 (binding BACKUP) อ่านทีละหน้า ไม่กินหน่วยความจำ
//   แปลงกลับเป็น SQL ด้วย scripts/backup-to-sql.mjs แล้ว wrangler d1 execute --file ได้
// - ส่งออก: ไฟล์ .xlsx หนึ่งแท็บต่อหนึ่งตาราง ตัดรหัสผ่าน (ค่าแฮช) โทเคน และกุญแจลับออก ตารางใหญ่ส่งออกเป็น CSV แยก
import { all, one, audit, getSetting, setSetting, schemaVersion } from './db.js';
import { requireRole } from './auth.js';
import { json, need, mapLimit } from './util.js';
import { buildXlsx } from './xlsx.js';

const PAGE = 2000;
// att_counts* เป็นยอดที่คำนวณจากการเช็คชื่อ ไม่สำรอง: กู้คืนแล้วระบบนับใหม่เองคืนถัดไป (กันนับซ้ำจากทริกเกอร์ตอนกู้)
const BACKUP_SKIP = new Set(['sessions', 'login_attempts', 'att_counts', 'att_counts_meta']);
const EXPORT_SKIP = new Set([...BACKUP_SKIP, 'invites', 'applied_ops', 'error_log']);
const EXPORT_DROP = { auth_identities: ['secret'], addons: ['secret_enc'] };
const XLSX_MAX_ROWS = 100000; // เกินนี้ส่งออกเป็น CSV แยกตาราง
const PART = 8 * 1024 * 1024; // ส่วนละ 8 MB (R2 ต้องการอย่างน้อย 5 MB ยกเว้นส่วนสุดท้าย)

const TH = {
  students: 'นักเรียน', users: 'ผู้ใช้', staff_profiles: 'ข้อมูลบุคลากร', guardians: 'ผู้ปกครอง', classrooms: 'ห้องเรียน', enrollments: 'นักเรียนในห้อง',
  classroom_teachers: 'ครูประจำชั้น', academic_terms: 'ภาคเรียน', timetable_entries: 'ตารางสอน', subjects: 'รายวิชา', attendance_marks: 'เช็คชื่อ',
  attendance_sessions: 'รอบเช็คชื่อ', good_logs: 'บันทึกความดี', gate_logs: 'สาย/กักแถว', requests: 'คำร้อง ใบลา คำสั่ง', request_steps: 'ขั้นอนุมัติคำร้อง', request_people: 'ผู้มีชื่อในคำสั่ง', substitutions: 'สอนแทน',
  discipline_cases: 'เคสวินัย', clubs: 'ชุมนุม', club_members: 'สมาชิกชุมนุม', news: 'ข่าว', courses: 'รายวิชาที่สอน',
  scores: 'คะแนน', course_results: 'ผลการเรียน', waste_tx: 'ธนาคารขยะ', waste_tx_items: 'รายการขยะ', chat_messages: 'ข้อความแชท', audit_log: 'บันทึกการแก้ไข', settings: 'ตั้งค่า',
};

const tableNames = async (db) => (await all(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'd1\\_%' ESCAPE '\\' ORDER BY name")).map((r) => r.name);
const columns = async (db, t) => (await all(db, `PRAGMA table_info("${t}")`)).map((c) => c.name);
const count = async (db, t) => (await one(db, `SELECT COUNT(*) AS n FROM "${t}"`)).n;

// อ่านทีละหน้าตาม rowid
const pageSql = (t, cols) => `SELECT rowid AS __r, ${cols.map((c) => `"${c}"`).join(', ')} FROM "${t}" WHERE rowid > ? ORDER BY rowid LIMIT ${PAGE}`;
// คอลัมน์ของทุกตารางในรอบเดียว (D1 ไม่ให้ใช้ pragma_table_info แบบตาราง จึงส่ง PRAGMA หลายคำสั่งเป็นชุดเดียว)
const allColumns = async (db, names) => {
  const m = new Map();
  try {
    const res = await db.batch(names.map((t) => db.prepare(`PRAGMA table_info("${t}")`)));
    names.forEach((t, i) => m.set(t, (res[i]?.results || []).map((c) => c.name)));
  } catch {}
  for (const t of names) if (!m.get(t)?.length) m.set(t, await columns(db, t)); // ชุดคำสั่งใช้ไม่ได้ อ่านทีละตาราง
  return m;
};

async function* pages(db, t, cols, after = -9e15) {
  let last = after;
  for (;;) {
    const rows = await all(db, pageSql(t, cols), last);
    if (!rows.length) return;
    last = rows[rows.length - 1].__r;
    yield rows.map((r) => cols.map((c) => r[c]));
    if (rows.length < PAGE) return;
  }
}

// ตั้งค่าที่มีกุญแจลับ: ตัดช่องที่ลงท้าย _enc หรือมีคำว่า secret ออกก่อนส่งออก
const cleanSetting = (v) => {
  try {
    const o = JSON.parse(v);
    if (o && typeof o === 'object') for (const k of Object.keys(o)) if (/_enc$|secret|token/i.test(k)) delete o[k];
    return JSON.stringify(o);
  } catch { return v; }
};

// ---------- สำรองลง R2 ----------
export async function runBackup(env, { by = null } = {}) {
  const db = env.DB;
  if (!env.BACKUP) return { ok: false, error: 'ยังไม่ได้ผูกที่เก็บไฟล์สำรอง (R2) กับระบบ' };
  const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const key = `backups/${day}.ndjson.gz`;
  const started = Date.now();
  const up = await env.BACKUP.createMultipartUpload(key, { httpMetadata: { contentType: 'application/gzip' } });
  const parts = [];
  let buf = [], size = 0, total = 0, rowsN = 0;
  const flush = async (final) => {
    if (!size || (!final && size < PART)) return;
    const chunk = new Uint8Array(size); let p = 0; for (const b of buf) { chunk.set(b, p); p += b.length; }
    parts.push(await up.uploadPart(parts.length + 1, chunk));
    total += size; buf = []; size = 0;
  };
  try {
    const cs = new CompressionStream('gzip');
    const w = cs.writable.getWriter(), rd = cs.readable.getReader();
    const reading = (async () => { for (;;) { const { value, done } = await rd.read(); if (done) break; buf.push(value); size += value.length; await flush(false); } })();
    const te = new TextEncoder();
    // รวมหลายบรรทัดก่อนส่งเข้าตัวบีบอัด (เขียนทีละบรรทัดกิน CPU มาก)
    let pend = '';
    const push = async () => { if (!pend) return; const t = pend; pend = ''; await w.ready; await w.write(te.encode(t)); };
    const line = async (o) => { pend += JSON.stringify(o) + '\n'; if (pend.length >= 256 * 1024) await push(); };
    const [names, schema] = await Promise.all([tableNames(db), schemaVersion(db).catch(() => null)]);
    const tables = names.filter((t) => !BACKUP_SKIP.has(t));
    const colMap = await allColumns(db, tables);
    await line({ actions_backup: 1, version: env.APP_VERSION || '', at: new Date().toISOString(), schema });
    // อ่านหน้าแรกของหลายตารางพร้อมกันในรอบเดียว ตารางที่ยาวกว่าหนึ่งหน้าค่อยอ่านต่อทีละหน้า
    for (let i = 0; i < tables.length; i += 20) {
      const group = tables.slice(i, i + 20).map((t) => [t, colMap.get(t) || []]);
      const firsts = await db.batch(group.map(([t, cols]) => db.prepare(pageSql(t, cols)).bind(-9e15)));
      for (let g = 0; g < group.length; g++) {
        const [t, cols] = group[g];
        const rows = firsts[g].results || [];
        await line({ table: t, columns: cols });
        for (const r of rows) await line(cols.map((c) => r[c]));
        rowsN += rows.length;
        if (rows.length === PAGE) for await (const more of pages(db, t, cols, rows[rows.length - 1].__r)) { for (const r of more) await line(r); rowsN += more.length; }
      }
    }
    await push();
    await w.close();
    await reading;
    await flush(true);
    await up.complete(parts);
  } catch (e) {
    await up.abort().catch(() => {});
    await setSetting(db, 'backup_last', { ok: false, at: new Date().toISOString(), error: String(e?.message || e).slice(0, 200) }, by);
    throw e;
  }
  // ลบไฟล์สำรองที่เก่ากว่าที่ตั้งไว้
  const keep = Math.min(365, Math.max(3, Number((await getSetting(db, 'backup', {}))?.keep_days) || 30));
  const cutoff = new Date(Date.now() + 7 * 3600e3 - keep * 864e5).toISOString().slice(0, 10);
  const list = await env.BACKUP.list({ prefix: 'backups/' });
  const old = list.objects.map((o) => o.key).filter((k) => k.slice(8, 18) < cutoff);
  if (old.length) await env.BACKUP.delete(old);
  const info = { ok: true, at: new Date().toISOString(), key, bytes: total, rows: rowsN, ms: Date.now() - started, removed: old.length };
  await setSetting(db, 'backup_last', info, by);
  return info;
}

export async function backupStatus(env, user) {
  requireRole(user, 'admin');
  const db = env.DB;
  const tables = [];
  const names = (await tableNames(db)).filter((t) => !EXPORT_SKIP.has(t));
  tables.push(...(await mapLimit(names, 6, async (t) => ({ name: t, label: TH[t] || '', rows: await count(db, t) }))));
  const files = env.BACKUP ? (await env.BACKUP.list({ prefix: 'backups/' })).objects.map((o) => ({ key: o.key, size: o.size })).sort((a, b) => (a.key < b.key ? 1 : -1)) : [];
  return json({ bound: !!env.BACKUP, storage: env.BACKUP ? (env.BACKUP.isKV ? 'kv' : 'r2') : null, last: await getSetting(db, 'backup_last', null), keep_days: (await getSetting(db, 'backup', {}))?.keep_days || 30, files, tables, xlsx_max_rows: XLSX_MAX_ROWS });
}

export async function backupNow(env, user) {
  requireRole(user, 'admin');
  need(env.BACKUP, 'ยังไม่ได้ผูกที่เก็บไฟล์สำรอง (R2) กับระบบ ดูวิธีในคู่มือติดตั้ง', 409);
  const r = await runBackup(env, { by: user.id });
  await audit(env.DB, user.id, 'backup.run', 'settings', null, undefined, { key: r.key, rows: r.rows });
  return json(r);
}

export async function backupDownload(env, user, name) {
  requireRole(user, 'admin');
  need(env.BACKUP && /^\d{4}-\d{2}-\d{2}\.ndjson\.gz$/.test(name), 'ไม่พบไฟล์', 404);
  const o = await env.BACKUP.get(`backups/${name}`);
  need(o, 'ไม่พบไฟล์', 404);
  await audit(env.DB, user.id, 'backup.download', 'settings', null, undefined, { name });
  return new Response(o.body, { headers: { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="actions-backup-${name}"`, 'cache-control': 'no-store' } });
}

export async function setBackupKeep(env, request, user) {
  requireRole(user, 'admin');
  const b = await request.json().catch(() => ({}));
  const d = Number(b.keep_days);
  need(Number.isInteger(d) && d >= 3 && d <= 365, 'เก็บย้อนหลังได้ 3 ถึง 365 วัน');
  await setSetting(env.DB, 'backup', { keep_days: d }, user.id);
  return json({ ok: true });
}

// ---------- ส่งออก ----------
async function exportRows(db, t) {
  const drop = new Set(EXPORT_DROP[t] || []);
  const cols = (await columns(db, t)).filter((c) => !drop.has(c));
  const rows = [];
  for await (const p of pages(db, t, cols)) rows.push(...p);
  if (t === 'settings') { const vi = cols.indexOf('value'); for (const r of rows) r[vi] = cleanSetting(r[vi]); }
  return { cols, rows };
}

export async function exportXlsx(env, user) {
  requireRole(user, 'admin');
  const db = env.DB;
  const school = (await getSetting(db, 'school', {})) || {};
  const sheets = [], index = [], big = [];
  const names = (await tableNames(db)).filter((t) => !EXPORT_SKIP.has(t));
  const got = await mapLimit(names, 6, async (t) => {
    const n = await count(db, t);
    return n > XLSX_MAX_ROWS ? { t, n } : { t, n, ...(await exportRows(db, t)) };
  });
  for (const { t, n, cols, rows } of got) {
    if (!cols) { big.push(t); index.push([t, TH[t] || '', n, 'ไฟล์ CSV แยก (ข้อมูลมาก)']); continue; }
    sheets.push({ name: t, columns: cols, rows });
    index.push([t, TH[t] || '', n, 'แท็บในไฟล์นี้']);
  }
  const readme = { name: 'อ่านก่อน', columns: ['ตาราง', 'ความหมาย', 'จำนวนแถว', 'อยู่ที่'], rows: [
    [`ข้อมูลทั้งโรงเรียน ${school.name || ''} ส่งออกเมื่อ ${new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')} (เวลาไทย)`, '', '', ''],
    ['ไม่มีรหัสผ่าน โทเคน และกุญแจลับในไฟล์นี้ ไฟล์มีข้อมูลส่วนบุคคลของนักเรียนและบุคลากร เก็บให้ปลอดภัย', '', '', ''], ['', '', '', ''], ...index] };
  const bytes = buildXlsx([readme, ...sheets]);
  await audit(db, user.id, 'export.xlsx', 'settings', null, undefined, { tables: sheets.length, big });
  const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  return new Response(bytes, { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="actions-school-${day}.xlsx"`, 'cache-control': 'no-store' } });
}

// CSV ทีละตาราง (สำหรับตารางใหญ่) ส่งแบบไหลทีละหน้า มี BOM ให้ Excel อ่านภาษาไทยถูก
export async function exportCsv(env, user, url) {
  requireRole(user, 'admin');
  const db = env.DB;
  const t = url.searchParams.get('table') || '';
  need((await tableNames(db)).includes(t) && !EXPORT_SKIP.has(t), 'ไม่พบตารางนี้', 404);
  const drop = new Set(EXPORT_DROP[t] || []);
  const cols = (await columns(db, t)).filter((c) => !drop.has(c));
  const q = (v) => (v == null ? '' : /[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const te = new TextEncoder();
  const it = pages(db, t, cols);
  let started = false;
  const stream = new ReadableStream({
    async pull(ctrl) {
      if (!started) { started = true; ctrl.enqueue(te.encode('﻿' + cols.map(q).join(',') + '\n')); return; }
      const { value, done } = await it.next();
      if (done) return ctrl.close();
      if (t === 'settings') { const vi = cols.indexOf('value'); for (const r of value) r[vi] = cleanSetting(r[vi]); }
      ctrl.enqueue(te.encode(value.map((r) => r.map(q).join(',')).join('\n') + '\n'));
    },
  });
  await audit(db, user.id, 'export.csv', 'settings', null, undefined, { table: t });
  return new Response(stream, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${t}.csv"`, 'cache-control': 'no-store' } });
}
