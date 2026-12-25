#!/usr/bin/env node
// ย้ายข้อมูลจากชีตระบบเดิม Actions2026 เข้าฐานข้อมูล ActionsTrue26 (15 ขั้น)
//
// 1. เปิดชีตระบบหลัก (22term2) ใน Google Sheets > ไฟล์ > ดาวน์โหลด > Microsoft Excel (.xlsx)
//    ถ้าจะย้ายคะแนนความดีด้วย ดาวน์โหลดไฟล์ "บันทึกความดี" ของภาคเรียนเดียวกันมาอีกไฟล์
// 2. ตรวจก่อน (ไม่เขียนอะไร):
//      node scripts/migrate-from-sheets.mjs --main ระบบหลัก.xlsx --good บันทึกความดี.xlsx --dry-run
// 3. สร้างไฟล์ SQL:
//      node scripts/migrate-from-sheets.mjs --main ระบบหลัก.xlsx --good บันทึกความดี.xlsx --out migrate.sql
// 4. ทดลองลงฐานทดสอบก่อนเสมอ แล้วจึงลงฐานจริง:
//      npx wrangler d1 execute <ชื่อฐาน> --remote --file migrate.sql
//
// ตัวเลือก: --term 2/2569 (ปกติอ่านจากแท็บ Setting)  --starts 2026-11-01 --ends 2027-03-31 (วันเปิด/ปิดภาคเรียน)
// รันซ้ำได้: ข้อมูลที่ย้ายแล้วจะไม่ซ้ำ (คะแนนความดีที่ย้ายรอบก่อนจะถูกแทนที่)
// ไม่ย้าย: รหัสผ่านเดิมทุกชนิด (ครูได้ลิงก์เชิญ นักเรียนได้รหัสเริ่มต้นใหม่จากหน้าห้องเรียน) วันเกิด เบอร์โทรและอีเมลนักเรียน
// บันทึกการทำงานเดิม (log, urlfetch_log, flush_timing) สลิปเงินเดือน และข้อมูลใบหน้า
import { readFileSync, writeFileSync } from 'node:fs';
import { readXlsx } from './lib/xlsx-read.mjs';

// ---------------------------------------------------------------- ตัวช่วย
const str = (v) => (v == null ? '' : String(v).trim());
const nz = (v) => (str(v) === '' ? null : str(v));
const q = (v) => (v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const pad = (n) => String(n).padStart(2, '0');

export function isoDate(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return null; // ตัวเลขล้วนที่ไม่ใช่รูปแบบวันที่
  const s = String(v).trim();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    let y = Number(m[1]); if (y > 2400) y -= 543;
    return `${y}-${pad(m[2])}-${pad(m[3])}`;
  }
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) {
    let y = Number(m[3]); if (y > 2400) y -= 543;
    return `${y}-${pad(m[2])}-${pad(m[1])}`;
  }
  return null;
}
const validDate = (d) => !!d && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

const GRADE_PREFIX = { 'ม': 'M', 'ป': 'P', 'อ': 'K' };
export function parseRoom(v) {
  let s = str(v).replace(/\s/g, '').replace(/^มัธยมศึกษาปีที่/, 'ม.').replace(/^ประถมศึกษาปีที่/, 'ป.').replace(/^อนุบาล(ปีที่)?/, 'อ.');
  const m = s.match(/^([มปอ])\.?(\d)\/(\d{1,2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > (m[1] === 'อ' ? 3 : 6) || Number(m[3]) < 1) return null;
  return { grade_code: GRADE_PREFIX[m[1]] + m[2], grade_label: `${m[1]}.${m[2]}`, room_no: Number(m[3]), label: `${m[1]}.${m[2]}/${Number(m[3])}` };
}
const gradeOf = (v) => { const m = str(v).replace(/\s/g, '').match(/^([มปอ])\.?([1-6])$/); return m && !(m[1] === 'อ' && m[2] > 3) ? { code: GRADE_PREFIX[m[1]] + m[2], label: `${m[1]}.${m[2]}` } : null; };
const STAGE = (c) => (c[0] === 'K' ? 'kindergarten' : c[0] === 'P' ? 'primary' : Number(c[1]) <= 3 ? 'lower_secondary' : 'upper_secondary');
const SORT = (c) => (c[0] === 'K' ? 0 : c[0] === 'P' ? 3 : 9) + Number(c[1]);

const PREFIXES = ['เด็กชาย', 'เด็กหญิง', 'นางสาว', 'นาย', 'นาง', 'ด.ช.', 'ด.ญ.', 'น.ส.', 'ดช.', 'ดญ.'];
export function splitName(v) {
  let s = str(v).replace(/\s+/g, ' ');
  let prefix = null;
  for (const p of PREFIXES) if (s.startsWith(p)) { prefix = p; s = s.slice(p.length).trim(); break; }
  const i = s.indexOf(' ');
  const first = i < 0 ? s : s.slice(0, i), last = i < 0 ? '' : s.slice(i + 1).trim();
  const gender = /^(เด็กชาย|นาย|ด\.?ช\.)/.test(prefix || '') ? 'M' : /^(เด็กหญิง|นาง|ด\.?ญ\.|น\.ส\.)/.test(prefix || '') ? 'F' : null;
  return { prefix, first, last, gender };
}
const WEEKDAY = { 'จันทร์': 1, 'อังคาร': 2, 'พุธ': 3, 'พฤหัส': 4, 'พฤหัสบดี': 4, 'ศุกร์': 5, 'เสาร์': 6, 'อาทิตย์': 7 };
const weekdayOf = (v) => WEEKDAY[str(v).replace(/^วัน/, '')] || (/^[1-7]$/.test(str(v)) ? Number(v) : null);
const SLOT_LETTER = { j: 0, A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, I: 9 };
const slotOf = (v) => { const s = str(v); return s in SLOT_LETTER ? SLOT_LETTER[s] : /^\d{1,2}$/.test(s) && Number(s) >= 1 && Number(s) <= 12 ? Number(s) : null; };
const https = (v) => (/^https:\/\/[^\s"'<>]+$/.test(str(v)) ? str(v) : null);
const email = (v) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str(v)) ? str(v).toLowerCase() : null);

const ROLE_WORDS = [
  [/ผู้บริหาร|ผอ|รอง/, 'director'], [/ทะเบียน/, 'registrar'], [/ตารางสอน/, 'timetable'], [/กิจการ|ปกครอง|วินัย/, 'discipline'],
  [/ประตู|สาย|กักแถว|สภานักเรียน/, 'gate'], [/อนุมัติ/, 'goodness_approver'], [/วัดผล/, 'measurement'], [/เว็บไซต์/, 'web'],
  [/หัวหน้า(กลุ่ม)?สาระ/, 'subject_head'], [/แนะแนว/, 'guidance'], [/ชุมนุม/, 'club_admin'], [/ขยะ/, 'waste'], [/บุคคล/, 'hr'],
  [/ธุรการ|ประชาสัมพันธ์|ข่าว|สารบรรณ/, 'news'], [/ผู้ดูแลระบบ|แอดมิน|admin/i, 'admin'],
];
const LEAVE_KIND = (v) => (/ราชการ/.test(v) ? 'official' : /ป่วย/.test(v) ? 'sick' : /กิจ/.test(v) ? 'personal' : 'other');
const LEAVE_STATUS = (v) => (/ไม่อนุมัติ|ไม่เห็นชอบ/.test(v) ? 'rejected' : /ยกเลิก/.test(v) ? 'cancelled' : /อนุมัติ/.test(v) ? 'approved'
  : /เห็นชอบ/.test(v) ? 'endorsed' : /^รับทราบ/.test(v) ? 'acknowledged' : 'pending');
const HR_STATUS = (v) => (/ย้ายออก/.test(v) ? 'moved' : /เกษียณ/.test(v) ? 'retired' : /ลาออก|เสียชีวิต|ถังขยะ/.test(v) ? 'left' : 'active');

function table(rows, need) {
  // แถวแรกเป็นหัวตาราง คืนฟังก์ชันอ่านคอลัมน์ตามชื่อ
  const head = (rows[0] || []).map((h) => str(h));
  const idx = {};
  for (const [k, names] of Object.entries(need)) {
    const i = head.findIndex((h) => names.some((n) => (n instanceof RegExp ? n.test(h) : h === n)));
    idx[k] = i;
  }
  return { idx, rows: rows.slice(1).map((r, i) => ({ line: i + 2, get: (k) => (idx[k] >= 0 ? r[idx[k]] : null) })) };
}

// ---------------------------------------------------------------- ตัวย้าย
export function migrate({ main, good = null, term: termArg = null, starts = null, ends = null, now = new Date() }) {
  const sql = [];
  const steps = [];
  let cur = null;
  const step = (title) => { cur = { no: steps.length + 1, title, count: 0, skipped: 0, warnings: [] }; steps.push(cur); return cur; };
  const warn = (msg) => { cur.skipped++; if (cur.warnings.length < 30) cur.warnings.push(msg); };
  const emit = (s) => sql.push(s);
  const bulk = (tbl, cols, rows) => {
    let buf = [], size = 0;
    const flush = () => { if (buf.length) emit(`INSERT INTO ${tbl} (${cols.join(', ')}) VALUES\n${buf.join(',\n')};`); buf = []; size = 0; };
    for (const r of rows) { const t = `(${r.map(q).join(', ')})`; if (size + t.length > 80000) flush(); buf.push(t); size += t.length + 2; }
    flush();
  };
  const tab = (name) => main.get(name) || null;

  // ---- 1
  const s1 = step('ตรวจไฟล์และแท็บที่ใช้');
  const NEED = ['Setting', 'DbTe', '2DbStu'];
  const OPTIONAL = ['config', 'hr_staff', 'roles', 'holiday', 'table', 'check0', 'leave', 'substitute'];
  for (const t of NEED) if (!tab(t)) throw new Error(`ไม่พบแท็บ ${t} ในไฟล์ระบบหลัก (ต้องเป็นไฟล์ที่ดาวน์โหลดจากชีต 22term2)`);
  for (const t of OPTIONAL) if (!tab(t)) warn(`ไม่พบแท็บ ${t} ขั้นที่ใช้แท็บนี้จะข้าม`);
  if (good && !good.get('scorelogs')) warn('ไฟล์บันทึกความดีไม่มีแท็บ scorelogs ข้ามการย้ายคะแนนความดี');
  s1.count = NEED.length + OPTIONAL.filter((t) => tab(t)).length;

  emit('PRAGMA defer_foreign_keys = on;');
  const STAGE_TABLES = ['_mig_staff', '_mig_students', '_mig_tt', '_mig_marks', '_mig_good'];
  for (const t of STAGE_TABLES) emit(`DROP TABLE IF EXISTS ${t};`);

  // ---- 2 ภาคเรียน
  const s2 = step('ภาคเรียน');
  const setting = new Map((tab('Setting') || []).map((r) => [str(r[0]), r[1]]));
  const tstr = str(termArg || setting.get('ภาคเรียน/ปีการศึกษา'));
  const tm = tstr.match(/^([123])\s*\/\s*(25\d\d)$/);
  if (!tm) throw new Error(`อ่านภาคเรียนไม่ได้ (${tstr || 'ว่าง'}) ใส่ --term เช่น --term 2/2569`);
  const termNo = Number(tm[1]), yearBe = Number(tm[2]), yCE = yearBe - 543;
  const TERM = `(SELECT id FROM academic_terms WHERE year_be = ${yearBe} AND term_no = ${termNo})`;
  // วันในเช็คชื่อ: ภาคเรียน 2 เดือน 1-4 เป็นปีถัดไป
  const yearFor = (month) => (termNo === 2 && month <= 4 ? yCE + 1 : yCE);
  const defStart = termNo === 1 ? `${yCE}-05-16` : `${yCE}-11-01`;
  const defEnd = termNo === 1 ? `${yCE}-10-10` : `${yCE + 1}-03-31`;

  // ---- อ่านวันที่ในแท็บเช็คชื่อก่อน เพื่อใช้กำหนดช่วงภาคเรียน
  const c0 = tab('check0') || [];
  const dayCols = [];
  for (let c = 2; c < Math.max(c0[2]?.length || 0, c0[3]?.length || 0); c++) {
    const dv = c0[2]?.[c], mv = c0[3]?.[c];
    let d = typeof dv === 'string' ? isoDate(dv) : null;
    if (!d && dv != null && mv != null && Number(dv) >= 1 && Number(dv) <= 31 && Number(mv) >= 1 && Number(mv) <= 12)
      d = `${yearFor(Number(mv))}-${pad(Number(mv))}-${pad(Number(dv))}`;
    if (d && validDate(d)) dayCols.push([c, d]);
  }
  const seenDates = dayCols.map(([, d]) => d).sort();
  const termStart = starts || [defStart, seenDates[0]].filter(Boolean).sort()[0];
  const termEnd = ends || [defEnd, seenDates.at(-1)].filter(Boolean).sort().at(-1);
  if (!validDate(termStart) || !validDate(termEnd) || termEnd < termStart) throw new Error('วันเปิด/ปิดภาคเรียนไม่ถูกต้อง');
  emit(`INSERT INTO academic_terms (year_be, term_no, starts_on, ends_on, is_current) VALUES (${yearBe}, ${termNo}, ${q(termStart)}, ${q(termEnd)}, 0)
  ON CONFLICT(year_be, term_no) DO NOTHING;`);
  emit(`UPDATE academic_terms SET is_current = 1 WHERE id = ${TERM} AND NOT EXISTS (SELECT 1 FROM academic_terms WHERE is_current = 1);`);
  s2.count = 1;
  s2.info = `${termNo}/${yearBe} (${termStart} ถึง ${termEnd})`;

  // ---- 3 ระดับชั้นและห้องเรียน
  const s3 = step('ระดับชั้นและห้องเรียน');
  const rooms = new Map();
  const addRoom = (v) => { const r = parseRoom(v); if (r) rooms.set(r.label, r); return r; };
  const stuT = table(tab('2DbStu'), { id: ['id'], cls: ['stuclass'], num: ['num'], name: ['name'], img: ['imageUrl'], nick: ['nickname'] });
  for (const r of stuT.rows) addRoom(r.get('cls'));
  for (const r of c0.slice(5)) addRoom(r[1]);
  const ttRows = tab('table') || [];
  for (const r of ttRows.slice(1)) addRoom(r[5]);
  const grades = new Map([...rooms.values()].map((r) => [r.grade_code, r.grade_label]));
  if (grades.size) bulk('grade_levels', ['code', 'label', 'stage', 'sort_order'], [...grades].map(([c, l]) => [c, l, STAGE(c), SORT(c)]).map((r) => r))
  ;
  // ห้ามทับระดับชั้นที่โรงเรียนตั้งไว้แล้ว
  if (grades.size) sql[sql.length - 1] = sql[sql.length - 1].replace(/;$/, '\nON CONFLICT(code) DO NOTHING;');
  if (rooms.size) {
    bulk('classrooms', ['term_id', 'grade_code', 'room_no', 'label'], [...rooms.values()].sort((a, b) => a.label.localeCompare(b.label, 'th', { numeric: true })).map((r) => [0, r.grade_code, r.room_no, r.label]));
    // term_id ใส่ 0 ไว้ก่อนแล้วแทนด้วยภาคเรียนจริง (ใช้ชื่อร่วมกับ ON CONFLICT)
    sql[sql.length - 1] = sql[sql.length - 1].replace(/\(0, /g, `(${TERM}, `).replace(/;$/, '\nON CONFLICT(term_id, grade_code, room_no) DO NOTHING;');
  }
  s3.count = rooms.size;
  s3.info = `${grades.size} ระดับชั้น`;
  const ROOM = (label) => `(SELECT id FROM classrooms WHERE term_id = ${TERM} AND label = ${q(label)})`;

  // ---- 4 คาบและเวลา
  const s4 = step('คาบและเวลา');
  const slots = [];
  for (const r of (tab('config') || []).slice(1)) {
    const slot = slotOf(r[0]);
    const t = str(r[2]).match(/^(\d{1,2})[.:](\d{2})\s*-\s*(\d{1,2})[.:](\d{2})$/);
    if (slot == null || !t) continue;
    slots.push([slot, str(r[1]) || (slot ? `คาบ ${slot}` : 'เข้าแถว'), `${pad(t[1])}:${t[2]}`, `${pad(t[3])}:${t[4]}`]);
  }
  // ตกลงกับโรงเรียนแล้ว (11 ธ.ค. 2569): คาบ 2 คือ 09.20 ถึง 10.10
  const p2 = slots.find((s) => s[0] === 2);
  if (p2 && (p2[2] !== '09:20' || p2[3] !== '10:10')) { warn(`คาบ 2 ในไฟล์เป็น ${p2[2]}-${p2[3]} ใช้ 09:20-10:10 ตามที่ตกลงไว้`); p2[2] = '09:20'; p2[3] = '10:10'; }
  for (const s of slots) emit(`INSERT INTO period_slots (term_id, slot, label, starts, ends) VALUES (${TERM}, ${s[0]}, ${q(s[1])}, ${q(s[2])}, ${q(s[3])})
  ON CONFLICT(term_id, slot) DO UPDATE SET label = excluded.label, starts = excluded.starts, ends = excluded.ends;`);
  s4.count = slots.length;

  // ---- 5 กลุ่มสาระ
  const s5 = step('กลุ่มสาระ');
  const teT = table(tab('DbTe'), { id: ['id'], name: ['name'], group: ['group'], phone: ['phone'], email: ['email'], position: ['position'], adv: ['advisorclass'], img: ['imageUrl'] });
  const groups = [...new Set(teT.rows.map((r) => nz(r.get('group'))).filter(Boolean).map((g) => g.slice(0, 60)))];
  groups.forEach((g, i) => emit(`INSERT OR IGNORE INTO subject_groups (code, label, sort_order) VALUES (${q(g)}, ${q(g)}, ${i + 1});`));
  s5.count = groups.length;

  // ---- 6 ครูและบุคลากร
  const s6 = step('ครูและบุคลากร');
  const staff = new Map();
  const emails = new Set();
  for (const r of teT.rows) {
    const code = nz(r.get('id')), name = nz(r.get('name'));
    if (!code && !name) continue;
    if (!code || !name) { warn(`DbTe แถว ${r.line}: ไม่มีรหัสครูหรือชื่อ`); continue; }
    if (staff.has(code.toLowerCase())) { warn(`DbTe แถว ${r.line}: รหัสครู ${code} ซ้ำ ใช้แถวแรก`); continue; }
    let em = email(r.get('email'));
    if (em && emails.has(em)) { warn(`DbTe แถว ${r.line}: อีเมลซ้ำกับครูคนอื่น ไม่ได้ใส่อีเมล`); em = null; }
    if (em) emails.add(em);
    if (!em) warn(`DbTe แถว ${r.line}: รหัสครู ${code} ไม่มีอีเมล ผู้ดูแลส่งลิงก์เชิญหลังเพิ่มอีเมล`);
    staff.set(code.toLowerCase(), { line: r.line, code, name, email: em, group: nz(r.get('group'))?.slice(0, 60) || null, position: nz(r.get('position')), phone: nz(r.get('phone')), photo: https(r.get('img')), adv: str(r.get('adv')) });
  }
  // ครูที่ยังไม่มีในฐาน (เทียบรหัสครูก่อน แล้วจึงอีเมล) สร้างเป็นผู้ใช้รอรับคำเชิญ
  for (const s of staff.values()) {
    const match = `COALESCE((SELECT user_id FROM staff_profiles WHERE staff_code = ${q(s.code)} COLLATE NOCASE)${s.email ? `, (SELECT id FROM users WHERE email = ${q(s.email)} COLLATE NOCASE)` : ', NULL'})`;
    emit(`INSERT INTO users (kind, display_name, email, status) SELECT 'staff', ${q(s.name)}, ${q(s.email)}, 'invited' WHERE ${match} IS NULL;`);
    const uid = `COALESCE(${match.slice(9, -1)}, (SELECT MAX(id) FROM users WHERE kind = 'staff' AND display_name = ${q(s.name)}))`;
    emit(`INSERT INTO staff_profiles (user_id, staff_code, position, phone, photo_url, group_code) SELECT ${uid.replace(/^COALESCE\(/, 'COALESCE(')}, ${q(s.code)}, ${q(s.position)}, ${q(s.phone)}, ${q(s.photo)}, ${q(s.group)}
  ON CONFLICT(user_id) DO UPDATE SET staff_code = excluded.staff_code, position = COALESCE(excluded.position, position),
    phone = COALESCE(excluded.phone, phone), photo_url = COALESCE(excluded.photo_url, photo_url), group_code = COALESCE(excluded.group_code, group_code);`);
  }
  const STAFF = (code) => `(SELECT user_id FROM staff_profiles WHERE staff_code = ${q(code)} COLLATE NOCASE)`;
  const knownStaff = (code) => staff.has(str(code).toLowerCase());
  emit(`INSERT OR IGNORE INTO user_roles (user_id, role_key) SELECT user_id, 'teacher' FROM staff_profiles WHERE staff_code IN (${[...staff.values()].map((s) => q(s.code)).join(', ') || "''"});`);
  s6.count = staff.size;

  // ---- 7 สถานะบุคลากร
  const s7 = step('สถานะและข้อมูลงานบุคคล');
  const hrT = table(tab('hr_staff') || [[]], { code: ['รหัสครู'], status: ['สถานะ'], eff: ['วันที่มีผล'], emp: ['ประเภทบุคลากร'], rank: ['วิทยฐานะ'], pno: ['เลขที่ตำแหน่ง'], qual: ['วุฒิการศึกษา'], major: ['วิชาเอก'], div: ['ฝ่าย/งาน'], trash: ['ย้ายเข้าถังขยะเมื่อ'] });
  for (const r of hrT.rows) {
    const code = nz(r.get('code'));
    if (!code) continue;
    if (!knownStaff(code)) { warn(`hr_staff แถว ${r.line}: ไม่พบรหัสครู ${code} ใน DbTe`); continue; }
    const st = nz(r.get('trash')) ? 'left' : HR_STATUS(str(r.get('status')));
    const eff = isoDate(r.get('eff'));
    emit(`UPDATE staff_profiles SET employment = ${q(nz(r.get('emp')))}, academic_rank = ${q(nz(r.get('rank')))}, position_no = ${q(nz(r.get('pno')))}, qualification = ${q(nz(r.get('qual')))},
    major = ${q(nz(r.get('major')))}, division = ${q(nz(r.get('div')))}, hr_status = ${q(st)}, hr_effective_on = ${q(eff)}, hr_updated_at = datetime('now') WHERE user_id = ${STAFF(code)};`);
    if (st !== 'active') emit(`UPDATE users SET status = 'disabled' WHERE id = ${STAFF(code)};`);
    s7.count++;
  }

  // ---- 8 บทบาท
  const s8 = step('บทบาทและสิทธิ์');
  const roT = table(tab('roles') || [[]], { code: ['รหัสครู'], role: ['บทบาท'] });
  const roleRows = new Set();
  for (const r of roT.rows) {
    const code = nz(r.get('code')), role = str(r.get('role'));
    if (!code || !role) continue;
    if (!knownStaff(code)) { warn(`roles แถว ${r.line}: ไม่พบรหัสครู ${code}`); continue; }
    const keys = ROLE_WORDS.filter(([re]) => re.test(role)).map(([, k]) => k).filter((k) => k !== 'admin');
    if (/การเงิน/.test(role)) { warn(`roles แถว ${r.line}: บทบาท "${role}" ใช้กับสลิปเงินเดือนซึ่งยังอยู่ระบบเดิม ไม่ได้ย้าย`); continue; }
    if (!keys.length) { warn(`roles แถว ${r.line}: ไม่รู้จักบทบาท "${role}" ผู้ดูแลตั้งเองในหน้าผู้ใช้`); continue; }
    for (const k of keys) roleRows.add(`${code}\u0000${k}`);
  }
  for (const x of roleRows) { const [code, k] = x.split('\u0000'); emit(`INSERT OR IGNORE INTO user_roles (user_id, role_key) SELECT ${STAFF(code)}, ${q(k)} WHERE ${STAFF(code)} IS NOT NULL;`); }
  s8.count = roleRows.size;
  s8.info = 'ผู้ดูแลระบบไม่ย้าย ให้ผู้ดูแลตั้งเองในหน้าผู้ใช้';

  // ---- 9 ครูที่ปรึกษา
  const s9 = step('ครูที่ปรึกษา');
  for (const s of staff.values()) {
    for (const part of s.adv.split(/[,\s]+/).filter(Boolean)) {
      if (/^ม\.?0\/0$/.test(part)) continue;
      const room = parseRoom(part);
      if (!room || !rooms.has(room.label)) { warn(`DbTe แถว ${s.line}: ไม่พบห้องที่ปรึกษา ${part}`); continue; }
      emit(`INSERT OR IGNORE INTO classroom_teachers (classroom_id, user_id) SELECT ${ROOM(room.label)}, ${STAFF(s.code)};`);
      s9.count++;
    }
  }

  // ---- 10 นักเรียน
  const s10 = step('นักเรียนและเลขที่');
  const students = new Map();
  for (const r of stuT.rows) {
    const code = str(r.get('id')).replace(/\.0$/, '');
    if (!code) continue;
    if (!/^[0-9A-Za-z-]{1,20}$/.test(code)) { warn(`2DbStu แถว ${r.line}: เลขประจำตัวไม่ถูกต้อง`); continue; }
    if (students.has(code)) { warn(`2DbStu แถว ${r.line}: เลขประจำตัว ${code} ซ้ำ ใช้แถวแรก`); continue; }
    const room = parseRoom(r.get('cls'));
    if (!room) { warn(`2DbStu แถว ${r.line}: ไม่พบห้อง "${str(r.get('cls'))}" (${code})`); continue; }
    const n = splitName(r.get('name'));
    if (!n.first) { warn(`2DbStu แถว ${r.line}: ไม่มีชื่อ (${code})`); continue; }
    if (!n.last) warn(`2DbStu แถว ${r.line}: ไม่มีนามสกุล (${code}) ใส่ไว้ว่าง`);
    const num = Number(r.get('num'));
    students.set(code, [code, n.prefix, n.first, n.last || '-', n.gender, nz(r.get('nick'))?.slice(0, 40) || null, https(r.get('img')), room.label, Number.isInteger(num) && num > 0 ? num : null]);
  }
  emit('CREATE TABLE _mig_students (code TEXT PRIMARY KEY, prefix TEXT, first TEXT, last TEXT, gender TEXT, nickname TEXT, photo TEXT, label TEXT, number INTEGER);');
  bulk('_mig_students', ['code', 'prefix', 'first', 'last', 'gender', 'nickname', 'photo', 'label', 'number'], [...students.values()]);
  emit(`INSERT INTO students (student_code, prefix, first_name, last_name, gender, nickname, photo_url)
  SELECT code, prefix, first, last, gender, nickname, photo FROM _mig_students WHERE true
  ON CONFLICT(student_code) DO UPDATE SET prefix = excluded.prefix, first_name = excluded.first_name, last_name = excluded.last_name,
    gender = COALESCE(excluded.gender, gender), nickname = COALESCE(excluded.nickname, nickname), photo_url = COALESCE(excluded.photo_url, photo_url), status = 'active';`);
  emit(`INSERT INTO enrollments (student_id, term_id, classroom_id, number)
  SELECT s.id, c.term_id, c.id, m.number FROM _mig_students m JOIN students s ON s.student_code = m.code JOIN classrooms c ON c.term_id = ${TERM} AND c.label = m.label WHERE true
  ON CONFLICT(student_id, term_id) DO UPDATE SET classroom_id = excluded.classroom_id, number = excluded.number;`);
  s10.count = students.size;

  // ---- 11 วันหยุด
  const s11 = step('วันหยุด');
  const hoT = table(tab('holiday') || [[]], { start: [/^วันที่เริ่ม/], end: [/^วันที่สิ้นสุด/], label: ['ชื่อวันหยุด'], scope: [/^ห้อง\/ระดับ/], status: [/^สถานะ/], src: [/^ที่มา/] });
  for (const r of hoT.rows) {
    const d = isoDate(r.get('start'));
    if (!d && !nz(r.get('label'))) continue;
    if (/ยกเลิก/.test(str(r.get('status')))) continue;
    if (!validDate(d) || !nz(r.get('label'))) { warn(`holiday แถว ${r.line}: วันที่หรือชื่อวันหยุดไม่ถูกต้อง`); continue; }
    if (d < termStart || d > termEnd) continue; // วันหยุดนอกภาคเรียนนี้
    let e = isoDate(r.get('end'));
    if (e && (!validDate(e) || e < d)) { warn(`holiday แถว ${r.line}: วันสิ้นสุดไม่ถูกต้อง ใช้วันเดียว`); e = null; }
    const scope = str(r.get('scope'));
    const room = parseRoom(scope), grade = gradeOf(scope);
    const [kind, ref] = room ? ['classroom', room.label] : grade ? ['grade', grade.code] : ['all', null];
    if (scope && kind === 'all') warn(`holiday แถว ${r.line}: ไม่รู้จักขอบเขต "${scope}" ใช้ทั้งโรงเรียน`);
    emit(`INSERT INTO holidays (term_id, on_date, label, ends_on, scope_kind, scope_ref, source) VALUES (${TERM}, ${q(d)}, ${q(str(r.get('label')).slice(0, 120))}, ${q(e && e !== d ? e : null)}, ${q(kind)}, ${q(ref)}, 'legacy')
  ON CONFLICT(term_id, on_date) DO NOTHING;`);
    s11.count++;
  }

  // ---- 12 ตารางสอน
  const s12 = step('รายวิชาและตารางสอน');
  const ttT = table(ttRows, { code: ['รหัสครู'], day: [/^วัน/], slot: [/^คาบเรียน/], subj: [/^รหัสวิชา/], cls: [/^ชั้นเรียน/], place: [/^ห้องเรียน/], sname: ['ชื่อวิชา'] });
  const subjects = new Map();
  const tt = new Map();
  for (const r of ttT.rows) {
    const wd = weekdayOf(r.get('day')), slot = slotOf(r.get('slot'));
    if (!wd && !nz(r.get('cls'))) continue; // แถวว่าง
    const room = parseRoom(r.get('cls'));
    const tcode = nz(r.get('code'));
    if (!wd || !slot || !room) { warn(`table แถว ${r.line}: วัน คาบ หรือห้องไม่ถูกต้อง`); continue; }
    if (tcode && !knownStaff(tcode)) { warn(`table แถว ${r.line}: ไม่พบรหัสครู ${tcode} ใส่คาบไว้โดยไม่มีครู`); }
    const scode = nz(r.get('subj'))?.slice(0, 30) || null;
    if (scode && !subjects.has(scode)) subjects.set(scode, [scode, nz(r.get('sname'))?.slice(0, 120) || scode, room.grade_code]);
    const t = tcode && knownStaff(tcode) ? staff.get(tcode.toLowerCase()).code : null;
    const key = `${wd}|${slot}|${room.label}|${t || ''}`;
    if (tt.has(key)) continue; // คาบเดียวกันซ้ำ (เช่น สอนร่วมที่บันทึกสองแถว)
    tt.set(key, [wd, slot, room.label, scode, t, nz(r.get('place'))?.slice(0, 60) || null]);
  }
  for (const [code, name, gcode] of subjects.values())
    emit(`INSERT INTO subjects (term_id, code, name, grade_code) VALUES (${TERM}, ${q(code)}, ${q(name)}, ${q(gcode)}) ON CONFLICT(term_id, code) DO NOTHING;`);
  emit('CREATE TABLE _mig_tt (weekday INTEGER, slot INTEGER, label TEXT, subj TEXT, tcode TEXT, place TEXT);');
  bulk('_mig_tt', ['weekday', 'slot', 'label', 'subj', 'tcode', 'place'], [...tt.values()]);
  emit(`INSERT OR IGNORE INTO timetable_entries (term_id, weekday, slot, classroom_id, subject_id, teacher_id, place)
  SELECT c.term_id, m.weekday, m.slot, c.id, sj.id, sp.user_id, m.place
    FROM _mig_tt m JOIN classrooms c ON c.term_id = ${TERM} AND c.label = m.label
    LEFT JOIN subjects sj ON sj.term_id = c.term_id AND sj.code = m.subj
    LEFT JOIN staff_profiles sp ON sp.staff_code = m.tcode COLLATE NOCASE;`);
  s12.count = tt.size;
  s12.info = `${subjects.size} รายวิชา`;

  // ---- 13 เช็คชื่อ
  const s13 = step('ประวัติเช็คชื่อ (เข้าแถวและรายคาบ)');
  const marks = [];
  const missing = new Set();
  let badCells = 0;
  for (const r of c0.slice(5)) {
    const code = str(r[0]).replace(/\.0$/, '');
    if (!code) continue;
    const st = students.get(code);
    if (!st) { missing.add(code); continue; }
    for (const [c, d] of dayCols) {
      const cell = str(r[c]);
      if (!cell) continue;
      const parts = [...cell.matchAll(/([jA-I])([1-7])/g)];
      if (!parts.length || parts.map((m) => m[0]).join('') !== cell.replace(/\s/g, '')) badCells++;
      for (const m of parts) marks.push([code, st[7], d, SLOT_LETTER[m[1]], Number(m[2])]);
    }
  }
  if (missing.size) warn(`check0: ${missing.size} เลขประจำตัวไม่มีใน 2DbStu (เช่น นักเรียนที่ย้ายออก) ข้ามประวัติของคนกลุ่มนี้`);
  if (badCells) warn(`check0: ${badCells} ช่องมีข้อความที่ไม่ใช่รหัสเช็คชื่อ อ่านเฉพาะส่วนที่ถูกต้อง`);
  if (c0.length && !dayCols.length) warn('check0: อ่านวันที่ในแถว 3-4 ไม่ได้ ข้ามประวัติเช็คชื่อ');
  emit('CREATE TABLE _mig_marks (code TEXT, label TEXT, on_date TEXT, slot INTEGER, v INTEGER);');
  bulk('_mig_marks', ['code', 'label', 'on_date', 'slot', 'v'], marks);
  emit(`INSERT OR IGNORE INTO attendance_sessions (classroom_id, on_date, slot, taken_at, timetable_entry_id)
  SELECT c.id, m.on_date, m.slot, m.on_date || ' 00:00:00',
    (SELECT MIN(t.id) FROM timetable_entries t WHERE t.term_id = c.term_id AND t.classroom_id = c.id AND t.slot = m.slot
       AND t.weekday = CAST(strftime('%w', m.on_date) AS INTEGER) AND m.slot > 0)
    FROM (SELECT DISTINCT label, on_date, slot FROM _mig_marks) m JOIN classrooms c ON c.term_id = ${TERM} AND c.label = m.label;`);
  emit(`INSERT OR IGNORE INTO attendance_marks (session_id, student_id, code, marked_at, client_op_id)
  SELECT a.id, s.id, m.v, m.on_date || ' 00:00:00', 'legacy'
    FROM _mig_marks m JOIN students s ON s.student_code = m.code
    JOIN classrooms c ON c.term_id = ${TERM} AND c.label = m.label
    JOIN attendance_sessions a ON a.classroom_id = c.id AND a.on_date = m.on_date AND a.slot = m.slot;`);
  s13.count = marks.length;
  s13.info = `${dayCols.length} วัน`;

  // ---- 14 ลา ไปราชการ และสอนแทน
  const s14 = step('ลา ไปราชการ และสอนแทน');
  const lvT = table(tab('leave') || [[]], { code: ['รหัสครู'], at: ['เวลาแจ้ง'], kind: ['ประเภท'], subj: [/^เรื่อง/], start: ['วันที่เริ่ม'], end: ['วันที่สิ้นสุด'], slots: [/^คาบ/], status: ['สถานะ'], note: ['หมายเหตุผู้พิจารณา'] });
  let nLeave = 0;
  for (const r of lvT.rows) {
    const code = nz(r.get('code'));
    if (!code) continue;
    if (!knownStaff(code)) { warn(`leave แถว ${r.line}: ไม่พบรหัสครู ${code}`); continue; }
    const s = isoDate(r.get('start'));
    let e = isoDate(r.get('end')) || s;
    if (!validDate(s) || !validDate(e)) { warn(`leave แถว ${r.line}: วันที่ไม่ถูกต้อง`); continue; }
    if (e < s) { warn(`leave แถว ${r.line}: วันสิ้นสุดก่อนวันเริ่ม ใช้วันเริ่มวันเดียว`); e = s; }
    const sl = str(r.get('slots')).split(/[,\s]+/).map(slotOf).filter((x) => x);
    const subject = (nz(r.get('subj')) || str(r.get('kind')) || 'ลา').slice(0, 200);
    const created = isoDate(r.get('at')) || s;
    emit(`INSERT INTO requests (term_id, kind, user_id, leave_kind, subject, starts_on, ends_on, slot_from, slot_to, status, note, created_by, created_at)
  SELECT ${TERM}, 'staff_leave', ${STAFF(code)}, ${q(LEAVE_KIND(str(r.get('kind'))))}, ${q(subject)}, ${q(s)}, ${q(e)}, ${sl.length ? Math.min(...sl) : 'NULL'}, ${sl.length ? Math.max(...sl) : 'NULL'}, ${q(LEAVE_STATUS(str(r.get('status'))))}, ${q(nz(r.get('note'))?.slice(0, 500) || null)}, ${STAFF(code)}, ${q(created)}
  WHERE NOT EXISTS (SELECT 1 FROM requests WHERE kind = 'staff_leave' AND user_id = ${STAFF(code)} AND starts_on = ${q(s)} AND ends_on = ${q(e)} AND subject = ${q(subject)});`);
    nLeave++;
  }
  const sbT = table(tab('substitute') || [[]], { date: ['วันที่สอน'], slot: ['คาบ'], cls: ['ห้อง'], owner: ['รหัสครูเจ้าของคาบ'], sub: ['รหัสครูสอนแทน'], note: ['หมายเหตุ'], by: [/^ผู้มอบหมาย/], src: ['ที่มา'], status: ['สถานะ'] });
  let nSub = 0;
  for (const r of sbT.rows) {
    const d = isoDate(r.get('date')), slot = slotOf(r.get('slot')), room = parseRoom(r.get('cls'));
    const owner = nz(r.get('owner')), sub = nz(r.get('sub'));
    if (!d && !owner) continue;
    if (!validDate(d) || !slot || !room || !owner || !sub) { warn(`substitute แถว ${r.line}: ข้อมูลไม่ครบ`); continue; }
    if (!knownStaff(owner) || !knownStaff(sub)) { warn(`substitute แถว ${r.line}: ไม่พบรหัสครู`); continue; }
    if (owner.toLowerCase() === sub.toLowerCase()) { warn(`substitute แถว ${r.line}: ครูเจ้าของคาบกับครูสอนแทนเป็นคนเดียวกัน`); continue; }
    const status = /ยกเลิก/.test(str(r.get('status'))) ? 'cancelled' : /สอนแล้ว/.test(str(r.get('status'))) ? 'taught' : 'assigned';
    const src = /เอง/.test(str(r.get('src'))) ? 'self' : 'assigned';
    const entry = `(SELECT t.id FROM timetable_entries t WHERE t.term_id = ${TERM} AND t.classroom_id = ${ROOM(room.label)} AND t.slot = ${slot}
      AND t.weekday = CAST(strftime('%w', ${q(d)}) AS INTEGER) ORDER BY (t.teacher_id = ${STAFF(owner)}) DESC, t.id LIMIT 1)`;
    emit(`INSERT OR IGNORE INTO substitutions (term_id, on_date, timetable_entry_id, owner_id, substitute_id, source, status, note, seen_at)
  SELECT ${TERM}, ${q(d)}, ${entry}, ${STAFF(owner)}, ${STAFF(sub)}, ${q(src)}, ${q(status)}, ${q(nz(r.get('note'))?.slice(0, 300) || null)}, CASE WHEN ${q(status)} = 'taught' THEN ${q(d)} END
  WHERE ${entry} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM substitutions x WHERE x.on_date = ${q(d)} AND x.timetable_entry_id = ${entry} AND x.owner_id IS ${STAFF(owner)} AND x.substitute_id IS ${STAFF(sub)} AND x.status = ${q(status)});`);
    nSub++;
  }
  s14.count = nLeave + nSub;
  s14.info = `ลา/ไปราชการ ${nLeave} รายการ สอนแทน ${nSub} คาบ (คาบที่ไม่พบในตารางสอนจะข้าม)`;

  // ---- 15 ความดี
  const s15 = step('รายการและคะแนนความดี');
  if (good && good.get('scorelogs')) {
    const items = new Map();
    for (const r of (good.get('Scores') || []).slice(1)) {
      const code = str(r[0]).toUpperCase(), label = nz(r[2]), pts = Math.abs(Number(r[3]) || 0);
      if (!/^[PN]\d{1,3}$/.test(code) || !label) continue;
      items.set(code, [code, label.slice(0, 120), pts, nz(r[1])?.slice(0, 40) || 'star']);
    }
    let sort = 100;
    for (const [code, label, pts, icon] of items.values())
      emit(`INSERT INTO good_items (kind, label, points, icon, legacy_code, sort_order) SELECT ${q(code[0])}, ${q(label)}, ${code[0] === 'N' ? -pts : pts}, ${q(icon)}, ${q(code)}, ${sort++} WHERE NOT EXISTS (SELECT 1 FROM good_items WHERE legacy_code = ${q(code)});`);
    if (items.size) emit("UPDATE good_items SET enabled = 0 WHERE legacy_code IS NULL AND category = 'general' AND id NOT IN (SELECT item_id FROM good_logs WHERE item_id IS NOT NULL);");
    const glT = table(good.get('scorelogs'), { id: ['idLog'], te: ['idTe'], stu: ['idStu'], sc: ['idSc'], date: ['date'], p: ['pointP'], n: ['pointN'] });
    const rows = [];
    for (const r of glT.rows) {
      const stu = str(r.get('stu')).replace(/\.0$/, ''), sc = str(r.get('sc')).toUpperCase();
      if (!stu && !sc) continue;
      if (!students.has(stu)) { warn(`scorelogs แถว ${r.line}: ไม่พบเลขประจำตัว ${stu || '(ว่าง)'}`); continue; }
      const d = isoDate(r.get('date'));
      if (!validDate(d)) { warn(`scorelogs แถว ${r.line}: วันที่ไม่ถูกต้อง`); continue; }
      const p = Number(r.get('p')) || 0, n = Number(r.get('n')) || 0;
      const points = p - Math.abs(n);
      if (!points) { warn(`scorelogs แถว ${r.line}: คะแนนเป็น 0`); continue; }
      const te = nz(r.get('te'));
      rows.push([str(r.get('id')) || String(r.line), stu, sc || null, items.get(sc)?.[1] || sc || 'ความดี', points, d, te && knownStaff(te) ? staff.get(te.toLowerCase()).code : null]);
    }
    emit('CREATE TABLE _mig_good (log TEXT, code TEXT, sc TEXT, label TEXT, points INTEGER, on_date TEXT, tcode TEXT);');
    bulk('_mig_good', ['log', 'code', 'sc', 'label', 'points', 'on_date', 'tcode'], rows);
    // รันซ้ำ: แทนที่คะแนนที่ย้ายรอบก่อนของภาคเรียนนี้ (คะแนนที่ครูบันทึกในระบบใหม่ไม่ถูกแตะ)
    emit(`DELETE FROM good_logs WHERE source = 'legacy' AND term_id = ${TERM}
  AND id NOT IN (SELECT good_log_id FROM discipline_cases WHERE good_log_id IS NOT NULL) AND id NOT IN (SELECT good_log_id FROM waste_tx WHERE good_log_id IS NOT NULL);`);
    emit(`INSERT INTO good_logs (term_id, student_id, item_id, label, points, note, on_date, status, given_by, created_at, source)
  SELECT ${TERM}, s.id, gi.id, m.label, m.points, 'ย้ายจากระบบเดิม #' || m.log, m.on_date, 'ok', sp.user_id, m.on_date || ' 00:00:00', 'legacy'
    FROM _mig_good m JOIN students s ON s.student_code = m.code
    LEFT JOIN good_items gi ON gi.legacy_code = m.sc
    LEFT JOIN staff_profiles sp ON sp.staff_code = m.tcode COLLATE NOCASE;`);
    s15.count = rows.length;
    s15.info = `${items.size} รายการความดีจากระบบเดิม`;
  } else s15.info = 'ไม่ได้ให้ไฟล์บันทึกความดี (--good) ข้ามขั้นนี้';

  for (const t of STAGE_TABLES) emit(`DROP TABLE IF EXISTS ${t};`);
  const summary = Object.fromEntries(steps.map((s) => [s.no, s.count]));
  emit(`INSERT INTO audit_log (action, entity, entity_id, after) VALUES ('migrate.sheets', 'academic_terms', ${q(`${termNo}/${yearBe}`)}, ${q(JSON.stringify({ at: now.toISOString(), steps: summary }))});`);
  return { sql: sql.join('\n') + '\n', steps, term: { termNo, yearBe, termStart, termEnd } };
}

// ---------------------------------------------------------------- ใช้จากบรรทัดคำสั่ง
function report({ steps }) {
  const lines = [];
  for (const s of steps) {
    lines.push(`${String(s.no).padStart(2)}. ${s.title}: ${s.count.toLocaleString()}${s.info ? ` (${s.info})` : ''}${s.skipped ? ` · ข้าม/เตือน ${s.skipped}` : ''}`);
    for (const w of s.warnings) lines.push(`      - ${w}`);
    if (s.skipped > s.warnings.length) lines.push(`      - ... และอีก ${s.skipped - s.warnings.length} รายการ`);
  }
  return lines.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = {};
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--dry-run') args.dry = true;
    else if (a.startsWith('--')) args[a.slice(2)] = process.argv[++i];
  }
  if (!args.main) {
    console.error('ใช้: node scripts/migrate-from-sheets.mjs --main ระบบหลัก.xlsx [--good บันทึกความดี.xlsx] [--term 2/2569] [--starts YYYY-MM-DD --ends YYYY-MM-DD] (--dry-run | --out migrate.sql)');
    process.exit(1);
  }
  try {
    const res = migrate({
      main: readXlsx(readFileSync(args.main)),
      good: args.good ? readXlsx(readFileSync(args.good)) : null,
      term: args.term, starts: args.starts, ends: args.ends,
    });
    console.log(`ย้ายข้อมูลภาคเรียน ${res.term.termNo}/${res.term.yearBe}\n${report(res)}`);
    if (!args.dry) {
      const out = args.out || 'migrate.sql';
      writeFileSync(out, res.sql);
      console.log(`\nเขียน ${out} แล้ว (${(res.sql.length / 1048576).toFixed(1)} MB) ลองลงฐานทดสอบก่อน: npx wrangler d1 execute <ชื่อฐาน> --remote --file ${out}`);
    } else console.log('\n(ตรวจอย่างเดียว ยังไม่ได้เขียนไฟล์ SQL)');
  } catch (e) {
    console.error(`ย้ายไม่ได้: ${e.message}`);
    process.exit(1);
  }
}
