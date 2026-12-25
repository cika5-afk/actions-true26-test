// ตั้งค่าครั้งแรก + หน้าผู้ดูแล: ค่าตั้งโรงเรียน ปฏิทิน ห้องเรียน นำเข้ารายชื่อ ผู้ใช้ สุขภาพระบบ
import { all, one, run, audit, getMeta, setMeta, rulesStmt, getRules, getSetting, setSetting, currentTerm, schemaVersion } from './db.js';
import { setPassword, createSession, createInvite, requireRole, checkPasswordStrength } from './auth.js';
import { BASELINE, BASELINE_NAME } from './schema.js';
import { ensureUpgrades } from './extra.js';
import { notify } from './requests.js';
import { GRADE_TEMPLATES, RULE_TEMPLATES, defaultSlots } from './templates.js';
import { HttpError, json, need, readJson, safeEqual, encryptSecret, isDate, isTime, chunk, scrub } from './util.js';

// เวรหน้าเสาธงตามระบบเดิม: จ. วิทย์/เทคโน · อ. การงาน+สังคม · พ. ภาษาต่างประเทศ · พฤ. คณิต · ศ. ไทย ศิลปะ แนะแนว (แก้ได้ที่งานบุคคล)
const FLAG_DAYS = [[/วิทย|เทคโน/, 1], [/การงาน|สังคม/, 2], [/ต่างประเทศ|อังกฤษ/, 3], [/คณิต/, 4], [/ไทย|ศิลป|แนะแนว/, 5]];
export const flagDayOf = (label) => (FLAG_DAYS.find(([re]) => re.test(String(label || ''))) || [null, null])[1];

const SETUP_STEPS = ['school', 'calendar', 'classes', 'import', 'done'];

// ---------- ตั้งค่าครั้งแรก ----------
// ฐานข้อมูลเปล่า (ติดตั้งผ่านหน้า Cloudflare ไม่ได้รัน migration): สร้างโครงฐานข้อมูลให้เองครั้งเดียว
// ทำเฉพาะเมื่อยังไม่มีตาราง users เท่านั้น ฐานที่มีข้อมูลแล้วไม่ถูกแตะ
async function ensureSchema(db) {
  const has = await db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'users'").first();
  if (has) return false;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)'),
    ...BASELINE.map((s) => db.prepare(s)),
    db.prepare('INSERT OR IGNORE INTO d1_migrations (name) VALUES (?)').bind(BASELINE_NAME),
  ]);
  return true;
}

export async function setupStatus(env) {
  await ensureSchema(env.DB);
  await ensureUpgrades(env.DB);
  const claimed = await getMeta(env.DB, 'setup_claimed_at');
  const step = (await getMeta(env.DB, 'setup_step')) || (claimed ? 'school' : 'claim');
  return json({
    claimed: !!claimed,
    step,
    done: step === 'done',
    secrets_ok: !!(env.SETUP_CODE && env.SETUP_CODE.length >= 8 && env.APP_SECRET && env.APP_SECRET.length >= 32),
    // บอกเฉพาะว่าครบหรือสั้นไป (ไม่เปิดเผยค่า) ให้ผู้ติดตั้งรู้ว่าต้องแก้ตัวไหน
    secrets: { SETUP_CODE: secretState(env.SETUP_CODE, 8), APP_SECRET: secretState(env.APP_SECRET, 32) },
    version: env.APP_VERSION,
  });
}
const secretState = (v, min) => (!v ? 'missing' : String(v).length < min ? 'too_short' : 'ok');

export async function setupClaim(env, request) {
  need(env.SETUP_CODE && env.SETUP_CODE.length >= 8, 'ยังไม่ได้ตั้งค่า SETUP_CODE ใน Cloudflare (Settings → Variables and Secrets)', 500);
  need(env.APP_SECRET && env.APP_SECRET.length >= 32, 'ยังไม่ได้ตั้งค่า APP_SECRET (อย่างน้อย 32 ตัวอักษร)', 500);
  need(!(await getMeta(env.DB, 'setup_claimed_at')), 'ระบบนี้ตั้งค่าผู้ดูแลไปแล้ว', 409);

  const b = await readJson(request);
  need(b.setup_code && safeEqual(String(b.setup_code).trim(), env.SETUP_CODE), 'รหัสติดตั้งไม่ถูกต้อง', 403);
  need(b.display_name && b.email, 'กรอกชื่อและอีเมลผู้ดูแล');
  checkPasswordStrength(b.password);

  const res = await run(env.DB, "INSERT INTO users (kind, display_name, email) VALUES ('staff', ?, ?)", b.display_name.trim(), b.email.trim().toLowerCase());
  const userId = res.meta.last_row_id;
  await setPassword(env.DB, userId, b.email, b.password);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO user_roles (user_id, role_key) VALUES (?, 'admin'), (?, 'teacher')").bind(userId, userId),
  ]);
  await setMeta(env.DB, 'setup_claimed_at', new Date().toISOString());
  await setMeta(env.DB, 'setup_step', 'school');
  await setMeta(env.DB, 'installed_version', env.APP_VERSION);
  await audit(env.DB, userId, 'setup.claim', 'users', userId);

  // แจ้ง actions.samadio.com ว่าติดตั้งแล้ว (ส่งแค่รหัสติดตั้งและรุ่น ไม่มีข้อมูลบุคคล) ถ้าล้มเหลวก็ไม่เป็นไร
  try {
    if (env.HUB_URL) {
      await fetch(`${env.HUB_URL}/api/installs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ install_key: env.SETUP_CODE, version: env.APP_VERSION, origin: new URL(request.url).origin }),
      });
    }
  } catch {}

  const cookie = await createSession(env, request, userId);
  return json({ ok: true }, 200, { 'set-cookie': cookie });
}

export async function setupStep(env, request, user) {
  requireRole(user, 'admin');
  const { step } = await readJson(request);
  need(SETUP_STEPS.includes(step), 'ขั้นตอนไม่ถูกต้อง');
  await setMeta(env.DB, 'setup_step', step);
  return json({ ok: true, step });
}

// ---------- ค่าตั้งโรงเรียน ----------
const PUBLIC_KEYS = ['school', 'schedule', 'features', 'github_repo'];

export async function getSettings(env, user) {
  const rows = await all(env.DB, 'SELECT key, value FROM settings');
  const out = {};
  for (const r of rows) if (PUBLIC_KEYS.includes(r.key)) out[r.key] = JSON.parse(r.value);
  const g = await getSetting(env.DB, 'auth.google');
  out.login = { google: !!(g && g.client_id && g.client_secret_enc), google_hd: g?.hd || null, recovery: !!(env.RECOVERY_CODE && String(env.RECOVERY_CODE).length >= 12) };
  if (user?.roles.includes('admin')) out.auth_google = g ? { client_id: g.client_id, hd: g.hd || '', has_secret: !!g.client_secret_enc } : null;
  return out;
}

export async function putSettings(env, request, user) {
  requireRole(user, 'admin');
  const b = await readJson(request);
  if (b.school) {
    need(b.school.name, 'กรอกชื่อโรงเรียน');
    const was = (await getSetting(env.DB, 'school', {})) || {};
    const url = (v, old) => { const u = String(v ?? old ?? '').trim(); need(!u || /^https:\/\/|^\/api\//.test(u), 'ลิงก์รูปต้องขึ้นต้นด้วย https://'); return u; };
    await setSetting(env.DB, 'school', {
      name: String(b.school.name).trim(),
      code: String(b.school.code || '').trim(),
      province: String(b.school.province || '').trim(),
      logo_url: url(b.school.logo_url, was.logo_url),
      garuda_url: url(b.school.garuda_url, was.garuda_url), // ตราครุฑบนคำสั่ง/หนังสือราชการ A4
    }, user.id);
  }
  if (b.schedule) {
    need(!b.schedule.lineup_time || isTime(b.schedule.lineup_time), 'เวลาเข้าแถวต้องเป็นรูปแบบ HH:MM');
    await setSetting(env.DB, 'schedule', { lineup_time: b.schedule.lineup_time || '07:50' }, user.id);
  }
  if (b.github_repo !== undefined) {
    need(b.github_repo === '' || /^[\w.-]+\/[\w.-]+$/.test(b.github_repo), 'ชื่อ repo ต้องอยู่ในรูป owner/repo');
    await setSetting(env.DB, 'github_repo', b.github_repo, user.id);
  }
  if (b.auth_google) {
    const prev = (await getSetting(env.DB, 'auth.google')) || {};
    const next = { client_id: String(b.auth_google.client_id || '').trim(), hd: String(b.auth_google.hd || '').trim().toLowerCase(), client_secret_enc: prev.client_secret_enc };
    if (b.auth_google.client_secret) next.client_secret_enc = await encryptSecret(String(b.auth_google.client_secret).trim(), env.APP_SECRET);
    await setSetting(env.DB, 'auth.google', next, user.id);
  }
  return json({ ok: true, settings: await getSettings(env, user) });
}

// ---------- ระดับชั้น ----------
export async function listGrades(env) {
  return json(await all(env.DB, 'SELECT * FROM grade_levels ORDER BY sort_order'));
}

export async function putGrades(env, request, user) {
  requireRole(user, 'admin');
  const { stages } = await readJson(request); // เช่น ['primary','lower_secondary']
  need(Array.isArray(stages) && stages.length, 'เลือกระดับชั้นอย่างน้อย 1 ระดับ');
  const rows = [];
  for (const s of ['kindergarten', 'primary', 'lower_secondary', 'upper_secondary']) if (stages.includes(s)) rows.push(...GRADE_TEMPLATES[s]);
  const used = await all(env.DB, 'SELECT DISTINCT grade_code FROM classrooms');
  const keep = new Set(rows.map((r) => r[0]));
  const missing = used.filter((u) => !keep.has(u.grade_code));
  need(!missing.length, `ยังมีห้องเรียนของ ${missing.map((m) => m.grade_code).join(', ')} อยู่ ลบห้องก่อน`, 409);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM grade_levels WHERE code NOT IN (SELECT DISTINCT grade_code FROM classrooms)'),
    ...rows.map((r, i) =>
      env.DB.prepare('INSERT INTO grade_levels (code, label, stage, sort_order) VALUES (?, ?, ?, ?) ON CONFLICT(code) DO UPDATE SET label = excluded.label, sort_order = excluded.sort_order')
        .bind(r[0], r[1], r[2], i + 1)),
  ]);
  await audit(env.DB, user.id, 'grades.set', 'grade_levels', null, undefined, stages);
  return listGrades(env);
}

// ---------- ภาคเรียน คาบ วันหยุด เกณฑ์ ----------
export async function listTerms(env) {
  const terms = await all(env.DB, 'SELECT * FROM academic_terms ORDER BY year_be DESC, term_no DESC');
  for (const t of terms) {
    t.slots = await all(env.DB, 'SELECT slot, label, starts, ends FROM period_slots WHERE term_id = ? ORDER BY slot', t.id);
    t.holidays = await all(env.DB, 'SELECT on_date, label FROM holidays WHERE term_id = ? ORDER BY on_date', t.id);
  }
  return json(terms);
}

export async function putTerm(env, request, user) {
  requireRole(user, 'admin', 'timetable');
  const b = await readJson(request);
  const year = Number(b.year_be), termNo = Number(b.term_no);
  need(year >= 2560 && year <= 2700, 'ปีการศึกษาต้องเป็น พ.ศ. เช่น 2570');
  need([1, 2, 3].includes(termNo), 'ภาคเรียนต้องเป็น 1, 2 หรือ 3');
  need(isDate(b.starts_on) && isDate(b.ends_on) && b.starts_on < b.ends_on, 'วันเปิด-ปิดภาคไม่ถูกต้อง');
  const slots = b.slots?.length ? b.slots : defaultSlots(Number(b.periods || 8), b.lineup_time || '07:50');
  for (const s of slots) need(Number.isInteger(s.slot) && s.slot >= 0 && s.slot <= 12 && isTime(s.starts) && isTime(s.ends), `เวลาคาบ ${s.slot} ไม่ถูกต้อง`);
  for (const h of b.holidays || []) need(isDate(h.on_date) && h.label, 'วันหยุดต้องมีวันที่และชื่อ');

  await run(
    env.DB,
    `INSERT INTO academic_terms (year_be, term_no, starts_on, ends_on) VALUES (?, ?, ?, ?)
     ON CONFLICT(year_be, term_no) DO UPDATE SET starts_on = excluded.starts_on, ends_on = excluded.ends_on`,
    year, termNo, b.starts_on, b.ends_on,
  );
  const term = await one(env.DB, 'SELECT id FROM academic_terms WHERE year_be = ? AND term_no = ?', year, termNo);
  const stmts = [
    env.DB.prepare('DELETE FROM period_slots WHERE term_id = ?').bind(term.id),
    ...slots.map((s) => env.DB.prepare('INSERT INTO period_slots (term_id, slot, label, starts, ends) VALUES (?, ?, ?, ?, ?)').bind(term.id, s.slot, s.label || (s.slot ? `คาบ ${s.slot}` : 'เข้าแถว'), s.starts, s.ends)),
    env.DB.prepare('DELETE FROM holidays WHERE term_id = ?').bind(term.id),
    ...(b.holidays || []).map((h) => env.DB.prepare('INSERT INTO holidays (term_id, on_date, label) VALUES (?, ?, ?)').bind(term.id, h.on_date, h.label)),
  ];
  if (b.is_current) {
    stmts.push(env.DB.prepare('UPDATE academic_terms SET is_current = (id = ?)').bind(term.id));
  }
  if (b.rules_template === 'mixed') {
    // โรงเรียนขยายโอกาส/ประถม-มัธยมในโรงเรียนเดียว: เกณฑ์แยก ป. กับ ม.
    for (const kind of ['goodness', 'late', 'detention']) {
      stmts.push(rulesStmt(env.DB, term.id, kind, RULE_TEMPLATES.secondary[kind]));
      stmts.push(rulesStmt(env.DB, term.id, kind, RULE_TEMPLATES.primary[kind], 'primary'));
      stmts.push(rulesStmt(env.DB, term.id, kind, RULE_TEMPLATES.secondary[kind], 'secondary'));
    }
  } else {
    const tpl = RULE_TEMPLATES[b.rules_template] || null;
    if (tpl) {
      for (const kind of ['goodness', 'late', 'detention']) {
        stmts.push(rulesStmt(env.DB, term.id, kind, tpl[kind]));
        // ล้างเกณฑ์แยกช่วงชั้นเดิม ไม่ให้ทับแม่แบบที่เลือกใหม่
        stmts.push(env.DB.prepare('DELETE FROM settings WHERE key IN (?, ?)').bind(`rules.${term.id}.${kind}.primary`, `rules.${term.id}.${kind}.secondary`));
      }
    }
  }
  await env.DB.batch(stmts);
  await audit(env.DB, user.id, 'term.save', 'academic_terms', term.id, undefined, { year, termNo, starts_on: b.starts_on, ends_on: b.ends_on });
  return json({ ok: true, term_id: term.id });
}

// ---------- ห้องเรียน ----------
export async function listClassrooms(env, termId) {
  return all(
    env.DB,
    `SELECT c.id, c.label, c.grade_code, c.room_no, g.sort_order,
            (SELECT COUNT(*) FROM enrollments e JOIN students s ON s.id = e.student_id
              WHERE e.classroom_id = c.id AND s.status = 'active') AS students,
            (SELECT group_concat(u.display_name, ', ') FROM classroom_teachers ct JOIN users u ON u.id = ct.user_id
              WHERE ct.classroom_id = c.id) AS teachers
       FROM classrooms c JOIN grade_levels g ON g.code = c.grade_code
      WHERE c.term_id = ? ORDER BY g.sort_order, c.room_no`,
    termId,
  );
}

export async function putClassrooms(env, request, user) {
  requireRole(user, 'admin', 'registrar');
  const { term_id, rooms } = await readJson(request); // rooms: [{grade_code, count}]
  const term = await one(env.DB, 'SELECT id FROM academic_terms WHERE id = ?', term_id);
  need(term, 'ไม่พบภาคเรียน');
  const grades = Object.fromEntries((await all(env.DB, 'SELECT code, label FROM grade_levels')).map((g) => [g.code, g.label]));
  const stmts = [];
  for (const r of rooms || []) {
    need(grades[r.grade_code], `ไม่มีระดับชั้น ${r.grade_code}`);
    const n = Number(r.count);
    need(Number.isInteger(n) && n >= 0 && n <= 30, 'จำนวนห้องต้องเป็น 0-30');
    for (let i = 1; i <= n; i++) {
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO classrooms (term_id, grade_code, room_no, label) VALUES (?, ?, ?, ?)').bind(term.id, r.grade_code, i, `${grades[r.grade_code]}/${i}`));
    }
  }
  for (const c of chunk(stmts, 50)) await env.DB.batch(c);
  await audit(env.DB, user.id, 'classrooms.create', 'classrooms', term.id, undefined, rooms);
  return json(await listClassrooms(env, term.id));
}

// ---------- นำเข้ารายชื่อนักเรียน ----------
// rows: [{student_code, prefix, first_name, last_name, gender, class: 'ม.4/2', number}]
export async function importStudents(env, request, user) {
  requireRole(user, 'admin', 'registrar');
  const { term_id, rows, dry_run } = await readJson(request);
  const term = await one(env.DB, 'SELECT id FROM academic_terms WHERE id = ?', term_id);
  need(term, 'ไม่พบภาคเรียน');
  need(Array.isArray(rows) && rows.length && rows.length <= 5000, 'ไม่มีข้อมูล หรือเกิน 5,000 แถว');

  const rooms = Object.fromEntries(
    (await all(env.DB, 'SELECT id, label FROM classrooms WHERE term_id = ?', term.id)).map((c) => [c.label.replace(/\s/g, ''), c.id]),
  );
  const errors = [];
  const seen = new Set();
  const clean = [];
  rows.forEach((r, i) => {
    const line = i + 2; // แถว 1 คือหัวตาราง
    const code = String(r.student_code || '').trim();
    const cls = String(r.class || '').replace(/\s/g, '');
    if (!code) return errors.push({ line, error: 'ไม่มีเลขประจำตัว' });
    if (seen.has(code)) return errors.push({ line, error: `เลขประจำตัวซ้ำ ${code}` });
    seen.add(code);
    if (!r.first_name || !r.last_name) return errors.push({ line, error: 'ไม่มีชื่อหรือนามสกุล' });
    if (!rooms[cls]) return errors.push({ line, error: `ไม่พบห้อง ${r.class}` });
    const g = String(r.gender || '').trim();
    const gender = /^(m|ช|ชาย|male|1)$/i.test(g) ? 'M' : /^(f|ญ|หญิง|female|2)$/i.test(g) ? 'F' : null;
    clean.push({ code, prefix: String(r.prefix || '').trim(), first: String(r.first_name).trim(), last: String(r.last_name).trim(), gender, room: rooms[cls], number: Number(r.number) || null });
  });
  if (dry_run || errors.length) return json({ ok: !errors.length, valid: clean.length, errors: errors.slice(0, 200) });

  const stmts = [];
  for (const s of clean) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO students (student_code, prefix, first_name, last_name, gender) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(student_code) DO UPDATE SET prefix = excluded.prefix, first_name = excluded.first_name,
           last_name = excluded.last_name, gender = excluded.gender, status = 'active'`,
      ).bind(s.code, s.prefix, s.first, s.last, s.gender),
      env.DB.prepare(
        `INSERT INTO enrollments (student_id, term_id, classroom_id, number)
         SELECT id, ?, ?, ? FROM students WHERE student_code = ?
         ON CONFLICT(student_id, term_id) DO UPDATE SET classroom_id = excluded.classroom_id, number = excluded.number`,
      ).bind(term.id, s.room, s.number, s.code),
    );
  }
  for (const c of chunk(stmts, 50)) await env.DB.batch(c);
  await audit(env.DB, user.id, 'students.import', 'students', term.id, undefined, { count: clean.length });
  return json({ ok: true, imported: clean.length });
}

// ---------- ผู้ใช้ (ครู/บุคลากร) ----------
export async function listUsers(env, user) {
  requireRole(user, 'admin');
  const users = await all(
    env.DB,
    `SELECT u.id, u.display_name, u.email, u.status,
            (SELECT group_concat(role_key) FROM user_roles r WHERE r.user_id = u.id) AS roles,
            (SELECT group_concat(provider) FROM auth_identities a WHERE a.user_id = u.id) AS logins
       FROM users u WHERE u.kind = 'staff' ORDER BY u.display_name`,
  );
  return json(users.map((u) => ({ ...u, roles: u.roles ? u.roles.split(',') : [], logins: u.logins ? u.logins.split(',') : [] })));
}

// rows: [{display_name, email, roles?: ['teacher'], homeroom?: 'ม.4/2'}]
export async function importStaff(env, request, user) {
  requireRole(user, 'admin');
  const { rows } = await readJson(request);
  need(Array.isArray(rows) && rows.length && rows.length <= 500, 'ไม่มีข้อมูล หรือเกิน 500 คน');
  const term = await currentTerm(env.DB);
  const rooms = term
    ? Object.fromEntries((await all(env.DB, 'SELECT id, label FROM classrooms WHERE term_id = ?', term.id)).map((c) => [c.label.replace(/\s/g, ''), c.id]))
    : {};
  const validRoles = new Set((await all(env.DB, 'SELECT key FROM roles')).map((r) => r.key));
  const origin = new URL(request.url).origin;
  const results = [];
  for (const r of rows) {
    const email = String(r.email || '').trim().toLowerCase();
    if (!r.display_name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      results.push({ email, error: 'ชื่อหรืออีเมลไม่ถูกต้อง' });
      continue;
    }
    let u = await one(env.DB, 'SELECT id, status FROM users WHERE email = ? COLLATE NOCASE', email);
    if (!u) {
      const res = await run(env.DB, "INSERT INTO users (kind, display_name, email, status) VALUES ('staff', ?, ?, 'invited')", String(r.display_name).trim(), email);
      u = { id: res.meta.last_row_id, status: 'invited' };
    }
    const code = String(r.staff_code || '').trim();
    if (code || r.position || r.subject_group || r.phone) {
      const clash = code ? await one(env.DB, 'SELECT user_id FROM staff_profiles WHERE staff_code = ? COLLATE NOCASE AND user_id <> ?', code, u.id) : null;
      if (clash) results.push({ email, warning: `รหัสครู ${code} ซ้ำกับคนอื่น ไม่ได้บันทึกรหัส` });
      // กลุ่มสาระ: ใช้ชื่อเป็นรหัสกลุ่ม (ใช้ตัดสินหัวหน้ากลุ่มสาระและกฎสอนแทนต่างกลุ่ม)
      const group = r.subject_group ? String(r.subject_group).trim().slice(0, 60) : null;
      if (group) await run(env.DB, 'INSERT OR IGNORE INTO subject_groups (code, label, flag_day) VALUES (?, ?, ?)', group, group, flagDayOf(group));
      await run(
        env.DB,
        `INSERT INTO staff_profiles (user_id, staff_code, position, phone, group_code) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET staff_code = COALESCE(excluded.staff_code, staff_code), position = COALESCE(excluded.position, position),
           phone = COALESCE(excluded.phone, phone), group_code = COALESCE(excluded.group_code, group_code)`,
        u.id, code && !clash ? code : null, r.position || null, r.phone || null, group,
      );
    }
    const roles = (r.roles && r.roles.length ? r.roles : ['teacher']).filter((k) => validRoles.has(k) && k !== 'admin');
    const stmts = roles.map((k) => env.DB.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_key) VALUES (?, ?)').bind(u.id, k));
    const room = r.homeroom ? rooms[String(r.homeroom).replace(/\s/g, '')] : null;
    if (r.homeroom && !room) results.push({ email, warning: `ไม่พบห้อง ${r.homeroom}` });
    if (room) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO classroom_teachers (classroom_id, user_id) VALUES (?, ?)').bind(room, u.id));
    if (stmts.length) await env.DB.batch(stmts);
    const invite_url = u.status === 'invited' ? await createInvite(env.DB, u.id, origin) : null;
    results.push({ email, id: u.id, invite_url });
  }
  await audit(env.DB, user.id, 'staff.import', 'users', null, undefined, { count: rows.length });
  return json({ ok: true, results });
}

export async function reinvite(env, request, user, id) {
  requireRole(user, 'admin');
  const u = await one(env.DB, "SELECT id FROM users WHERE id = ? AND kind = 'staff'", id);
  need(u, 'ไม่พบผู้ใช้', 404);
  await run(env.DB, "UPDATE users SET status = 'invited' WHERE id = ? AND status <> 'active'", id);
  await audit(env.DB, user.id, 'user.invite', 'users', u.id);
  return json({ invite_url: await createInvite(env.DB, u.id, new URL(request.url).origin) });
}

// ---------- เกณฑ์ความดี/กักแถว แยก ป. กับ ม. ----------
const RULE_FIELDS = {
  goodness: { big_score_needs_approval_over: [0, 1000] },
  detention: { repeat_case_every: [1, 60], repeat_case_points: [-200, 0] },
};
export async function getRulesAdmin(env, user) {
  requireRole(user, 'admin', 'director');
  const term = await currentTerm(env.DB);
  need(term, 'ยังไม่มีภาคเรียนปัจจุบัน');
  const groups = [...new Set((await all(env.DB, 'SELECT stage FROM grade_levels')).map((g) => (['kindergarten', 'primary'].includes(g.stage) ? 'primary' : 'secondary')))];
  const out = { term_id: term.id, groups, rules: {} };
  for (const g of ['primary', 'secondary']) {
    out.rules[g] = {};
    for (const kind of Object.keys(RULE_FIELDS)) out.rules[g][kind] = await getRules(env.DB, term.id, kind, g === 'primary' ? 'primary' : 'lower_secondary');
  }
  return json(out);
}
export async function putRulesAdmin(env, request, user) {
  requireRole(user, 'admin');
  const term = await currentTerm(env.DB);
  need(term, 'ยังไม่มีภาคเรียนปัจจุบัน');
  const b = await readJson(request);
  const stmts = [];
  for (const g of ['primary', 'secondary']) {
    if (!b[g]) continue;
    for (const [kind, fields] of Object.entries(RULE_FIELDS)) {
      const cur = await getRules(env.DB, term.id, kind, g === 'primary' ? 'primary' : 'lower_secondary');
      const next = { ...cur };
      const src = b[g][kind] || {};
      if (kind === 'detention' && 'enabled' in src) next.enabled = !!src.enabled;
      for (const [f, [lo, hi]] of Object.entries(fields)) {
        if (src[f] === undefined || src[f] === '') continue;
        const v = Number(src[f]);
        need(Number.isFinite(v) && v >= lo && v <= hi, `ค่า ${f} ต้องอยู่ระหว่าง ${lo} ถึง ${hi}`);
        next[f] = Math.round(v);
      }
      stmts.push(rulesStmt(env.DB, term.id, kind, next, g));
    }
  }
  need(stmts.length, 'ไม่มีอะไรให้บันทึก');
  await env.DB.batch(stmts);
  await audit(env.DB, user.id, 'rules.update', 'settings', term.id, undefined, b);
  return getRulesAdmin(env, user);
}

// ---------- กู้บัญชีผู้ดูแล (ลืมรหัสผ่าน) ----------
// ใช้ได้เฉพาะเมื่อโรงเรียนตั้ง secret RECOVERY_CODE (อย่างน้อย 12 ตัว) ใน Cloudflare เอง ไม่ตั้ง = ปิด
export async function adminRecover(env, request) {
  need(env.RECOVERY_CODE && String(env.RECOVERY_CODE).length >= 12, 'ยังไม่ได้เปิดการกู้บัญชี ตั้ง secret RECOVERY_CODE ใน Cloudflare ก่อน', 404);
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const key = 'r:' + ip;
  const fails = await one(env.DB, "SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > datetime('now', '-15 minutes')", key);
  need(fails.n < 5, 'ลองผิดหลายครั้ง รอ 15 นาทีแล้วลองใหม่', 429);
  const b = await readJson(request);
  const email = String(b.email || '').trim().toLowerCase();
  const ok = b.recovery_code && safeEqual(String(b.recovery_code).trim(), String(env.RECOVERY_CODE));
  const u = ok && email ? await one(env.DB, `SELECT u.id FROM users u JOIN user_roles r ON r.user_id = u.id AND r.role_key = 'admin'
      WHERE lower(u.email) = ? AND u.kind = 'staff' AND u.status <> 'disabled'`, email) : null;
  if (!u) {
    await run(env.DB, 'INSERT INTO login_attempts (key) VALUES (?)', key);
    throw new HttpError(403, 'รหัสกู้บัญชีหรืออีเมลผู้ดูแลไม่ถูกต้อง');
  }
  await audit(env.DB, u.id, 'auth.recover', 'users', u.id);
  return json({ invite_url: await createInvite(env.DB, u.id, new URL(request.url).origin) });
}

export async function setUserStatus(env, request, user, id) {
  requireRole(user, 'admin');
  const { status } = await readJson(request);
  need(['active', 'disabled'].includes(status), 'สถานะไม่ถูกต้อง');
  need(Number(id) !== user.id, 'ปิดบัญชีตัวเองไม่ได้');
  await run(env.DB, 'UPDATE users SET status = ? WHERE id = ?', status, id);
  if (status === 'disabled') await run(env.DB, 'DELETE FROM sessions WHERE user_id = ?', id);
  await audit(env.DB, user.id, 'user.status', 'users', id, undefined, { status });
  return json({ ok: true });
}

// ---------- รหัสเช็กชื่อ ----------
export async function listAttendanceCodes(env, user) {
  requireRole(user, 'admin');
  return json(await all(env.DB, 'SELECT * FROM attendance_codes ORDER BY code'));
}

export async function putAttendanceCodes(env, request, user) {
  requireRole(user, 'admin');
  const { codes } = await readJson(request);
  need(Array.isArray(codes), 'ข้อมูลไม่ถูกต้อง');
  await env.DB.batch(
    codes.map((c) => env.DB.prepare('UPDATE attendance_codes SET enabled = ?, label = COALESCE(?, label) WHERE code = ?').bind(c.enabled ? 1 : 0, c.label || null, c.code)),
  );
  await audit(env.DB, user.id, 'attendance_codes.update', 'attendance_codes', null, undefined, codes);
  return json(await all(env.DB, 'SELECT * FROM attendance_codes ORDER BY code'));
}

// ---------- สุขภาพระบบและอัปเดต ----------
async function latestRelease(env, fresh = false) {
  const cached = fresh ? null : await getMeta(env.DB, 'release_cache');
  if (cached) {
    const c = JSON.parse(cached);
    if (Date.now() - c.at < 12 * 3600e3) return c.data;
  }
  try {
    // กดเช็กเอง: เติมเวลาใน URL ให้ข้ามแคชของ Cloudflare (cacheTtl: 0 ยังได้ของเก่าที่แคชไว้ 1 ชั่วโมง)
    const target = new URL(env.RELEASES_URL);
    if (fresh) target.searchParams.set('t', Date.now());
    const res = await fetch(target.href, { signal: AbortSignal.timeout(8000), ...(fresh ? {} : { cf: { cacheTtl: 3600 } }) });
    if (!res.ok) return null;
    const data = await res.json();
    await setMeta(env.DB, 'release_cache', JSON.stringify({ at: Date.now(), data }));
    return data;
  } catch {
    return null;
  }
}

const cmpVer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
};

const newerThan = (rel, version) => {
  const l = rel?.latest;
  return l && /^\d+\.\d+\.\d+$/.test(l.version) && cmpVer(l.version, version) > 0 ? { version: l.version, notes: String(l.notes || '').slice(0, 300) } : null;
};

// งานทุกคืน: มีรุ่นใหม่ แจ้งผู้ดูแลคนละครั้งต่อรุ่น · แจ้งเตือนของรุ่นที่ผ่านไปแล้วถือว่าอ่านแล้ว
export async function checkRelease(env) {
  const db = env.DB;
  const rel = await latestRelease(env, true);
  if (!rel?.latest) return 0; // เว็บกลางไม่ตอบ คืนพรุ่งนี้เช็กใหม่
  const up = newerThan(rel, env.APP_VERSION);
  await run(db, "UPDATE notifications SET read_at = datetime('now') WHERE kind = 'update' AND read_at IS NULL AND entity_id <> ?", up?.version || '');
  if (!up) return 0;
  const ids = (await all(db, `SELECT DISTINCT r.user_id FROM user_roles r JOIN users u ON u.id = r.user_id
     WHERE r.role_key = 'admin' AND u.kind = 'staff' AND u.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = u.id AND n.kind = 'update' AND n.entity_id = ?)`, up.version)).map((r) => r.user_id);
  await notify(db, ids, 'update', `มีรุ่นใหม่ ${up.version}`, up.notes, 'update', up.version, null);
  return ids.length;
}

// หน้าแรกของผู้ดูแล: อ่านจากผลเช็กล่าสุดในฐาน ไม่ออกเน็ต (null = ยังไม่เคยเช็ก)
export async function releaseState(env) {
  const cached = await getMeta(env.DB, 'release_cache');
  if (!cached) return null;
  const up = newerThan(JSON.parse(cached).data, env.APP_VERSION);
  return { update: up && { ...up, current: env.APP_VERSION } };
}

// อัปเดตเป็นรุ่นล่าสุดแล้ว แจ้งเตือนเรื่องรุ่นหายทันที ไม่ต้องรอรอบคืน
export const clearReleaseNotes = async (env, userId) =>
  (await run(env.DB, "UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND kind = 'update' AND read_at IS NULL", userId)).meta.changes;

export async function health(env, user, url) {
  requireRole(user, 'admin');
  const fresh = url?.searchParams.get('refresh') === '1';
  // ถามฐานข้อมูลและเช็กรุ่นล่าสุดพร้อมกัน
  const [rel, counts, errors, repo, schema, term] = await Promise.all([
    latestRelease(env, fresh).catch(() => null),
    one(
      env.DB,
      `SELECT (SELECT COUNT(*) FROM students WHERE status = 'active') AS students,
              (SELECT COUNT(*) FROM users WHERE kind = 'staff' AND status = 'active') AS staff,
              (SELECT COUNT(*) FROM attendance_marks) AS marks,
              (SELECT COUNT(*) FROM error_log WHERE at > datetime('now', '-7 days')) AS errors_7d`,
    ),
    all(env.DB, "SELECT at, route, message FROM error_log WHERE at > datetime('now', '-7 days') ORDER BY id DESC LIMIT 20"),
    getSetting(env.DB, 'github_repo', ''),
    schemaVersion(env.DB),
    currentTerm(env.DB),
  ]);
  const latest = rel?.latest || null;
  return json({
    version: env.APP_VERSION,
    schema,
    latest,
    update_available: !!(latest && cmpVer(latest.version, env.APP_VERSION) > 0),
    repo,
    update_url: repo ? `https://github.com/${repo}/actions/workflows/update-from-upstream.yml` : null,
    term,
    counts,
    errors,
    secrets_ok: !!(env.SETUP_CODE && env.APP_SECRET && env.APP_SECRET.length >= 32),
  });
}

// ส่งรายงานปัญหาให้ทีมพัฒนา: เฉพาะรุ่น จำนวน และข้อความผิดพลาดที่ตัดข้อมูลบุคคลแล้ว
export async function sendReport(env, request, user) {
  requireRole(user, 'admin');
  const { note } = await readJson(request);
  need(env.HUB_URL, 'ยังไม่ได้ตั้ง HUB_URL', 500);
  const errors = await all(env.DB, "SELECT at, route, message FROM error_log WHERE at > datetime('now', '-7 days') ORDER BY id DESC LIMIT 50");
  const payload = {
    install_key: env.SETUP_CODE,
    version: env.APP_VERSION,
    schema: await schemaVersion(env.DB),
    note: scrub(note).slice(0, 1000),
    errors: errors.map((e) => ({ at: e.at, route: e.route, message: scrub(e.message) })),
  };
  const res = await fetch(`${env.HUB_URL}/api/reports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  if (!res.ok) throw new HttpError(502, 'ส่งรายงานไม่สำเร็จ ลองใหม่ภายหลัง');
  return json({ ok: true, sent: payload });
}
