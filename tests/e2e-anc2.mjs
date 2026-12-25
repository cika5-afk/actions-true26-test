// ทดลองติดตั้งใหม่ทั้งหมดเป็น "โรงเรียนอำนาจเจริญ2" ด้วยข้อมูลสมมติ แล้วทดสอบทุกระบบตามบทบาทจริง
// ใช้: node --no-warnings tests/e2e-anc2.mjs . [--dump ไฟล์.sql]
// ข้อมูลทั้งหมดเป็นของสมมติ ไม่มีชื่อ เลขประจำตัว หรือเบอร์โทรของบุคคลจริง
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFileSync, readFileSync } from 'node:fs';
import { makeD1, counter } from './d1shim.mjs';

const ROOT = resolve(process.argv[2] || '.');
const DUMP = process.argv.includes('--dump') ? process.argv[process.argv.indexOf('--dump') + 1] : null;
const worker = (await import(pathToFileURL(`${ROOT}/src/index.js`).href)).default;
const { hmacHex } = await import(pathToFileURL(`${ROOT}/src/modules.js`).href);
const DB = makeD1(`${ROOT}/migrations`);
const SETUP_CODE = 'ANC2-SETUP-TEST';
const env = { DB, ASSETS: { fetch: async () => new Response('asset') }, APP_VERSION: '0.4.0-test', RELEASES_URL: 'https://x/releases.json', HUB_URL: 'https://hub.invalid', SETUP_CODE, APP_SECRET: 'z'.repeat(48) };
const hubCalls = [];
globalThis.fetch = async (u, o) => { hubCalls.push({ url: String(u), body: o && o.body }); return new Response('{}'); };
const ctx = { waitUntil: (p) => p };
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay() || 7;
const nextMon = addDays(today, 8 - dow(today));
const results = [];
let step = '';
const section = (name) => { step = name; results.push({ name, checks: 0, ms: Date.now() }); };
const tick = () => results[results.length - 1].checks++;

async function call(method, path, body, cookie, extraHeaders = {}) {
  const headers = { 'content-type': 'application/json', 'x-at26': '1', ...extraHeaders };
  if (cookie) headers.cookie = cookie;
  const res = await worker.fetch(new Request('https://anc2.example' + path, { method, headers, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env, ctx);
  const sc = res.headers.get('set-cookie');
  const t = await res.text();
  let data; try { data = JSON.parse(t); } catch { data = t; }
  tick();
  return { status: res.status, data, cookie: sc ? sc.split(';')[0] : null };
}
const ok = (r, msg) => { assert.equal(r.status, 200, `[${step}] ${msg || ''} ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; };
const deny = (r, status, msg) => assert.equal(r.status, status, `[${step}] ${msg || ''} ${JSON.stringify(r.data).slice(0, 300)}`);

// ---------------------------------------------------------------- 1. ติดตั้งและตั้งค่าโรงเรียน
section('1. ติดตั้งใหม่และตัวช่วยตั้งค่า');
let r = ok(await call('GET', '/api/setup/status'));
assert.equal(r.claimed, false); assert.equal(r.step, 'claim'); assert.equal(r.secrets_ok, true);
deny(await call('POST', '/api/setup/claim', { setup_code: 'WRONG-CODE', display_name: 'x', email: 'a@b.c', password: 'adminpassword1' }), 403, 'รหัสติดตั้งผิด');
deny(await call('POST', '/api/setup/claim', { setup_code: SETUP_CODE, display_name: 'x', email: 'a@b.c', password: 'short' }), 400, 'รหัสผ่านสั้น');
r = await call('POST', '/api/setup/claim', { setup_code: SETUP_CODE, display_name: 'ผู้ดูแลระบบ อจ.2', email: 'admin@anc2.test', password: 'Anc2-Admin-2569' });
ok(r); const admin = r.cookie;
deny(await call('POST', '/api/setup/claim', { setup_code: SETUP_CODE, display_name: 'y', email: 'b@b.c', password: 'Anc2-Admin-2569' }), 409, 'ยึดซ้ำไม่ได้');
assert.ok(hubCalls.every((h) => !String(h.body || '').includes('anc2.test')), 'แจ้ง hub ต้องไม่มีอีเมล');
ok(await call('PUT', '/api/admin/settings', { school: { name: 'โรงเรียนอำนาจเจริญ2', code: 'ANC2-TEST', province: 'อำนาจเจริญ' } }, admin));
ok(await call('POST', '/api/setup/step', { step: 'calendar' }, admin));
ok(await call('PUT', '/api/admin/grades', { stages: ['lower_secondary', 'upper_secondary'] }, admin));
const slots = [
  { slot: 0, label: 'เข้าแถว', starts: '07:50', ends: '08:20' }, { slot: 1, starts: '08:30', ends: '09:20' }, { slot: 2, starts: '09:20', ends: '10:10' },
  { slot: 3, starts: '10:10', ends: '11:00' }, { slot: 4, starts: '11:00', ends: '11:50' }, { slot: 5, starts: '12:50', ends: '13:40' },
  { slot: 6, starts: '13:40', ends: '14:30' }, { slot: 7, starts: '14:30', ends: '15:20' },
];
const termStart = addDays(today, -40), termEnd = addDays(today, 110);
const holiday = addDays(nextMon, 9); // วันพุธสัปดาห์ถัดไป: วันหยุดสมมติ
r = ok(await call('PUT', '/api/admin/terms', { year_be: 2569, term_no: 2, starts_on: termStart, ends_on: termEnd, is_current: true, slots, rules_template: 'secondary', holidays: [{ on_date: holiday, label: 'วันหยุดทดสอบ' }] }, admin));
const termId = r.term_id;
r = ok(await call('GET', '/api/admin/terms', null, admin));
const p2 = (r.terms?.[0]?.slots || r[0]?.slots || []).find?.((s) => s.slot === 2);
ok(await call('POST', '/api/setup/step', { step: 'classes' }, admin));
ok(await call('PUT', '/api/admin/classrooms', { term_id: termId, rooms: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'].map((g) => ({ grade_code: g, count: 2 })) }, admin));
const slotRow = DB.raw.prepare('SELECT starts, ends FROM period_slots WHERE term_id = ? AND slot = 2').get(termId);
assert.deepEqual([slotRow.starts, slotRow.ends], ['09:20', '10:10'], 'คาบ 2 = 09.20-10.10');

// นักเรียนสมมติ 12 ห้อง ห้องละ 10 คน
const FIRST_B = ['ก้องภพ', 'ธนกร', 'ปัณณวิชญ์', 'ภูมิพัฒน์', 'วรเมธ'], FIRST_G = ['กัญญาณัฐ', 'ชลธิชา', 'ณิชาภัทร', 'พิมพ์ลดา', 'อรปรียา'];
const LAST = ['ทดสอบดี', 'สมมติกุล', 'ตัวอย่างงาม', 'จำลองศรี', 'ลองใช้ไทย', 'ทดลองชัย', 'แบบฝึกดี', 'ฝึกหัดสุข', 'สร้างสรรค์', 'เรียนรู้ดี'];
const rooms = [];
for (let g = 1; g <= 6; g++) for (let k = 1; k <= 2; k++) rooms.push(`ม.${g}/${k}`);
const stuRows = [];
rooms.forEach((cls, ri) => {
  for (let n = 1; n <= 10; n++) {
    const boy = n % 2 === 1;
    stuRows.push({ student_code: String(90000 + ri * 100 + n), prefix: Number(cls[2]) <= 3 ? (boy ? 'เด็กชาย' : 'เด็กหญิง') : (boy ? 'นาย' : 'นางสาว'),
      first_name: (boy ? FIRST_B : FIRST_G)[(n + ri) % 5], last_name: LAST[(n * 3 + ri) % 10], gender: boy ? 'ชาย' : 'หญิง', class: cls, number: n });
  }
});
r = ok(await call('POST', '/api/admin/import/students', { term_id: termId, rows: stuRows, dry_run: true }, admin));
ok(await call('POST', '/api/admin/import/students', { term_id: termId, rows: stuRows }, admin));
assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM enrollments WHERE term_id = ?').get(termId).n, 120);

// บุคลากรสมมติ 14 คน
const STAFF = [
  ['T01', 'นายผู้อำนวย ทดสอบการ', null, ['director', 'teacher'], null],
  ['T02', 'นางสาวคณิตา หัวหน้าสาระ', 'คณิตศาสตร์', ['teacher', 'subject_head'], 'ม.1/1'],
  ['T03', 'นายเลขา บวกลบดี', 'คณิตศาสตร์', ['teacher'], 'ม.1/2'],
  ['T04', 'นางวิทยา ทดลองจริง', 'วิทยาศาสตร์', ['teacher', 'subject_head'], 'ม.2/1'],
  ['T05', 'นายแรงดี ฟิสิกส์ไทย', 'วิทยาศาสตร์', ['teacher'], 'ม.2/2'],
  ['T06', 'นางภาษา ไทยงามดี', 'ภาษาไทย', ['teacher'], 'ม.3/1'],
  ['T07', 'นายพูดเก่ง อังกฤษดี', 'ภาษาต่างประเทศ', ['teacher'], 'ม.3/2'],
  ['T08', 'นางสังคม รักถิ่นดี', 'สังคมศึกษา', ['teacher', 'registrar', 'timetable'], 'ม.4/1'],
  ['T09', 'นายพละ แข็งแรงดี', 'สุขศึกษาและพลศึกษา', ['teacher', 'discipline'], 'ม.4/2'],
  ['T10', 'นางศิลป์ สวยงามดี', 'ศิลปะ', ['teacher', 'club_admin', 'web'], 'ม.5/1'],
  ['T11', 'นายช่างคิด การงานดี', 'การงานอาชีพ', ['teacher', 'waste'], 'ม.5/2'],
  ['T12', 'นางใส่ใจ แนะแนวดี', 'แนะแนว', ['teacher', 'guidance', 'news', 'hr'], 'ม.6/1'],
  ['T13', 'นายเฝ้าดี ประตูชัย', 'สุขศึกษาและพลศึกษา', ['teacher', 'gate', 'goodness_approver'], 'ม.6/2'],
  ['T14', 'นางสาวคำนวณ เลขดี', 'คณิตศาสตร์', ['teacher', 'measurement'], null],
];
r = ok(await call('POST', '/api/admin/import/staff', { rows: STAFF.map(([code, name, group, roles, homeroom], i) => ({ display_name: name, email: `${code.toLowerCase()}@anc2.test`, staff_code: code, subject_group: group, roles, homeroom, phone: `09000000${String(i).padStart(2, '0')}` })) }, admin));
assert.ok(r.results.every((x) => !x.warning), JSON.stringify(r.results));
const T = {};
for (const [i, [code]] of STAFF.entries()) {
  const tok = r.results[i].invite_url.split('#/invite/')[1];
  ok(await call('POST', '/api/auth/accept-invite', { token: tok, password: `Pass-${code}-2569` }));
  const lg = await call('POST', '/api/auth/login', { login: code.toLowerCase(), password: `Pass-${code}-2569` }); ok(lg, 'เข้าระบบด้วยรหัสครู ' + code);
  T[code] = { cookie: lg.cookie, id: r.results[i].id };
}
deny(await call('POST', '/api/auth/login', { login: 'T02', password: 'wrong-password' }), 401, 'รหัสผิด');

// ตารางสอน: 12 ห้อง × 5 วัน × 7 คาบ ครู T02-T13 หมุนไม่ชนกัน และเว้นบางคาบให้มีครูว่าง
const TEACH = STAFF.slice(1, 13).map((s) => s[0]);
const SUBJ = { คณิตศาสตร์: ['ค', 'คณิตศาสตร์'], วิทยาศาสตร์: ['ว', 'วิทยาศาสตร์'], ภาษาไทย: ['ท', 'ภาษาไทย'], ภาษาต่างประเทศ: ['อ', 'ภาษาอังกฤษ'], สังคมศึกษา: ['ส', 'สังคมศึกษา'], สุขศึกษาและพลศึกษา: ['พ', 'สุขศึกษา'], ศิลปะ: ['ศ', 'ศิลปะ'], การงานอาชีพ: ['ง', 'การงานอาชีพ'], แนะแนว: ['ก', 'แนะแนว'] };
const DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'];
const ttRows = [];
rooms.forEach((cls, ri) => DAYS.forEach((day, di) => { for (let s = 1; s <= 7; s++) {
  const k = (ri + s + di) % 12;
  if ((k + s) % 4 === 0) continue;
  const code = TEACH[k], grp = STAFF.find((x) => x[0] === code)[2], [pre, name] = SUBJ[grp];
  ttRows.push({ teacher: code, day, slot: s, classroom: cls, code: `${pre}${20 + Number(cls[2])}101`, name: `${name} ${cls.slice(0, 3)}` });
} }));
deny(await call('POST', '/api/admin/import/timetable', { rows: ttRows }, T.T03.cookie), 403, 'ครูทั่วไปนำเข้าตารางไม่ได้');
r = ok(await call('POST', '/api/admin/import/timetable', { rows: ttRows, replace: true, dry_run: true }, T.T08.cookie));
ok(await call('POST', '/api/admin/import/timetable', { rows: ttRows, replace: true }, T.T08.cookie), 'งานตารางสอนนำเข้า');
const nTT = DB.raw.prepare('SELECT COUNT(*) n FROM timetable_entries WHERE term_id = ?').get(termId).n;
assert.equal(nTT, ttRows.length);
ok(await call('POST', '/api/setup/step', { step: 'done' }, admin));
assert.equal(ok(await call('GET', '/api/setup/status')).done, true);
const roomId = Object.fromEntries(DB.raw.prepare('SELECT id, label FROM classrooms WHERE term_id = ?').all(termId).map((c) => [c.label, c.id]));
const stuId = Object.fromEntries(DB.raw.prepare('SELECT id, student_code FROM students').all().map((s) => [s.student_code, s.id]));

// ---------------------------------------------------------------- 2. บัญชีนักเรียน + บังคับเปลี่ยนรหัส + ผู้ปกครอง
section('2. บัญชีนักเรียน ผู้ปกครอง และรหัสเริ่มต้น');
deny(await call('POST', '/api/student-logins', { classroom_id: roomId['ม.1/2'] }, T.T02.cookie), 403, 'ไม่ใช่ห้องตัวเอง');
r = ok(await call('POST', '/api/student-logins', { classroom_id: roomId['ม.1/1'] }, T.T02.cookie));
assert.equal(r.created.length, 10);
const pw1 = r.created.find((x) => x.student_code === '90001').password;
assert.ok(pw1.length >= 8);
let lg = await call('POST', '/api/auth/login', { login: '90001', password: pw1 }); ok(lg, 'นักเรียนเข้าระบบด้วยรหัสเริ่มต้น');
let stu = lg.cookie;
r = await call('GET', '/api/home', null, stu); deny(r, 403, 'ต้องเปลี่ยนรหัสก่อน'); assert.equal(r.data.code, 'must_change');
ok(await call('GET', '/api/me', null, stu), 'หน้าข้อมูลตัวเองยังเปิดได้');
ok(await call('POST', '/api/auth/password', { current: pw1, password: 'stu-90001-new' }, stu));
r = ok(await call('GET', '/api/home', null, stu)); assert.equal(r.children[0].student_code, '90001');
r = ok(await call('POST', `/api/students/${stuId['90001']}/guardian-invite`, null, T.T02.cookie));
ok(await call('POST', '/api/auth/accept-invite', { token: r.invite_url.split('#/invite/')[1], password: 'parent-90001', phone: '0811111111' }));
lg = ok(await call('POST', '/api/auth/login', { login: 'phone:0811111111', password: 'parent-90001' }).then((x) => (parentCookie = x.cookie, x)));
var parentCookie;
r = ok(await call('GET', '/api/home', null, parentCookie)); assert.equal(r.children.length, 1);
deny(await call('GET', `/api/students/${stuId['90002']}/summary`, null, parentCookie), 403, 'ผู้ปกครองดูลูกคนอื่นไม่ได้');
// ผู้ปกครองคนที่ 2 (ไว้ทดสอบปิดพลังสมาธิ)
r = ok(await call('POST', `/api/students/${stuId['90002']}/guardian-invite`, null, T.T02.cookie));
ok(await call('POST', '/api/auth/accept-invite', { token: r.invite_url.split('#/invite/')[1], password: 'parent-90002', phone: '0822222222' }));
const parent2 = (await call('POST', '/api/auth/login', { login: 'phone:0822222222', password: 'parent-90002' })).cookie;

// ---------------------------------------------------------------- 3. เช็คชื่อเข้าแถว + คาบตามตาราง
section('3. เช็คชื่อเข้าแถวและรายคาบตามตารางสอน');
const room11 = roomId['ม.1/1'];
const lineupOps = (cid, date, codes, prefix) => DB.raw.prepare('SELECT student_id FROM enrollments WHERE classroom_id = ? ORDER BY number').all(cid)
  .map((e, i) => ({ op_id: `${prefix}-${cid}-${date}-${i}`, classroom_id: cid, date, slot: 0, student_id: e.student_id, code: codes[i % codes.length] }));
// ย้อนหลัง 5 วันทำการ ทุกห้อง โดยครูประจำชั้นของห้อง
const pastDays = []; for (let d = addDays(today, -1); pastDays.length < 5; d = addDays(d, -1)) if (dow(d) <= 5) pastDays.push(d);
for (const [code, , , , hr] of STAFF) if (hr) for (const d of pastDays) {
  const res = ok(await call('POST', '/api/attendance/ops', { ops: lineupOps(roomId[hr], d, [1, 1, 1, 1, 1, 1, 3, 1, 2, 5], 'L') }, T[code].cookie));
  assert.ok(res.results.every((x) => x.status === 'ok'), JSON.stringify(res.results.find((x) => x.status !== 'ok')));
}
r = ok(await call('POST', '/api/attendance/ops', { ops: lineupOps(room11, pastDays[0], [1], 'L') }, T.T02.cookie));
assert.ok(r.results.every((x) => x.status === 'duplicate'), 'ส่งซ้ำไม่ซ้อน (ออฟไลน์)');
r = await call('POST', '/api/attendance/ops', { ops: lineupOps(room11, today, [1], 'X') }, T.T03.cookie);
assert.ok(r.data.results.every((x) => x.status === 'error'), 'ครูไม่ใช่ประจำชั้นเช็คเข้าแถวไม่ได้');
// คาบเรียน: หาคาบของวันทำการล่าสุดในตาราง
const lastWork = pastDays[0];
const entry = DB.raw.prepare('SELECT t.*, sp.staff_code FROM timetable_entries t JOIN staff_profiles sp ON sp.user_id = t.teacher_id WHERE t.term_id = ? AND t.classroom_id = ? AND t.weekday = ? ORDER BY slot LIMIT 1').get(termId, room11, dow(lastWork));
const other = STAFF.map((s) => s[0]).find((c) => c !== entry.staff_code && c !== 'T01' && c !== 'T09' && !DB.raw.prepare('SELECT 1 FROM timetable_entries WHERE term_id=? AND classroom_id=? AND weekday=? AND slot=? AND teacher_id=?').get(termId, room11, entry.weekday, entry.slot, T[c].id));
r = ok(await call('GET', `/api/attendance/sheet?classroom_id=${room11}&date=${lastWork}&slot=${entry.slot}`, null, T[entry.staff_code].cookie));
assert.equal(r.can_mark, true, 'ครูตามตารางเช็คได้');
r = ok(await call('GET', `/api/attendance/sheet?classroom_id=${room11}&date=${lastWork}&slot=${entry.slot}`, null, T[other].cookie));
assert.equal(r.can_mark, false, 'ครูที่ไม่ได้สอนคาบนี้เช็คไม่ได้');
r = ok(await call('POST', '/api/attendance/ops', { ops: lineupOps(room11, lastWork, [1, 1, 3], 'P').map((o) => ({ ...o, slot: entry.slot })) }, T[entry.staff_code].cookie));
assert.ok(r.results.every((x) => x.status === 'ok'));
r = ok(await call('GET', `/api/attendance/week?date=${lastWork}`, null, T[entry.staff_code].cookie));
assert.ok(r.taken.includes(`${room11}|${lastWork}|${entry.slot}`), 'ตารางของฉันขึ้นว่าเช็คแล้ว');
ok(await call('GET', `/api/reports/daily?date=${lastWork}`, null, T.T01.cookie));

// ---------------------------------------------------------------- 4. ลา สอนแทน และการมาปฏิบัติราชการ
section('4. ครูลา หัวหน้าสาระ/ผู้บริหารอนุมัติ และครูสอนแทน');
const tue = addDays(nextMon, 1);
r = ok(await call('POST', '/api/leave', { kind: 'personal', subject: 'ธุระครอบครัว (สมมติ)', starts_on: nextMon, ends_on: tue }, T.T03.cookie));
const leaveId = r.id; assert.equal(r.days, 2, 'ลากิจ จันทร์-อังคาร = 2 วันทำการ'); assert.ok(r.need_cover.length > 0, 'มีคาบต้องหาคนสอนแทน');
deny(await call('POST', '/api/leave', { kind: 'sick', subject: 'ซ้ำ', starts_on: tue, ends_on: tue }, T.T03.cookie), 409, 'ลาทับวันไม่ได้');
r = ok(await call('POST', '/api/leave', { kind: 'sick', subject: 'ไม่สบาย (สมมติ)', starts_on: addDays(nextMon, -3), ends_on: nextMon }, T.T05.cookie));
assert.equal(r.days, 4, 'ลาป่วย ศุกร์-จันทร์ นับวันปฏิทิน 4 วัน');
r = ok(await call('POST', '/api/leave', { kind: 'personal', subject: 'ลาครึ่งวัน (สมมติ)', starts_on: tue, ends_on: tue, slot_from: 1, slot_to: 3 }, T.T06.cookie));
assert.equal(r.days, 0.5);
r = ok(await call('GET', '/api/notifications', null, T.T02.cookie)); assert.ok(r.rows.some((n) => n.kind === 'leave'), 'หัวหน้าสาระได้แจ้งเตือน');
r = ok(await call('GET', '/api/leave', null, T.T02.cookie)); assert.deepEqual(r.queue.map((q) => q.id), [leaveId], 'หัวหน้าสาระเห็นเฉพาะใบลาในกลุ่มตัวเอง');
deny(await call('POST', `/api/leave/${leaveId}/decide`, { decision: 'yes' }, T.T04.cookie), 403, 'หัวหน้าสาระอื่นอนุมัติไม่ได้');
deny(await call('POST', `/api/leave/${leaveId}/decide`, { decision: 'yes' }, T.T03.cookie), 403, 'อนุมัติของตัวเองไม่ได้');
r = ok(await call('POST', `/api/leave/${leaveId}/decide`, { decision: 'yes', comment: 'เห็นควรอนุญาต' }, T.T02.cookie)); assert.equal(r.status, 'endorsed');
r = ok(await call('POST', `/api/leave/${leaveId}/decide`, { decision: 'yes' }, T.T01.cookie)); assert.equal(r.status, 'approved');
assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM staff_attendance WHERE request_id = ? AND status = 'leave'").get(leaveId).n, 2, 'ลงเวลาราชการเป็นลาให้อัตโนมัติ');
r = ok(await call('GET', `/api/leave/${leaveId}/cover`, null, T.T03.cookie));
assert.equal(r.other_group_only, true);
const per = r.periods.find((p) => p.candidates.length);
assert.ok(per, 'มีครูว่างให้เลือก');
assert.ok(r.periods.every((p) => p.candidates.every((c) => c.group_code !== 'คณิตศาสตร์')), 'ลากิจ: เสนอเฉพาะครูต่างกลุ่มสาระ');
// ครูคณิตที่ว่างคาบนั้นเลือกไม่ได้ (กฎในฐานข้อมูล)
const mathFree = ['T02', 'T14'].find((c) => !DB.raw.prepare('SELECT 1 FROM timetable_entries WHERE term_id=? AND teacher_id=? AND weekday=? AND slot=?').get(termId, T[c].id, dow(per.on_date), per.slot));
deny(await call('POST', '/api/substitutions', { timetable_entry_id: per.entry_id, on_date: per.on_date, substitute_id: T[mathFree].id, leave_id: leaveId }, T.T03.cookie), 409, 'ครูกลุ่มสาระเดียวกันสอนแทนลากิจไม่ได้');
const subT = Object.keys(T).find((c) => T[c].id === per.candidates[0].id);
r = ok(await call('POST', '/api/substitutions', { timetable_entry_id: per.entry_id, on_date: per.on_date, substitute_id: T[subT].id, leave_id: leaveId }, T.T03.cookie));
const subId = r.id;
deny(await call('POST', '/api/substitutions', { timetable_entry_id: per.entry_id, on_date: per.on_date, substitute_id: per.candidates[1]?.id || T.T01.id, leave_id: leaveId }, T.T03.cookie), 409, 'คาบเดียวมีคนสอนแทนได้คนเดียว');
r = ok(await call('GET', `/api/substitutions/mine?from=${nextMon}`, null, T[subT].cookie)); assert.equal(r.rows[0].id, subId);
r = ok(await call('GET', `/api/attendance/week?date=${per.on_date}`, null, T[subT].cookie)); assert.equal(r.substitutions.length, 1, 'ตารางของครูสอนแทนแสดงคาบสอนแทน');
r = ok(await call('GET', `/api/attendance/week?date=${per.on_date}`, null, T.T03.cookie)); assert.equal(r.covered.length, 1, 'เจ้าของคาบเห็นว่ามีคนรับแล้ว');
r = ok(await call('GET', `/api/attendance/sheet?classroom_id=${per.classroom_id || DB.raw.prepare('SELECT classroom_id FROM timetable_entries WHERE id=?').get(per.entry_id).classroom_id}&date=${per.on_date}&slot=${per.slot}`, null, T[subT].cookie));
assert.equal(r.can_mark, true, 'ครูสอนแทนเช็คชื่อคาบนั้นได้');
const subRoom = DB.raw.prepare('SELECT classroom_id FROM timetable_entries WHERE id = ?').get(per.entry_id).classroom_id;
ok(await call('POST', '/api/attendance/ops', { ops: lineupOps(subRoom, per.on_date, [1], 'S').map((o) => ({ ...o, slot: per.slot })) }, T[subT].cookie));
assert.equal(DB.raw.prepare('SELECT status FROM substitutions WHERE id = ?').get(subId).status, 'taught', 'เช็คชื่อแล้วนับว่าสอนแทนแล้ว');
r = ok(await call('GET', `/api/periods/unchecked?date=${lastWork}`, null, T.T01.cookie)); assert.ok(r.rows.length > 0, 'ผู้บริหารเห็นคาบที่ยังไม่เช็ค');
// ครูเข้าแถว: งานบุคคลบันทึก แต่ไม่ทับวันที่ลาอนุมัติแล้ว
deny(await call('GET', '/api/staff-attendance', null, T.T03.cookie), 403);
ok(await call('POST', '/api/staff-attendance', { date: nextMon, items: Object.values(T).map((t) => ({ user_id: t.id, status: 'present' })) }, T.T12.cookie));
r = ok(await call('GET', `/api/staff-attendance?date=${nextMon}`, null, T.T12.cookie));
assert.equal(r.rows.find((x) => x.id === T.T03.id).status, 'leave', 'วันลาที่อนุมัติไม่ถูกทับ');
assert.equal(r.rows.find((x) => x.id === T.T02.id).status, 'present');
// สถิติครูสอนแทน
r = ok(await call('GET', '/api/substitutions/stats', null, T.T01.cookie));
assert.equal(r.scope, 'all'); assert.equal(r.sum.total, 1); assert.equal(r.sum.taught, 1, 'คาบที่เช็คชื่อแล้วนับว่าสอนแล้ว');
assert.equal(r.by_sub[0].id, T[subT].id); assert.equal(r.by_owner[0].id, T.T03.id); assert.equal(r.by_group.length, 1);
assert.equal(Object.values(r.by_sub[0].months).reduce((a, b) => a + b, 0), 1, 'นับรายเดือนครบ');
assert.equal(r.rows[0].leave_kind, 'personal');
r = ok(await call('GET', '/api/substitutions/stats', null, T.T03.cookie)); assert.equal(r.scope, 'mine'); assert.equal(r.sum.total, 1, 'เจ้าของคาบเห็นคาบที่ถูกสอนแทน');
assert.equal(r.by_owner.length, 0, 'ครูทั่วไปไม่เห็นตารางรายคนของทั้งโรงเรียน');
r = ok(await call('GET', '/api/substitutions/stats', null, T[subT].cookie)); assert.equal(r.by_sub.length, 1); assert.ok(r.rows[0].mine);
const otherT = Object.keys(T).find((c) => !['T01', 'T02', 'T03', subT].includes(c) && !DB.raw.prepare("SELECT 1 FROM user_roles WHERE user_id=?").get(T[c].id));
if (otherT) { r = ok(await call('GET', '/api/substitutions/stats', null, T[otherT].cookie)); assert.equal(r.sum.total, 0, 'ครูที่ไม่เกี่ยวข้องไม่เห็นคาบของคนอื่น'); }
r = ok(await call('GET', `/api/substitutions/stats?from=${addDays(per.on_date, 1)}&to=${addDays(per.on_date, 30)}`, null, T.T01.cookie)); assert.equal(r.sum.total, 0, 'กรองช่วงวันที่ได้');
deny(await call('GET', `/api/substitutions/stats?from=${per.on_date}&to=${addDays(per.on_date, -1)}`, null, T.T01.cookie), 400);
deny(await call('GET', '/api/substitutions/stats', null, stu), 403, 'นักเรียนดูสถิติครูไม่ได้');
// ใบลาที่ยังไม่อนุมัติยกเลิกเองได้
const t06leave = DB.raw.prepare("SELECT id FROM requests WHERE kind = 'staff_leave' AND user_id = ?").get(T.T06.id).id;
ok(await call('POST', `/api/leave/${t06leave}/cancel`, null, T.T06.cookie));
deny(await call('POST', `/api/leave/${leaveId}/cancel`, null, T.T03.cookie), 409, 'อนุมัติแล้วยกเลิกเองไม่ได้');

// ---------------------------------------------------------------- 5. ใบลานักเรียน
section('5. ผู้ปกครองยื่นใบลา ครูประจำชั้นอนุมัติ หน้าเช็คชื่อขึ้น "ลา"');
r = ok(await call('POST', '/api/student-leave', { student_id: stuId['90001'], kind: 'sick', starts_on: today, ends_on: today, reason: 'มีไข้ (สมมติ)' }, parentCookie));
const sl = r.id; assert.equal(r.status, 'pending');
deny(await call('POST', '/api/student-leave', { student_id: stuId['90003'], kind: 'sick', starts_on: today, ends_on: today, reason: 'x' }, parentCookie), 403, 'ลาแทนลูกคนอื่นไม่ได้');
deny(await call('POST', `/api/student-leave/${sl}/decide`, { approve: true }, T.T03.cookie), 403, 'ครูห้องอื่นอนุมัติไม่ได้');
r = ok(await call('GET', '/api/student-leave', null, T.T02.cookie)); assert.equal(r.rows[0].status, 'pending');
ok(await call('POST', `/api/student-leave/${sl}/decide`, { approve: true }, T.T02.cookie));
r = ok(await call('GET', `/api/attendance/sheet?classroom_id=${room11}&date=${today}&slot=0`, null, T.T02.cookie));
assert.equal(r.leave[stuId['90001']], 5, 'ใบลาป่วยขึ้นในหน้าเช็คชื่อ');
r = ok(await call('GET', '/api/notifications', null, parentCookie)); assert.ok(r.rows.some((n) => n.kind === 'student_leave'), 'ผู้ปกครองได้แจ้งผล');

// ---------------------------------------------------------------- 6. ธนาคารความดี (กฎย้อนหลัง)
section('6. ธนาคารความดี: บันทึก ย้อนหลัง อนุมัติ');
const items = ok(await call('GET', '/api/good/items', null, T.T03.cookie)).items;
const pItem = items.find((i) => i.kind === 'P' && !i.needs_approval), nItem = items.find((i) => i.kind === 'N' && !i.needs_approval);
r = ok(await call('POST', '/api/good/give', { student_ids: [stuId['90101'], stuId['90102']], item_id: pItem.id, op_id: 'good-today-1' }, T.T03.cookie));
assert.equal(r.status, 'ok');
assert.equal(ok(await call('POST', '/api/good/give', { student_ids: [stuId['90101']], item_id: pItem.id, op_id: 'good-today-1' }, T.T03.cookie)).duplicate, true);
deny(await call('POST', '/api/good/give', { student_ids: [stuId['90101']], item_id: nItem.id }, T.T03.cookie), 400, 'หักคะแนนต้องมีเหตุผล');
r = ok(await call('POST', '/api/good/give', { student_ids: [stuId['90101']], item_id: pItem.id, date: addDays(today, -5) }, T.T03.cookie)); assert.equal(r.status, 'ok', 'ย้อน 5 วันบันทึกได้ทันที');
deny(await call('POST', '/api/good/give', { student_ids: [stuId['90101']], item_id: pItem.id, date: addDays(today, -12) }, T.T03.cookie), 400, 'ย้อนเกิน 7 วันต้องมีเหตุผล');
r = ok(await call('POST', '/api/good/give', { student_ids: [stuId['90101']], item_id: pItem.id, date: addDays(today, -12), backdate_reason: 'ลืมบันทึกช่วงสอบ (สมมติ)' }, T.T03.cookie));
assert.equal(r.status, 'pending', 'ย้อน 8-30 วันรอผู้บริหาร');
deny(await call('POST', '/api/good/give', { student_ids: [stuId['90101']], item_id: pItem.id, date: addDays(today, -35), backdate_reason: 'x' }, T.T03.cookie), 400, 'เกิน 30 วันไม่รับ');
r = ok(await call('GET', '/api/good/pending', null, T.T13.cookie)); const pend = r.rows || r.items || r;
const pendId = (Array.isArray(pend) ? pend : []).find((x) => x.backdate_reason || x.note === null)?.id || DB.raw.prepare("SELECT id FROM good_logs WHERE status='pending'").get().id;
ok(await call('POST', '/api/good/review', { ids: [pendId], approve: true }, T.T13.cookie));
assert.equal(DB.raw.prepare('SELECT status FROM good_logs WHERE id = ?').get(pendId).status, 'ok');
ok(await call('GET', `/api/good/board?classroom_id=${roomId['ม.2/1']}`, null, T.T03.cookie));
ok(await call('GET', `/api/good/history?student_id=${stuId['90101']}`, null, T.T03.cookie));

// ---------------------------------------------------------------- 7. ประตู สาย/กักแถว + เคสซ้ำ N22
section('7. เช็คสาย/กักแถว และเคสซ้ำ 5 ครั้งต่อเดือน');
deny(await call('GET', '/api/gate/lookup?q=9010', null, T.T03.cookie), 403, 'ครูทั่วไปไม่มีสิทธิ์ประตู');
ok(await call('POST', '/api/gate/mark', { student_id: stuId['90105'], kind: 'late' }, T.T13.cookie));
ok(await call('GET', '/api/gate/init', null, T.T13.cookie));
// จำลองประวัติสายเดือนนี้อีก 4 วัน (ข้อมูลสมมติ)
const month = today.slice(0, 7);
const ins = DB.raw.prepare("INSERT INTO gate_logs (term_id, student_id, on_date, kind, at_time, recorded_by) VALUES (?, ?, ?, 'late', '08:05', ?)");
for (let i = 1; i <= 4; i++) { const d = `${month}-${String(i).padStart(2, '0')}`; if (d !== today) ins.run(termId, stuId['90105'], d, T.T13.id); }
deny(await call('GET', '/api/discipline/cases', null, T.T03.cookie), 403);
r = ok(await call('GET', `/api/discipline/cases?month=${month}`, null, T.T09.cookie));
const cs = r.rows.find((x) => x.student_id === stuId['90105']); assert.ok(cs && cs.times >= 5, 'เปิดเคสเมื่อครบ 5 ครั้ง');
r = ok(await call('POST', `/api/discipline/cases/${cs.id}/decide`, { approve: true, note: 'ตรวจแล้ว' }, T.T09.cookie));
assert.equal(DB.raw.prepare('SELECT points FROM good_logs WHERE id = ?').get(r.good_log_id).points, -20, 'หัก 20 คะแนนหลังฝ่ายวินัยยืนยัน');
deny(await call('POST', `/api/discipline/cases/${cs.id}/decide`, { approve: true }, T.T09.cookie), 409, 'ตัดสินซ้ำไม่ได้');

// ---------------------------------------------------------------- 8. ชุมนุม
section('8. ชุมนุม: เปิดรับ สมัคร เต็ม ย้าย');
r = ok(await call('PUT', '/api/clubs', { name: 'ชุมนุมหุ่นยนต์ (ทดสอบ)', capacity: 2 }, T.T05.cookie)); const clubA = r.id;
r = ok(await call('PUT', '/api/clubs', { name: 'ชุมนุมดนตรีไทย (ทดสอบ)', capacity: 30 }, T.T10.cookie)); const clubB = r.id;
deny(await call('PUT', '/api/clubs', { name: 'ชุมนุมหุ่นยนต์ (ทดสอบ)' }, T.T05.cookie), 409, 'ชื่อซ้ำ');
ok(await call('POST', `/api/clubs/${clubA}/join`, {}, stu));
deny(await call('POST', `/api/clubs/${clubB}/join`, {}, stu), 409, 'สมัครแล้วต้องขอย้าย');
ok(await call('POST', `/api/clubs/${clubA}/join`, { student_id: stuId['90003'] }, T.T05.cookie));
deny(await call('POST', `/api/clubs/${clubA}/join`, { student_id: stuId['90004'] }, T.T05.cookie), 409, 'เต็มแล้ว');
r = ok(await call('POST', '/api/clubs/move', { to_club_id: clubB }, stu));
deny(await call('POST', `/api/clubs/moves/${r.id}/decide`, { approve: true }, T.T05.cookie), 403);
ok(await call('POST', `/api/clubs/moves/${r.id}/decide`, { approve: true }, T.T10.cookie));
r = ok(await call('GET', '/api/clubs', null, stu)); assert.equal(r.my_club_id, clubB);
r = ok(await call('GET', `/api/clubs/${clubB}/roster`, null, T.T10.cookie)); assert.equal(r.rows.length, 1);

// ---------------------------------------------------------------- 9. ข่าว E-Office แจ้งเตือน
section('9. ข่าว หนังสือราชการ การรับทราบ และหนังสือลับ');
deny(await call('POST', '/api/news', { title: 'x' }, T.T03.cookie), 403);
r = ok(await call('POST', '/api/news', { category: 'หนังสือราชการ', title: 'แจ้งประชุมครู (ทดสอบ)', body: 'ประชุมวันศุกร์', must_ack: true, doc_no: 'อจ2 001/2569' }, T.T12.cookie));
const newsId = r.id; assert.equal(r.recipients, 15);
r = ok(await call('GET', '/api/news', null, T.T03.cookie)); assert.ok(r.rows.find((n) => n.id === newsId && n.to_me));
ok(await call('POST', `/api/news/${newsId}/ack`, null, T.T03.cookie));
r = ok(await call('GET', '/api/news', null, T.T12.cookie)); assert.equal(r.rows.find((n) => n.id === newsId).n_acked, 1);
deny(await call('POST', '/api/news', { title: 'ลับ', recipients_only: true, recipient_ids: [T.T02.id] }, T.T12.cookie), 403, 'หนังสือลับเฉพาะผู้บริหาร');
r = ok(await call('POST', '/api/news', { title: 'เรื่องลับ (ทดสอบ)', body: 'เฉพาะผู้รับ', recipients_only: true, recipient_ids: [T.T02.id, T.T04.id] }, T.T01.cookie));
const secret = r.id;
ok(await call('GET', `/api/news/${secret}`, null, T.T02.cookie));
deny(await call('GET', `/api/news/${secret}`, null, T.T03.cookie), 404, 'คนอื่นอ่านหนังสือลับไม่ได้');
r = ok(await call('GET', '/api/news', null, T.T03.cookie)); assert.ok(!r.rows.some((n) => n.id === secret));
r = ok(await call('POST', '/api/news', { title: 'รับสมัครนักเรียน ม.1 (ทดสอบ)', body: 'ข่าวสาธารณะ', audience: 'public' }, T.T12.cookie));
const pubNews = r.id; assert.match(r.web, /รอเจ้าหน้าที่เว็บไซต์/);
r = ok(await call('GET', '/api/public/news')); assert.equal(r.rows.length, 0, 'ข่าวขึ้นเว็บต้องรอเจ้าหน้าที่เว็บไซต์ตรวจก่อน');
ok(await call('POST', `/api/news/${pubNews}/web`, { action: 'approve' }, T.T10.cookie));
r = ok(await call('GET', '/api/public/news')); assert.ok(r.rows.length === 1 && !r.rows.some((n) => n.id === secret));
r = ok(await call('GET', '/api/notifications', null, T.T03.cookie)); assert.ok(r.unread > 0);
ok(await call('POST', '/api/notifications/read', {}, T.T03.cookie));
assert.equal(ok(await call('GET', '/api/notifications', null, T.T03.cookie)).unread, 0);

// ---------------------------------------------------------------- 10. ธนาคารขยะ
section('10. ธนาคารขยะ: ฝาก ยืนยัน แปลงเป็นคะแนน');
r = ok(await call('POST', '/api/waste/deposit', { student_id: stuId['90201'], items: [{ code: 'PET', qty: 10 }, { code: 'CAN', qty: 5 }] }, T.T03.cookie));
assert.equal(r.status, 'pending'); assert.equal(r.points, 3, '10 ขวด ×0.2 + 5 กระป๋อง ×0.3 = 3.5 → 3');
deny(await call('POST', `/api/waste/${r.id}/confirm`, null, T.T03.cookie), 403);
r = ok(await call('POST', `/api/waste/${r.id}/confirm`, null, T.T11.cookie)); assert.ok(r.good_log_id);
r = ok(await call('POST', '/api/waste/deposit', { student_id: stuId['90202'], items: [{ code: 'PAPER', qty: 2.5 }] }, T.T11.cookie));
assert.equal(r.status, 'confirmed', 'ผู้รับผิดชอบบันทึกเองยืนยันทันที'); assert.equal(r.points, 5);
r = ok(await call('GET', '/api/waste/summary', null, T.T11.cookie)); assert.equal(r.by_item.length, 3);

// ---------------------------------------------------------------- 11. ระบบเสริม พลังสมาธิ
section('11. เชื่อมพลังสมาธิ: ยินยอม รหัสแฝง เหตุการณ์ลงนาม');
deny(await call('POST', '/api/admin/addons', { key: 'samathi', name: 'พลังสมาธิ' }, T.T01.cookie), 403, 'ติดตั้งระบบเสริมเฉพาะผู้ดูแล');
r = ok(await call('POST', '/api/admin/addons', { key: 'samathi', name: 'พลังสมาธิ' }, admin));
const whSecret = r.webhook_secret; assert.ok(whSecret.length >= 32);
assert.ok(!JSON.stringify(DB.raw.prepare('SELECT secret_enc FROM addons').get()).includes(whSecret), 'เก็บกุญแจแบบเข้ารหัส');
ok(await call('POST', '/api/addons/samathi/consent', { state: 'off', student_id: stuId['90002'] }, parent2)); // ผู้ปกครองขอปิดไว้ก่อน
r = ok(await call('POST', '/api/addons/samathi/consent', { state: 'on', classroom_id: room11 }, T.T01.cookie));
assert.equal(r.count, 9, 'เปิดทั้งห้อง ยกเว้นคนที่ผู้ปกครองปิด');
r = ok(await call('GET', '/api/addons/samathi/link', null, stu)); const pseudo = r.pseudo_id;
assert.ok(pseudo.startsWith('p_') && !JSON.stringify(r).includes('90001'), 'ระบบเสริมไม่เห็นเลขประจำตัว');
const sendEv = async (ev, badSig) => {
  const body = JSON.stringify(ev), ts = Math.floor(Date.now() / 1000);
  const sig = badSig ? 'f'.repeat(64) : await hmacHex(whSecret, `${ts}.${body}`);
  return call('POST', '/api/addons/samathi/events', body, null, { 'x-at26-ts': String(ts), 'x-at26-sig': sig });
};
deny(await sendEv({ event_id: 'ev-bad-0001', type: 'meditation.completed', subject: pseudo, seconds: 900 }, true), 401, 'ลายเซ็นปลอมไม่รับ');
assert.equal(ok(await sendEv({ event_id: 'ev-short-001', type: 'meditation.completed', subject: pseudo, seconds: 300 })).result, 'below_minimum');
assert.equal(ok(await sendEv({ event_id: 'ev-full-0001', type: 'meditation.completed', subject: pseudo, seconds: 720, stillness: 0.8 })).result, 'points:2');
assert.equal(ok(await sendEv({ event_id: 'ev-full-0001', type: 'meditation.completed', subject: pseudo, seconds: 720 })).duplicate, true, 'ส่งซ้ำไม่ได้คะแนนซ้ำ');
assert.equal(ok(await sendEv({ event_id: 'ev-full-0002', type: 'meditation.completed', subject: pseudo, seconds: 900 })).result, 'daily_cap', 'วันละครั้ง');
ok(await call('POST', '/api/addons/samathi/consent', { state: 'off', student_id: stuId['90001'] }, parentCookie));
assert.equal(ok(await sendEv({ event_id: 'ev-after-off', type: 'meditation.completed', subject: pseudo, seconds: 900 })).result, 'consent_off', 'ผู้ปกครองปิดแล้วไม่รับข้อมูล');
r = ok(await call('GET', '/api/addons/samathi/report', null, T.T01.cookie)); assert.equal(r.sessions, 3, 'บันทึกทุกครั้งที่นั่ง แม้ไม่ได้คะแนน');

// ---------------------------------------------------------------- 12. รายงาน แดชบอร์ด และหน้าสาธารณะ
section('12. สถิติ แดชบอร์ดผู้บริหาร และกระดานสาธารณะ');
deny(await call('GET', '/api/dashboard', null, T.T03.cookie), 403);
ok(await call('GET', '/api/dashboard', null, T.T01.cookie));
ok(await call('GET', '/api/stats/overview', null, T.T02.cookie));
r = ok(await call('GET', '/api/stats/students', null, T.T01.cookie)); assert.ok(r.rows.length >= 100);
ok(await call('GET', '/api/stats/range', null, T.T02.cookie));
ok(await call('GET', '/api/stats/teachers', null, T.T01.cookie));
ok(await call('GET', '/api/stats/ms', null, T.T02.cookie));
ok(await call('GET', '/api/stats/mine', null, T.T02.cookie));
r = ok(await call('GET', `/api/students/${stuId['90101']}/summary`, null, T.T01.cookie)); assert.ok(r);
r = ok(await call('GET', '/api/public/board')); assert.equal(r.school, 'โรงเรียนอำนาจเจริญ2');
assert.ok(r.rows.length > 0 && r.rows.every((x) => /^\S+ \S\.$/.test(x.name)) && !JSON.stringify(r).match(/9\d{4}/), 'กระดานสาธารณะไม่มีนามสกุลเต็มและเลขประจำตัว');
deny(await call('GET', '/api/home'), 401, 'ไม่เข้าระบบใช้ไม่ได้');
deny(await call('POST', '/api/good/give', { student_ids: [1], item_id: 1 }, T.T03.cookie, { 'x-at26': '' }), 403, 'กัน CSRF');
r = ok(await call('GET', '/api/admin/health', null, admin));
assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM error_log').get().n, 0, 'ไม่มีข้อผิดพลาดระบบ');

// ---------------------------------------------------------------- 13. หน้าจอใหม่
section('13. หน้าจอใหม่: ทุกปุ่มเรียก API ที่มีจริง และตัวเลขงานค้างบนหน้าแรก');
{
  // ทุก API ที่หน้าจอเรียก ต้องมีเส้นทางจริงใน src/index.js (method ตรงกัน)
  const src = readFileSync(`${ROOT}/src/index.js`, 'utf8');
  const routes = [...src.matchAll(/\['(GET|POST|PUT|DELETE)', (\/\^.*?\$\/|'[^']+')/g)].map(([, m, p]) => [m, p.startsWith("'") ? p.slice(1, -1) : new RegExp(p.slice(1, -1))]);
  const used = [];
  for (const f of ['office.js', 'school.js', 'grades.js', 'ttedit.js']) {
    const js = readFileSync(`${ROOT}/public/${f}`, 'utf8');
    for (const [, path] of js.matchAll(/GET\([`'](\/api\/[^`']+)[`']/g)) used.push(['GET', path, f]);
    for (const [, m, path] of js.matchAll(/api\('(GET|POST|PUT|DELETE)', [`'](\/api\/[^`']+)[`']/g)) used.push([m, path, f]);
  }
  assert.ok(used.length > 30, 'พบการเรียก API จากหน้าจอ ' + used.length);
  for (const [m, raw, f] of used) {
    const path = raw.replace(/\$\{[^}]+\}/g, '1').split('?')[0];
    assert.ok(routes.some(([rm, rp]) => rm === m && (typeof rp === 'string' ? rp === path : rp.test(path))), `${f}: ${m} ${raw} ไม่มีเส้นทาง`);
    tick();
  }
  // ตัวเลขงานค้างบนหน้าแรกตามบทบาท
  r = ok(await call('GET', '/api/home', null, T.T01.cookie)); assert.ok(r.badges && typeof r.badges.unread === 'number' && 'leave_queue' in r.badges && 'cases_open' in r.badges, 'ผู้บริหารเห็นตัวเลขงานค้าง');
  assert.ok(r.badges.addons.some((a) => a.key === 'samathi'), 'หน้าแรกรู้ว่าติดตั้งพลังสมาธิแล้ว');
  r = ok(await call('GET', '/api/home', null, T.T03.cookie)); assert.ok(!('leave_queue' in r.badges) && !('cases_open' in r.badges), 'ครูทั่วไปไม่เห็นงานของผู้บริหาร');
  r = ok(await call('GET', '/api/home', null, T.T09.cookie)); assert.equal(typeof r.badges.cases_open, 'number');
  r = ok(await call('GET', '/api/home', null, parentCookie)); assert.ok(r.badges.addons && typeof r.badges.unread === 'number' && !('leave_queue' in r.badges), 'ผู้ปกครองเห็นแค่แจ้งเตือนของตัวเอง');
  // ข้อมูลที่หน้าจอใหม่ใช้
  r = ok(await call('GET', '/api/staff', null, T.T03.cookie)); assert.ok(r.rows.length >= 14 && r.rows.every((x) => !('email' in x)), 'รายชื่อบุคลากรไม่มีอีเมล');
  deny(await call('GET', '/api/staff', null, parentCookie), 403, 'ผู้ปกครองไม่เห็นรายชื่อบุคลากร');
  r = ok(await call('GET', '/api/timetable', null, stu)); assert.ok(r.title.startsWith('ตารางเรียน '), 'นักเรียนเปิดตารางเรียนโดยไม่ระบุห้อง ได้ห้องของตัวเอง');
  r = ok(await call('GET', '/api/timetable', null, parentCookie)); assert.ok(r.title.startsWith('ตารางเรียน '), 'ผู้ปกครองเปิดตารางเรียนโดยไม่ระบุห้อง ได้ห้องของบุตรหลาน');
  r = ok(await call('GET', '/api/addons/samathi/status', null, parentCookie)); assert.ok(r.active && r.children.length === 1 && ['on', 'off'].includes(r.children[0].state));
  r = ok(await call('GET', '/api/addons/samathi/status', null, stu)); assert.equal(r.children.length, 1);
  r = ok(await call('GET', '/api/addons/nothing/status', null, stu)); assert.equal(r.active, false);
  r = ok(await call('GET', '/api/clubs', null, T.T10.cookie)); assert.ok(Array.isArray(r.moves), 'งานชุมนุมเห็นคำขอย้าย');
  r = ok(await call('GET', '/api/clubs', null, T.T03.cookie)); assert.equal(r.moves.length, 0, 'ครูทั่วไปไม่เห็นคำขอย้าย');
  r = ok(await call('GET', '/api/clubs', null, stu)); assert.ok('my_move' in r);
  ok(await call('GET', '/api/leave', null, T.T02.cookie)); ok(await call('GET', '/api/substitutions/mine', null, T.T02.cookie));
  ok(await call('GET', '/api/student-leave', null, parentCookie)); ok(await call('GET', '/api/news', null, parentCookie)); ok(await call('GET', '/api/notifications', null, parentCookie));
  ok(await call('GET', '/api/staff-attendance', null, T.T12.cookie)); ok(await call('GET', '/api/waste/summary', null, T.T11.cookie)); ok(await call('GET', '/api/periods/unchecked', null, T.T02.cookie));
  for (let i = 0; i < 12; i++) tick();
}

// ---------------------------------------------------------------- 14. คะแนน ปพ.5
section('14. คะแนน ปพ.5: กรอก ส่ง ตรวจ อนุมัติ แก้ 0/ร/มส และผลการเรียนของนักเรียน');
let gradeCourse, gradeTeacher;
{
  // วิชาคณิตศาสตร์ของ ม.1/1 (หัวหน้ากลุ่มสาระคือ T02 · หัวหน้าสาระวิทย์ T04 ใช้ทดสอบว่าตรวจข้ามกลุ่มไม่ได้)
  const ttE = DB.raw.prepare("SELECT t.*, sp.staff_code FROM timetable_entries t JOIN staff_profiles sp ON sp.user_id = t.teacher_id WHERE t.term_id = ? AND t.classroom_id = ? AND sp.group_code = 'คณิตศาสตร์' ORDER BY t.teacher_id LIMIT 1").get(termId, room11);
  const subjId = ttE.subject_id;
  // เช็คชื่อรายคาบของวิชานี้ในห้อง ม.1/1 ย้อนหลัง 5 วันทำการ: คนที่ 9 ขาดทุกคาบ (มส.) คนที่ 10 ลาป่วย (นับเป็นเวลาเรียน)
  const ents = DB.raw.prepare('SELECT t.weekday, t.slot, sp.staff_code FROM timetable_entries t JOIN staff_profiles sp ON sp.user_id = t.teacher_id WHERE t.term_id = ? AND t.classroom_id = ? AND t.subject_id = ?').all(termId, room11, subjId);
  let marked = 0;
  for (const d of pastDays) for (const e of ents.filter((x) => x.weekday === dow(d))) {
    const res = ok(await call('POST', '/api/attendance/ops', { ops: lineupOps(room11, d, [1, 1, 1, 1, 1, 1, 3, 1, 2, 5], `G${e.slot}`).map((o) => ({ ...o, slot: e.slot })) }, T[e.staff_code].cookie));
    assert.ok(res.results.every((x) => x.status === 'ok'), JSON.stringify(res.results[0])); marked++;
  }
  assert.ok(marked >= 1, 'มีคาบวิชานี้ให้เช็คย้อนหลัง');
  const tc = T[ttE.staff_code].cookie; gradeTeacher = ttE.staff_code;
  r = ok(await call('GET', '/api/grades/courses', null, tc));
  const mine = r.rows.find((c) => c.room === 'ม.1/1' && DB.raw.prepare('SELECT subject_id FROM courses WHERE id = ?').get(c.id).subject_id === subjId);
  assert.ok(mine && mine.status === 'draft', 'รายวิชาสร้างจากตารางสอนให้อัตโนมัติ');
  assert.ok(DB.raw.prepare('SELECT COUNT(*) n FROM courses WHERE term_id = ?').get(termId).n >= 12 * 6, 'สร้างครบทุกวิชาทุกห้อง');
  const id = gradeCourse = mine.id;
  let c = ok(await call('GET', `/api/grades/courses/${id}`, null, tc));
  assert.equal(c.items.length, 4); assert.equal(c.max_sum, 100); assert.equal(c.students.length, 10); assert.equal(c.can_edit, true);
  assert.ok(c.held >= 2, 'เวลาเรียนดึงจากเช็คชื่อรายคาบ');
  deny(await call('GET', `/api/grades/courses/${id}`, null, T.T05.cookie), 403, 'ครูวิชาอื่นดูไม่ได้');
  deny(await call('GET', `/api/grades/courses/${id}`, null, parentCookie), 403, 'ผู้ปกครองเปิดหน้าครูไม่ได้');
  const it = c.items.map((i) => i.id), S = c.students;
  // คนที่ 1 = 80 (4) · คนที่ 2 = 60 (2) · คนที่ 8 เว้นปลายภาค (ร) · คนอื่น 70 (3)
  const row = (p, k) => ({ student_id: p.id, scores: k === 0 ? { [it[0]]: 25, [it[1]]: 15, [it[2]]: 25, [it[3]]: 15 } : k === 1 ? { [it[0]]: 20, [it[1]]: 10, [it[2]]: 20, [it[3]]: 10 } : k === 7 ? { [it[0]]: 20, [it[1]]: 15, [it[2]]: 20 } : { [it[0]]: 22, [it[1]]: 13, [it[2]]: 22, [it[3]]: 13 }, traits: [3, 3, 3, 3, 3, 3, 3, 2], rtw: 2 });
  r = ok(await call('PUT', `/api/grades/courses/${id}/scores`, { rows: [{ student_id: S[0].id, scores: { [it[0]]: 35 } }], dry_run: true }, tc));
  assert.equal(r.ok, false, 'คะแนนเกินเต็มถูกจับได้ตอนตรวจไฟล์');
  deny(await call('PUT', `/api/grades/courses/${id}/scores`, { rows: [{ student_id: S[0].id, scores: { [it[0]]: 35 } }] }, tc), 400, 'คะแนนเกินเต็ม');
  deny(await call('PUT', `/api/grades/courses/${id}/scores`, { rows: [{ student_id: stuId['90101'], scores: { [it[0]]: 5 } }] }, tc), 400, 'นักเรียนต่างห้อง');
  deny(await call('PUT', `/api/grades/courses/${id}/scores`, { rows: [row(S[0], 0)] }, T.T05.cookie), 403, 'ครูวิชาอื่นกรอกไม่ได้');
  ok(await call('PUT', `/api/grades/courses/${id}/scores`, { rows: S.map(row) }, tc), 'บันทึกคะแนนทั้งห้อง');
  c = ok(await call('GET', `/api/grades/courses/${id}`, null, tc));
  const G = (k) => c.students[k].final;
  assert.equal(G(0), '4'); assert.equal(G(1), '2'); assert.equal(G(2), '3'); assert.equal(G(7), 'ร', 'ขาดคะแนนปลายภาค = ร');
  assert.equal(G(8), 'มส', 'ขาดเรียนเกินเกณฑ์ = มส.'); assert.equal(G(9), '3', 'ลาป่วยนับเป็นเวลาเรียน');
  assert.equal(c.students[0].trait_level, 3); assert.equal(c.students[0].total, 80);
  // นักเรียนยังไม่เห็นจนกว่าครูเปิดหรืออนุมัติ
  r = ok(await call('GET', '/api/grades/my', null, stu)); assert.ok(!r.children[0].rows.some((x) => x.id === id), 'ยังไม่เปิดให้ดู');
  r = ok(await call('PUT', `/api/grades/courses/${id}/setup`, { show_students: true }, tc));
  r = ok(await call('GET', '/api/grades/my', null, stu)); const mr = r.children[0].rows.find((x) => x.id === id);
  assert.ok(mr && mr.items.length === 4 && mr.grade === null, 'เห็นคะแนนระหว่างภาค แต่ยังไม่เห็นเกรด');
  r = ok(await call('GET', '/api/grades/my', null, parentCookie)); assert.ok(r.children[0].rows.some((x) => x.id === id), 'ผู้ปกครองเห็นเหมือนกัน');
  deny(await call('GET', '/api/grades/my', null, tc), 403, 'ครูใช้หน้าผลการเรียนของนักเรียนไม่ได้');
  // ช่องคะแนนรวมไม่ครบ 100 ส่งไม่ได้
  r = ok(await call('PUT', `/api/grades/courses/${id}/setup`, { items: c.items.map((i, k) => ({ ...i, max_score: k === 3 ? 10 : i.max_score })) }, tc)); assert.ok(r.warn, 'เตือนเมื่อรวมไม่ถึง 100');
  deny(await call('POST', `/api/grades/courses/${id}/submit`, {}, tc), 409, 'รวมไม่ถึง 100 ส่งไม่ได้');
  // ปลายภาคเต็ม 10 คะแนนเดิม 15 ต้องไม่ถูกตัด: ตั้งกลับเป็น 20
  ok(await call('PUT', `/api/grades/courses/${id}/setup`, { items: c.items }, tc));
  deny(await call('POST', `/api/grades/courses/${id}/submit`, {}, tc), 409, 'กรอกไม่ครบต้องยืนยันก่อนส่ง');
  ok(await call('POST', `/api/grades/courses/${id}/submit`, { confirm_incomplete: true }, tc));
  deny(await call('PUT', `/api/grades/courses/${id}/scores`, { rows: [row(S[0], 0)] }, tc), 409, 'ส่งแล้วแก้คะแนนไม่ได้');
  // ตรวจ: หัวหน้ากลุ่มสาระคณิต → งานวัดผล
  deny(await call('POST', `/api/grades/courses/${id}/review`, { action: 'endorse' }, T.T04.cookie), 403, 'หัวหน้าสาระอื่นเห็นชอบไม่ได้');
  r = ok(await call('GET', '/api/grades/courses?scope=review', null, T.T02.cookie)); assert.ok(r.rows.some((x) => x.id === id), 'หัวหน้าสาระเห็นในรายการรอตรวจ');
  r = ok(await call('GET', '/api/home', null, T.T02.cookie)); assert.ok(r.badges.grades_review >= 1, 'ตัวเลขรอตรวจบนหน้าแรก');
  ok(await call('POST', `/api/grades/courses/${id}/review`, { action: 'endorse', note: 'ตรวจแล้ว' }, T.T02.cookie));
  deny(await call('POST', `/api/grades/courses/${id}/review`, { action: 'approve' }, T.T02.cookie), 403, 'หัวหน้าสาระอนุมัติเองไม่ได้');
  r = ok(await call('GET', '/api/home', null, T.T14.cookie)); assert.ok(r.badges.grades_review >= 1, 'งานวัดผลเห็นงานรออนุมัติ');
  ok(await call('POST', `/api/grades/courses/${id}/review`, { action: 'approve' }, T.T14.cookie), 'งานวัดผลอนุมัติ');
  c = ok(await call('GET', `/api/grades/courses/${id}`, null, tc));
  assert.equal(c.course.status, 'approved'); assert.equal(c.can_edit, false); assert.equal(c.students[0].final, '4');
  assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM course_results WHERE course_id = ? AND grade IS NOT NULL").get(id).n, 10, 'เก็บผล ณ วันอนุมัติ');
  r = ok(await call('GET', '/api/grades/my', null, stu)); const ar = r.children[0].rows.find((x) => x.id === id);
  assert.equal(ar.grade, c.students.find((p) => p.id === r.children[0].id).final, 'นักเรียนเห็นเกรดหลังอนุมัติ');
  assert.ok(r.children[0].gpa != null, 'คิด GPA');
  // แก้ มส.
  const ms = c.students[8];
  deny(await call('POST', `/api/grades/courses/${id}/fix`, { student_id: ms.id, grade: '2', note: 'สอบแก้ตัว' }, tc), 400, 'มส. แก้ได้ไม่เกิน 1');
  deny(await call('POST', `/api/grades/courses/${id}/fix`, { student_id: c.students[0].id, grade: '1', note: 'x' }, tc), 400, 'เกรดปกติแก้ไม่ได้');
  ok(await call('POST', `/api/grades/courses/${id}/fix`, { student_id: ms.id, grade: '1', note: 'เรียนชดเชยและสอบแก้ตัวผ่าน' }, tc));
  deny(await call('POST', `/api/grades/courses/${id}/fix-review`, { student_id: ms.id, action: 'approve' }, T.T03.cookie), 403, 'ครูทั่วไปอนุมัติแก้ผลไม่ได้');
  ok(await call('POST', `/api/grades/courses/${id}/fix-review`, { student_id: ms.id, action: 'approve' }, T.T08.cookie), 'งานทะเบียนอนุมัติแก้ผล');
  c = ok(await call('GET', `/api/grades/courses/${id}`, null, tc));
  assert.equal(c.students[8].grade, 'มส'); assert.equal(c.students[8].final, '1', 'ผลหลังแก้');
  // ส่งคืน: ต้องมีเหตุผล แล้วครูเห็นงานที่ถูกส่งคืน
  const other2 = r = ok(await call('GET', '/api/grades/courses', null, tc)).rows.find((x) => x.id !== id && x.status === 'draft');
  ok(await call('POST', `/api/grades/courses/${other2.id}/submit`, { confirm_incomplete: true }, tc));
  deny(await call('POST', `/api/grades/courses/${other2.id}/review`, { action: 'return' }, T.T14.cookie), 400, 'ส่งคืนต้องมีเหตุผล');
  ok(await call('POST', `/api/grades/courses/${other2.id}/review`, { action: 'return', note: 'ยังไม่กรอกคะแนน' }, T.T14.cookie));
  r = ok(await call('GET', '/api/home', null, tc)); assert.ok(r.badges.grades_returned >= 1, 'ครูเห็นว่าถูกส่งคืน');
  // สรุปรายห้อง
  r = ok(await call('GET', `/api/grades/class?classroom_id=${room11}`, null, T.T02.cookie));
  assert.equal(r.students.length, 10); assert.ok(r.courses.some((x) => x.id === id && x.status === 'approved'));
  assert.equal(r.students[0].g[id], '4', 'ครูประจำชั้นเห็นเกรดรายวิชาที่อนุมัติ');
  deny(await call('GET', `/api/grades/class?classroom_id=${room11}`, null, T.T05.cookie), 403, 'ครูประจำชั้นห้องอื่นดูไม่ได้');
  ok(await call('GET', `/api/grades/class?classroom_id=${room11}`, null, T.T14.cookie));
  r = ok(await call('GET', '/api/grades/courses?scope=all', null, T.T14.cookie)); assert.ok(r.counts.approved >= 1);
  deny(await call('GET', '/api/grades/courses?scope=all', null, T.T03.cookie), 403, 'ครูทั่วไปดูทั้งโรงเรียนไม่ได้');
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action LIKE 'grades.%'").get().n >= 8, 'บันทึกการแก้ไขครบ');
  for (let i = 0; i < 48; i++) tick();
}

// ---------------------------------------------------------------- 15. วาดหน้าจอจริงด้วยข้อมูลจริง (ไม่ใช้เบราว์เซอร์)
section('15. วาดหน้าจอใหม่ทุกหน้าตามบทบาท ด้วยข้อมูลจากระบบหลังบ้าน');
{
  const html = [];
  const mkEl = () => {
    const el = { _h: '', value: String(room11), dataset: {}, className: '', style: {}, disabled: false, textContent: '', hidden: false,
      addEventListener() {}, querySelector: () => mkEl(), querySelectorAll: () => [], remove() {}, reset() {}, appendChild: (c) => c, classList: { add() {}, remove() {} } };
    Object.defineProperty(el, 'innerHTML', { get: () => el._h, set: (v) => { el._h = v; html.push(v); } });
    return el;
  };
  const who = { cookie: null };
  const viaWorker = async (method, path, body) => { const res = await call(method, path, body, who.cookie); if (res.status !== 200) { const e = new Error(res.data.error || res.status); e.status = res.status; throw e; } return res.data; };
  const pages = {};
  const st = { me: null };
  const helpers = { pages, api: viaWorker, GET: (p) => viaWorker('GET', p), $: () => mkEl(), esc: (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), toast() {}, onSubmit() {}, state: st,
    todayTH: () => today, thaiDate: (d) => String(d), thaiTime: (d) => String(d || ''), app: mkEl(), xbar: () => '', parseCSV: () => [], downloadCSV() {}, mapRows() {}, normGrade: (g) => g, adminTabs: [], logout() {}, templateBox: () => '' };
  (await import(pathToFileURL(`${ROOT}/public/office.js`).href)).install(helpers);
  (await import(pathToFileURL(`${ROOT}/public/school.js`).href)).install(helpers);
  (await import(pathToFileURL(`${ROOT}/public/grades.js`).href)).install(helpers);
  (await import(pathToFileURL(`${ROOT}/public/ttedit.js`).href)).install(helpers);
  const leaveId = DB.raw.prepare("SELECT id FROM requests WHERE kind = 'staff_leave' ORDER BY id LIMIT 1").get().id;
  const as = async (cookie, page, qs = '', arg) => {
    who.cookie = cookie;
    st.me = ok(await call('GET', '/api/me', null, cookie));
    html.length = 0;
    const realInterval = globalThis.setInterval; globalThis.setInterval = () => 0;
    try { await pages[page](new URLSearchParams(qs), arg); } finally { globalThis.setInterval = realInterval; }
    const out = html.join('\n');
    assert.ok(out.length > 40, `${page}?${qs} ว่างเปล่า`);
    assert.ok(!/undefined|NaN|\[object /.test(out.replace(/<[^>]*>/g, ' ')), `${page}?${qs} มีค่าผิดในหน้าจอ: ${(out.replace(/<[^>]*>/g, ' ').match(/.{0,60}(undefined|NaN|\[object ).{0,40}/) || [])[0]}`);
    for (const tag of ['div', 'ul', 'li', 'form', 'select', 'span', 'a', 'button', 'label']) {
      const o = (out.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length, c = (out.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      assert.equal(o, c, `${page}?${qs} แท็ก <${tag}> เปิด ${o} ปิด ${c}`);
    }
    if (process.env.UI_DUMP) writeFileSync(`${process.env.UI_DUMP}/${page}${arg ? '-' + arg : ''}-${qs.replace(/\W/g, '_')}-${who.cookie === parentCookie ? 'parent' : who.cookie === stu ? 'student' : Object.keys(T).find((k) => T[k].cookie === who.cookie) || 'admin'}.html`, out);
    tick();
    return out;
  };
  globalThis.__renderAs = as; globalThis.__renderHelpers = helpers; // ใช้ซ้ำในหัวข้อ 17-18
  const dir = T.T01.cookie;
  let o;
  o = await as(dir, 'home'); assert.ok(o.includes('ลา/สอนแทน') && o.includes('เคสสาย/กักแถวซ้ำ') && o.includes('ครูเข้าแถว') && o.includes('พลังสมาธิ'), 'ผู้บริหารเห็นไอคอนครบ');
  o = await as(T.T03.cookie, 'home'); assert.ok(o.includes('ลา/สอนแทน') && !o.includes('เคสสาย/กักแถวซ้ำ') && !o.includes('ครูเข้าแถว'), 'ครูทั่วไปไม่เห็นเมนูผู้บริหาร');
  o = await as(parentCookie, 'home'); assert.ok(o.includes('ลาให้บุตรหลาน') && o.includes('พลังสมาธิ') && !o.includes('ชุมนุม'), 'ผู้ปกครองเห็นเมนูของผู้ปกครอง');
  o = await as(stu, 'home'); assert.ok(o.includes('ยื่นใบลา') && o.includes('ชุมนุม'), 'นักเรียนเห็นใบลาและชุมนุม');
  for (const t of ['mine', 'new', 'subs', 'queue', 'unchecked', 'stats']) await as(dir, 'leave', 't=' + t);
  o = await as(dir, 'leave', 't=stats'); assert.ok(o.includes('ครูเจ้าของคาบ') && o.includes('รายกลุ่มสาระ'), 'ผู้บริหารเห็นสถิติทั้งโรงเรียน');
  for (const t of ['mine', 'subs', 'queue']) await as(T.T02.cookie, 'leave', 't=' + t);
  for (const t of ['mine', 'subs', 'stats']) await as(T.T03.cookie, 'leave', 't=' + t);
  o = await as(T.T03.cookie, 'leave', 't=stats'); assert.ok(!o.includes('ครูเจ้าของคาบ'), 'ครูทั่วไปเห็นเฉพาะของตัวเอง');
  o = await as(dir, 'leave', '', String(leaveId)); assert.ok(o.includes('จัดครูสอนแทน'));
  o = await as(T.T03.cookie, 'leave', '', String(leaveId));
  for (const t of ['list', 'new']) { await as(T.T02.cookie, 'sleave', 't=' + t); await as(parentCookie, 'sleave', 't=' + t); await as(stu, 'sleave', 't=' + t); }
  o = await as(T.T09.cookie, 'cases'); assert.ok(o.includes('N22'));
  await as(dir, 'cases');
  for (const t of ['all', 'my', 'new', 'moves']) await as(T.T10.cookie, 'clubs', 't=' + t);
  o = await as(stu, 'clubs'); assert.ok(o.includes('ชุมนุมของฉัน'));
  await as(T.T05.cookie, 'clubs', 't=my');
  for (const t of ['list', 'noti', 'post']) { await as(dir, 'news', 't=' + t); await as(T.T12.cookie, 'news', 't=' + t); }
  o = await as(T.T03.cookie, 'news', 't=list'); assert.ok(!o.includes('ลงข่าว/ส่งหนังสือ'), 'ครูทั่วไปไม่เห็นแท็บลงข่าว');
  await as(parentCookie, 'news', 't=list'); await as(stu, 'news', 't=noti');
  o = await as(T.T10.cookie, 'news', 't=web'); assert.ok(o.includes('ขึ้นเว็บแล้ว 1 ข่าว') && o.includes('เปิดหน้าเว็บเพื่อแก้ไข'), 'เจ้าหน้าที่เว็บไซต์เห็นรายการและไปแก้หน้าเว็บได้');
  o = await as(dir, 'news', 't=web'); assert.ok(o.includes('เปิดหน้าเว็บเพื่อแก้ไข') && !o.includes('อนุมัติขึ้นเว็บ'), 'ผู้บริหารแก้หน้าเว็บด้วยดินสอได้ (เหมือน ผอ. ในเว็บเดิม) แต่ไม่กดอนุมัติในคิว');
  o = await as(T.T12.cookie, 'news', 't=list'); assert.ok(o.includes('ขึ้นเว็บแล้ว'), 'ผู้ลงข่าวเห็นสถานะขึ้นเว็บของข่าวตัวเอง');
  assert.ok(!(await as(T.T03.cookie, 'news', 't=list')).includes('เว็บไซต์โรงเรียน'), 'ครูทั่วไปไม่เห็นแท็บเว็บไซต์');
  for (const t of ['deposit', 'pending', 'sum']) await as(T.T11.cookie, 'waste', 't=' + t);
  o = await as(T.T03.cookie, 'waste', 't=deposit'); assert.ok(o.includes('ผู้รับผิดชอบธนาคารขยะจะยืนยันก่อน'));
  o = await as(T.T12.cookie, 'staffatt'); assert.ok(o.includes('ครูเข้าแถว'));
  await as(dir, 'staffatt', 'date=' + nextMon);
  o = await as(admin, 'samathi'); assert.ok(o.includes('นักเรียนที่เปิดใช้') && o.includes('สร้างกุญแจใหม่'));
  o = await as(dir, 'samathi'); assert.ok(!o.includes('สร้างกุญแจใหม่'), 'ผู้บริหารไม่เห็นปุ่มสร้างกุญแจ');
  o = await as(parentCookie, 'samathi'); assert.ok(o.includes('ผู้ปกครองปิดได้ทุกเมื่อ'));
  o = await as(stu, 'samathi');
  // คะแนน ปพ.5
  const tcode = gradeTeacher;
  const tk = T[tcode].cookie;
  o = await as(T.T03.cookie, 'home'); assert.ok(o.includes('คะแนน ปพ.5'));
  o = await as(stu, 'home'); assert.ok(o.includes('ผลการเรียน'));
  for (const t of ['mine', 'class']) await as(tk, 'grades', 't=' + t);
  for (const t of ['mine', 'review', 'all', 'class']) await as(T.T14.cookie, 'grades', 't=' + t);
  await as(T.T02.cookie, 'grades', 't=review');
  for (const s of ['scores', 'traits', 'setup', 'pp5', 'fix']) await as(tk, 'grades', 's=' + s, String(gradeCourse));
  o = await as(T.T14.cookie, 'grades', 's=pp5', String(gradeCourse)); assert.ok(o.includes('แบบบันทึกผลการพัฒนาคุณภาพผู้เรียน (ปพ.5)'));
  o = await as(T.T08.cookie, 'grades', 's=fix', String(gradeCourse));
  const draftC = DB.raw.prepare("SELECT c.id FROM courses c WHERE c.status = 'draft' AND EXISTS (SELECT 1 FROM timetable_entries t WHERE t.subject_id = c.subject_id AND t.classroom_id = c.classroom_id AND t.teacher_id = ?) LIMIT 1").get(T[tcode].id).id;
  for (const s of ['scores', 'traits', 'setup', 'import', 'pp5']) await as(tk, 'grades', 's=' + s, String(draftC));
  const actC = DB.raw.prepare("SELECT id FROM courses WHERE kind = 'activity' LIMIT 1").get();
  if (actC) { const ac = Object.keys(T).find((k) => T[k].id === DB.raw.prepare('SELECT teacher_id FROM courses WHERE id = ?').get(actC.id).teacher_id); await as(T[ac].cookie, 'grades', 's=scores', String(actC.id)); await as(T[ac].cookie, 'grades', 's=pp5', String(actC.id)); }
  o = await as(stu, 'results'); assert.ok(o.includes('GPA'));
  await as(parentCookie, 'results');
  // แก้ตารางสอน: งานตารางสอนเห็นทุกแท็บ ครูทั่วไปเห็นแค่ข้อความแนะนำ
  for (const v of ['room', 'teacher', 'clash', 'load', 'copy']) await as(T.T08.cookie, 'ttedit', 'v=' + v);
  o = await as(T.T08.cookie, 'ttedit', 'v=room&c=' + room11); assert.ok(o.includes('ตารางเรียน ม.1/1') && o.includes('tte-cell'));
  o = await as(T.T08.cookie, 'ttedit', 'v=teacher&t=' + T.T02.id); assert.ok(o.includes('ตารางสอน นางสาวคณิตา'));
  o = await as(T.T03.cookie, 'ttedit'); assert.ok(o.includes('หน้านี้สำหรับงานตารางสอน'), 'ครูทั่วไปแก้ตารางไม่ได้');
  o = await as(T.T08.cookie, 'timetable', 'c=' + room11); assert.ok(o.includes('แก้ตาราง'), 'งานตารางสอนเห็นปุ่มแก้ตาราง');
  o = await as(T.T03.cookie, 'timetable'); assert.ok(!o.includes('#/ttedit'), 'ครูทั่วไปไม่เห็นปุ่มแก้ตาราง');
}

// ---------------------------------------------------------------- 16. แก้ตารางสอนในระบบ
section('16. แก้ตารางสอนทีละคาบ: เพิ่ม ย้าย ลบ เช็คตารางชน คาบที่มีสอนแทน และคัดลอกจากภาคก่อน');
{
  const tt = T.T08.cookie;
  deny(await call('GET', '/api/timetable/edit', null, T.T03.cookie), 403, 'ครูทั่วไปเปิดหน้าแก้ตารางไม่ได้');
  deny(await call('POST', '/api/timetable/entries', { weekday: 1, slot: 1, classroom_id: room11, teacher_id: T.T03.id, code: 'X1' }, T.T03.cookie), 403, 'ครูแก้ตารางเองไม่ได้');
  let d = ok(await call('GET', '/api/timetable/edit', null, tt));
  assert.equal(d.entries.length, DB.raw.prepare('SELECT COUNT(*) n FROM timetable_entries WHERE term_id = ?').get(termId).n);
  assert.equal(d.clashes.teacher.length + d.clashes.room.length, 0, 'ตารางนำเข้าไม่ชน');
  assert.ok(d.slots.length === 7 && d.slots.every((x) => x.slot > 0), 'ไม่รวมคาบเข้าแถว');
  // ช่องว่างของ ม.1/1 และครูที่ว่าง/ไม่ว่างในช่องนั้น
  const used = new Set(d.entries.filter((e) => e.c === room11).map((e) => e.w + '|' + e.s));
  let w = 0, s2 = 0;
  for (let a = 1; a <= 5 && !w; a++) for (let b = 1; b <= 7; b++) if (!used.has(a + '|' + b)) { w = a; s2 = b; break; }
  assert.ok(w, 'มีช่องว่างใน ม.1/1');
  const busyT = new Set(d.entries.filter((e) => e.w === w && e.s === s2).map((e) => e.t));
  const freeT = Object.values(T).find((t) => !busyT.has(t.id) && t.id !== T.T01.id).id;
  const busyE = d.entries.find((e) => e.w === w && e.s === s2 && e.c !== room11);
  r = ok(await call('POST', '/api/timetable/entries', { weekday: w, slot: s2, classroom_id: room11, teacher_id: freeT, code: 'I21201', name: 'การศึกษาค้นคว้า', place: 'ห้องสมุด' }, tt));
  assert.ok(r.ok && r.id, 'เพิ่มคาบในช่องว่าง');
  const added = r.id;
  assert.ok(DB.raw.prepare("SELECT 1 FROM subjects WHERE term_id = ? AND code = 'I21201'").get(termId), 'สร้างวิชาใหม่ให้');
  deny(await call('POST', '/api/timetable/entries', { weekday: w, slot: s2, classroom_id: room11, teacher_id: freeT, code: 'I21201' }, tt), 409, 'ครูคนเดิมห้องเดิมคาบเดิมซ้ำไม่ได้');
  // ครูที่สอนห้องอื่นอยู่ + ห้องนี้มีวิชาอื่นแล้ว → เตือน ยังไม่บันทึก
  const sci = DB.raw.prepare("SELECT id FROM subjects WHERE term_id = ? AND code LIKE 'ว%' LIMIT 1").get(termId).id;
  r = ok(await call('POST', '/api/timetable/entries', { weekday: w, slot: s2, classroom_id: room11, teacher_id: busyE.t, subject_id: sci }, tt));
  assert.equal(r.ok, false); assert.equal(r.clashes.length, 2, JSON.stringify(r.clashes));
  assert.ok(!DB.raw.prepare('SELECT 1 FROM timetable_entries WHERE term_id = ? AND weekday = ? AND slot = ? AND classroom_id = ? AND teacher_id = ?').get(termId, w, s2, room11, busyE.t), 'ยังไม่บันทึกเมื่อชน');
  r = ok(await call('POST', '/api/timetable/entries', { weekday: w, slot: s2, classroom_id: room11, teacher_id: busyE.t, subject_id: sci, force: true }, tt));
  assert.ok(r.ok && r.forced); const forced = r.id;
  d = ok(await call('GET', '/api/timetable/edit', null, tt));
  assert.ok(d.clashes.teacher.some((c) => c.teacher_id === busyE.t && c.weekday === w && c.slot === s2), 'หน้าตารางชนเห็นครูสอนสองห้อง');
  assert.ok(d.clashes.room.some((c) => c.classroom_id === room11), 'หน้าตารางชนเห็นห้องมีสองวิชา');
  // ย้ายคาบที่ชนไปช่องที่ครูว่างและห้องว่าง → หายชน
  const tBusy = new Set(d.entries.filter((e) => e.t === busyE.t).map((e) => e.w + '|' + e.s));
  const used2 = new Set(d.entries.filter((e) => e.c === room11).map((e) => e.w + '|' + e.s));
  let mv = null;
  for (let a = 1; a <= 5 && !mv; a++) for (let b = 1; b <= 7; b++) if (!tBusy.has(a + '|' + b) && !used2.has(a + '|' + b)) { mv = [a, b]; break; }
  assert.ok(mv, 'มีช่องให้ย้าย');
  r = ok(await call('PUT', `/api/timetable/entries/${forced}`, { weekday: mv[0], slot: mv[1], classroom_id: room11, teacher_id: busyE.t, subject_id: sci }, tt));
  assert.ok(r.ok, JSON.stringify(r));
  d = ok(await call('GET', '/api/timetable/edit', null, tt));
  assert.equal(d.clashes.teacher.length + d.clashes.room.length, 0, 'ย้ายแล้วไม่ชน');
  deny(await call('PUT', `/api/timetable/entries/${forced}`, { weekday: mv[0], slot: 9, classroom_id: room11, teacher_id: busyE.t, subject_id: sci }, tt), 400, 'คาบที่ไม่มีในภาคนี้');
  deny(await call('PUT', `/api/timetable/entries/${forced}`, { weekday: mv[0], slot: mv[1], classroom_id: room11, teacher_id: DB.raw.prepare("SELECT id FROM users WHERE kind = 'guardian' LIMIT 1").get().id, subject_id: sci }, tt), 400, 'ผู้ปกครองเป็นครูผู้สอนไม่ได้');
  // คาบที่มีประวัติสอนแทน: ย้าย/ลบไม่ได้ เปลี่ยนสถานที่ได้
  const sub = DB.raw.prepare('SELECT t.* FROM substitutions x JOIN timetable_entries t ON t.id = x.timetable_entry_id LIMIT 1').get();
  assert.ok(sub, 'มีคาบที่เคยสอนแทน');
  const base = { weekday: sub.weekday, slot: sub.slot, classroom_id: sub.classroom_id, teacher_id: sub.teacher_id, subject_id: sub.subject_id };
  deny(await call('PUT', `/api/timetable/entries/${sub.id}`, { ...base, slot: sub.slot === 1 ? 2 : 1, force: true }, tt), 409, 'ย้ายคาบที่มีสอนแทนไม่ได้');
  deny(await call('DELETE', `/api/timetable/entries/${sub.id}`, null, tt), 409, 'ลบคาบที่มีสอนแทนไม่ได้');
  r = ok(await call('PUT', `/api/timetable/entries/${sub.id}`, { ...base, place: 'ห้องปฏิบัติการ' }, tt)); assert.ok(r.ok);
  assert.equal(DB.raw.prepare('SELECT place FROM timetable_entries WHERE id = ?').get(sub.id).place, 'ห้องปฏิบัติการ');
  // ลบคาบที่เพิ่ม · ครูทั่วไปลบไม่ได้
  deny(await call('DELETE', `/api/timetable/entries/${added}`, null, T.T03.cookie), 403);
  ok(await call('DELETE', `/api/timetable/entries/${added}`, null, tt));
  ok(await call('DELETE', `/api/timetable/entries/${forced}`, null, tt));
  deny(await call('DELETE', `/api/timetable/entries/${added}`, null, tt), 404);
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action IN ('timetable.add','timetable.edit','timetable.delete')").get().n >= 6, 'บันทึกการแก้ตารางครบ');
  // นำเข้าแบบแม่แบบ 12 ช่อง: ครูจับคู่ด้วยชื่อได้ และภาคเรียนต้องตรงกับภาคปัจจุบัน
  const row12 = { term: '2/2569', teacher: 'นางสังคม รักถิ่นดี', day: 'จันทร์', slot: '1', classroom: 'ม.1/1', code: 'ส21101', name: 'สังคมศึกษา', place: '' };
  r = ok(await call('POST', '/api/admin/import/timetable', { rows: [row12], dry_run: true }, tt)); assert.ok(r.ok && r.valid === 1, JSON.stringify(r));
  r = ok(await call('POST', '/api/admin/import/timetable', { rows: [{ ...row12, term: '1/2570' }], dry_run: true }, tt)); assert.ok(!r.ok && /ไม่ตรงกับภาคปัจจุบัน/.test(r.errors[0].error));
  // คัดลอกเข้าภาคใหม่ทับตารางที่มีสอนแทนไม่ได้
  deny(await call('POST', '/api/timetable/copy', { from_term_id: termId }, tt), 400, 'ต้นทางเป็นภาคเดียวกันไม่ได้');
  // ภาคใหม่ 1/2570: ห้อง ม.1-ม.5 (ไม่มี ม.6) แล้วคัดลอกตารางจาก 2/2569
  const nAll = DB.raw.prepare('SELECT COUNT(*) n FROM timetable_entries WHERE term_id = ?').get(termId).n;
  const nM6 = DB.raw.prepare("SELECT COUNT(*) n FROM timetable_entries t JOIN classrooms c ON c.id = t.classroom_id WHERE t.term_id = ? AND c.grade_code = 'M6'").get(termId).n;
  r = ok(await call('PUT', '/api/admin/terms', { year_be: 2570, term_no: 1, starts_on: addDays(termEnd, 20), ends_on: addDays(termEnd, 160), is_current: true, slots }, admin));
  const newTerm = r.term_id;
  ok(await call('PUT', '/api/admin/classrooms', { term_id: newTerm, rooms: ['M1', 'M2', 'M3', 'M4', 'M5'].map((g) => ({ grade_code: g, count: 2 })) }, admin));
  d = ok(await call('GET', '/api/timetable/edit', null, tt));
  assert.equal(d.entries.length, 0); assert.ok(d.other_terms.some((t) => t.id === termId && t.n === nAll), 'เห็นภาคก่อนพร้อมจำนวนคาบ');
  r = ok(await call('POST', '/api/timetable/copy', { from_term_id: termId, dry_run: true }, tt));
  assert.deepEqual(r.skipped_rooms.sort(), ['ม.6/1', 'ม.6/2']); assert.equal(r.copy, nAll - nM6);
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM timetable_entries WHERE term_id = ?').get(newTerm).n, 0, 'ตรวจก่อนยังไม่คัดลอก');
  r = ok(await call('POST', '/api/timetable/copy', { from_term_id: termId }, tt)); assert.equal(r.copied, nAll - nM6);
  assert.ok(DB.raw.prepare('SELECT COUNT(*) n FROM subjects WHERE term_id = ?').get(newTerm).n >= 5, 'คัดลอกวิชาด้วย');
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM timetable_entries t JOIN subjects s ON s.id = t.subject_id WHERE t.term_id = ? AND s.term_id != ?').get(newTerm, newTerm).n, 0, 'ทุกคาบชี้วิชาของภาคใหม่');
  deny(await call('POST', '/api/timetable/copy', { from_term_id: termId }, tt), 409, 'มีตารางแล้วต้องติ๊กแทนที่');
  r = ok(await call('POST', '/api/timetable/copy', { from_term_id: termId, replace: true }, tt)); assert.equal(r.copied, nAll - nM6, 'แทนที่ได้เมื่อยังไม่มีสอนแทน');
  // คืนภาคเดิมเป็นภาคปัจจุบัน และลบข้อมูลภาคทดลอง (ไม่ให้ปนกับข้อมูลที่ส่งออก)
  DB.raw.exec(`UPDATE academic_terms SET is_current = (id = ${termId});
    DELETE FROM timetable_entries WHERE term_id = ${newTerm}; DELETE FROM subjects WHERE term_id = ${newTerm}; DELETE FROM classrooms WHERE term_id = ${newTerm};
    DELETE FROM period_slots WHERE term_id = ${newTerm}; DELETE FROM holidays WHERE term_id = ${newTerm}; DELETE FROM settings WHERE key LIKE 'rules.${newTerm}.%'; DELETE FROM academic_terms WHERE id = ${newTerm};`);
  d = ok(await call('GET', '/api/timetable/edit', null, tt)); assert.equal(d.term.id, termId);
}

// ---------------------------------------------------------------- 17. เว็บไซต์โรงเรียน
section('17. เว็บไซต์โรงเรียน: ส่งข่าวขึ้นเว็บ ตรวจ อนุมัติ ส่งกลับ แก้ไข ข้อมูลหน้าเว็บ และหน้าสาธารณะ');
{
  const web = T.T10.cookie, pr = T.T12.cookie;
  const rpc = async (fn, args = [], cookie, hdr) => call('POST', '/api/site/rpc/' + fn, args, cookie, hdr);
  const site = async () => { const r = ok(await rpc('getSiteData')).r; return { ...r, rows: r.news.map((n) => ({ ...n, id: Number(n.id) })) }; };
  const pubNews = async (id) => call('POST', '/api/site/rpc/getNewsItem', [id]);
  const pubOne = async (id) => { const r = ok(await pubNews(id)).r; return { ...r, body: r.content }; };
  let d = ok(await call('POST', '/api/news', { title: 'กีฬาสีประจำปี (ทดสอบ)', body: 'แข่งขันวันศุกร์', audience: 'both' }, pr));
  const nid = d.id; assert.match(d.web, /รอเจ้าหน้าที่เว็บไซต์/);
  assert.ok(DB.raw.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND entity = 'news' AND entity_id = ? AND title LIKE 'ข่าวรอตรวจ%'").get(T.T10.id, String(nid)), 'แจ้งเจ้าหน้าที่เว็บไซต์');
  d = ok(await call('GET', '/api/home', null, web)); assert.equal(d.badges.web_pending, 1, 'ตัวเลขงานค้างบนหน้าแรก');
  d = ok(await call('GET', '/api/web/queue', null, web)); assert.deepEqual(d.pending.map((x) => x.id), [nid]); assert.equal(d.can_decide, true);
  deny(await call('GET', '/api/web/queue', null, T.T03.cookie), 403);
  d = ok(await call('GET', '/api/web/queue', null, T.T01.cookie)); assert.equal(d.can_decide, false, 'ผู้บริหารดูได้อย่างเดียว');
  deny(await call('POST', `/api/news/${nid}/web`, { action: 'approve' }, pr), 403, 'ผู้ลงข่าวอนุมัติเองไม่ได้');
  deny(await call('POST', `/api/news/${nid}/web`, { action: 'approve' }, T.T01.cookie), 403, 'ผู้บริหารไม่ใช่เจ้าหน้าที่เว็บไซต์');
  assert.ok(!(await site()).rows.some((x) => x.id === nid), 'ยังไม่ขึ้นเว็บก่อนอนุมัติ');
  deny(await pubNews(nid), 404);
  // ส่งกลับ (ต้องมีเหตุผล) → ผู้ลงข่าวเห็นเหตุผล คนอื่นไม่เห็น
  deny(await call('POST', `/api/news/${nid}/web`, { action: 'return' }, web), 400, 'ส่งกลับต้องมีเหตุผล');
  ok(await call('POST', `/api/news/${nid}/web`, { action: 'return', reason: 'ขอเพิ่มเวลาและสถานที่' }, web));
  d = ok(await call('GET', '/api/news', null, pr)).rows.find((x) => x.id === nid); assert.equal(d.web_status, 'returned'); assert.equal(d.web_note, 'ขอเพิ่มเวลาและสถานที่'); assert.equal(d.mine, 1);
  d = ok(await call('GET', '/api/news', null, T.T03.cookie)).rows.find((x) => x.id === nid); assert.equal(d.web_note, null, 'คนอื่นไม่เห็นเหตุผลที่ส่งกลับ');
  assert.ok(DB.raw.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND title LIKE 'ข่าวถูกส่งกลับ%'").get(T.T12.id), 'แจ้งผู้ลงข่าว');
  deny(await call('POST', `/api/news/${nid}/web`, { action: 'approve' }, web), 409, 'ข่าวที่ส่งกลับต้องแก้ก่อน');
  // แก้แล้วส่งตรวจใหม่ → อนุมัติ → ขึ้นเว็บ
  deny(await call('PUT', `/api/news/${nid}`, { title: 'แก้โดยคนอื่น' }, T.T03.cookie), 403, 'แก้ข่าวคนอื่นไม่ได้');
  d = ok(await call('PUT', `/api/news/${nid}`, { body: 'แข่งขันวันศุกร์ 08.30 น. ที่สนามโรงเรียน' }, pr)); assert.match(d.web, /รอเจ้าหน้าที่เว็บไซต์ตรวจ/);
  d = ok(await call('POST', `/api/news/${nid}/web`, { action: 'approve' }, web)); assert.equal(d.message, 'ขึ้นเว็บไซต์แล้ว');
  assert.ok(DB.raw.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND title LIKE 'ข่าวขึ้นเว็บไซต์แล้ว%'").get(T.T12.id));
  d = await pubOne(nid); assert.equal(d.title, 'กีฬาสีประจำปี (ทดสอบ)'); assert.match(d.body, /08\.30/);
  // แก้ข่าวที่ขึ้นเว็บแล้ว → บนเว็บยังเป็นฉบับเดิมจนกว่าจะอนุมัติใหม่
  d = ok(await call('PUT', `/api/news/${nid}`, { title: 'กีฬาสีประจำปี 2569 (ทดสอบ)' }, pr)); assert.match(d.web, /บนเว็บยังเป็นฉบับเดิม/);
  assert.equal((await pubOne(nid)).title, 'กีฬาสีประจำปี (ทดสอบ)', 'ฉบับที่อนุมัติยังอยู่บนเว็บ');
  d = ok(await call('PUT', `/api/news/${nid}`, { pinned: true }, pr)); assert.match(d.web, /รอเจ้าหน้าที่/, 'ยังรอตรวจฉบับแก้อยู่');
  ok(await call('POST', `/api/news/${nid}/web`, { action: 'approve' }, web));
  assert.equal((await pubOne(nid)).title, 'กีฬาสีประจำปี 2569 (ทดสอบ)');
  d = ok(await call('PUT', `/api/news/${nid}`, { pinned: true }, pr)); assert.equal(d.web, '', 'แก้เฉพาะปักหมุด ไม่ต้องตรวจใหม่');
  assert.ok((await site()).rows[0].id === nid && (await site()).rows[0].pinned, 'ข่าวปักหมุดอยู่บนสุด');
  // เจ้าหน้าที่เว็บไซต์ลงข่าวเอง = ขึ้นเว็บทันที · หนังสือลับไม่ขึ้นเว็บ · ผู้บริหารแก้ข่าวทุกข่าวได้
  r = ok(await call('POST', '/api/news', { title: 'ปิดภาคเรียน (ทดสอบ)', body: 'x', audience: 'public' }, T.T01.cookie)); const dirNews = r.id; assert.match(r.web, /รอ/);
  DB.raw.prepare("INSERT OR IGNORE INTO user_roles (user_id, role_key) VALUES (?, 'news')").run(T.T10.id);
  r = ok(await call('POST', '/api/news', { title: 'ประกาศผลสอบ (ทดสอบ)', body: 'ดูผลที่ห้องทะเบียน', audience: 'public', category: 'ประกาศ' }, web)); assert.equal(r.web, 'ขึ้นเว็บไซต์แล้ว');
  const webOwn = r.id;
  ok(await call('PUT', `/api/news/${dirNews}`, { audience: 'staff' }, T.T01.cookie));
  assert.equal(DB.raw.prepare('SELECT web_status FROM news WHERE id = ?').get(dirNews).web_status, null, 'เปลี่ยนเป็นภายในแล้วไม่อยู่ในคิวเว็บ');
  d = ok(await call('PUT', `/api/news/${webOwn}`, { audience: 'staff' }, web)); assert.equal(d.web, 'เอาออกจากเว็บไซต์แล้ว');
  deny(await pubNews(webOwn), 404);
  ok(await call('PUT', `/api/news/${webOwn}`, { audience: 'public' }, web));
  const secretId = DB.raw.prepare('SELECT id FROM news WHERE recipients_only = 1').get().id;
  d = ok(await call('PUT', `/api/news/${secretId}`, { audience: 'public' }, T.T01.cookie));
  assert.equal(DB.raw.prepare('SELECT audience, web_status FROM news WHERE id = ?').get(secretId).audience, 'staff', 'หนังสือลับขึ้นเว็บไม่ได้');
  // เอาออกจากเว็บ (ส่งกลับข่าวที่ขึ้นแล้ว) และลบข่าว
  d = ok(await call('POST', `/api/news/${webOwn}/web`, { action: 'return', reason: 'ประกาศหมดเวลาแล้ว' }, web)); assert.match(d.message, /เอาออกจากเว็บไซต์/);
  deny(await pubNews(webOwn), 404);
  deny(await call('DELETE', `/api/news/${nid}`, null, T.T03.cookie), 403);
  // หน้าสาธารณะแบบเดิม (getSiteData): ข่าวที่อนุมัติแล้วเท่านั้น นับคนอ่าน
  for (let i = 1; i <= 3; i++) ok(await call('POST', '/api/news', { title: `ข่าวกิจกรรมที่ ${i} (ทดสอบ)`, body: 'รายละเอียด '.repeat(40), audience: 'public' }, web));
  d = await site();
  assert.ok(d.rows.length >= 4 && d.rows.every((x) => x.id !== secretId && x.id !== webOwn), 'หน้าเว็บมีเฉพาะข่าวที่อนุมัติ');
  assert.ok(d.rows.every((x) => !('content' in x)), 'รายการข่าวไม่ส่งเนื้อหาเต็ม');
  await pubOne(nid); assert.ok(DB.raw.prepare('SELECT web_views FROM news WHERE id = ?').get(nid).web_views >= 3, 'นับจำนวนคนเปิดอ่าน');
  d = ok(await call('GET', '/api/public/news')); assert.ok(d.rows.every((x) => x.id !== secretId && x.id !== webOwn), 'จอ TV เห็นเฉพาะข่าวที่อนุมัติ');
  ok(await call('DELETE', `/api/news/${nid}`, null, pr));
  deny(await pubNews(nid), 404, 'ลบข่าวแล้วหายจากเว็บ');
  deny(await call('PUT', `/api/news/${nid}`, { title: 'x' }, pr), 404);
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action LIKE 'news.web_%' OR action IN ('news.edit','news.archive')").get().n >= 10, 'บันทึกการแก้ไขครบ');

  // ข้อความติดต่อจากหน้าเว็บ และสถิติผู้เข้าชม (site_messages, site_visits)
  deny(await rpc('submitContact', [{ name: 'ผู้ปกครอง', email: 'x@x.th', message: 'สั้น' }]), 400);
  ok(await rpc('submitContact', [{ name: 'บอต', email: 'x@x.th', message: 'ข้อความโฆษณายาวพอ', website: 'http://spam' }]));
  ok(await rpc('submitContact', [{ name: 'คุณแม่น้องเอ', email: '080-000-0000', message: 'สอบถามวันรับสมัครนักเรียน ม.1' }]));
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM site_messages').get().n, 1, 'ช่องหลอกบอตไม่บันทึก');
  const msg = DB.raw.prepare('SELECT id FROM site_messages').get().id;
  ok(await rpc('visitHit'));
  assert.ok(ok(await call('GET', '/api/home', null, web)).badges.web_pending >= 1, 'ป้ายแจ้งเตือนข้อความใหม่');
  let ws = ok(await call('GET', '/api/web/settings', null, web));
  assert.ok(ws.can_edit && ws.messages.length === 1, 'ข้อมูลหน้าจัดการเว็บ');
  assert.equal(ok(await call('GET', '/api/web/settings', null, T.T01.cookie)).can_edit, false, 'ผู้บริหารดูได้อย่างเดียว');
  deny(await call('POST', `/api/web/messages/${msg}`, { status: 'read' }, pr), 403);
  deny(await call('POST', `/api/web/messages/${msg}`, { status: 'x' }, web), 400);
  ok(await call('POST', `/api/web/messages/${msg}`, { status: 'read' }, web));
  // หน้าจัดการเว็บวาดได้ครบ (ฝั่งเจ้าหน้าที่เว็บ)
  { const hw = await globalThis.__renderAs(web, 'news', 't=web'); assert.ok(hw.includes('คุณแม่น้องเอ') && hw.includes('href="/site"') && hw.includes('เปิดหน้าเว็บเพื่อแก้ไข'), 'หน้าจัดการเว็บ: ข้อความติดต่อ + ปุ่มไปแก้บนหน้าเว็บ'); }
  ok(await call('POST', `/api/web/messages/${msg}`, { status: 'closed' }, web));
  assert.equal(ok(await call('GET', '/api/web/settings', null, web)).messages.length, 0, 'ปิดเรื่องแล้วหายจากรายการ');

  // ---- เว็บไซต์แบบต้นฉบับ (site.html + คำสั่ง /api/site/rpc/*) ----
  const R = (x) => ok(x).r;
  const files = new Map();
  env.FILES = { put: async (k, v, o) => { files.set(k, { v, o }); }, get: async (k) => (files.has(k) ? { body: files.get(k).v } : null) };
  deny(await call('POST', '/api/site/rpc/getSiteData', [], null, { 'x-at26': '' }), 403, 'คำสั่งเว็บต้องมี header กัน CSRF');
  deny(await rpc('noSuchFn'), 404);
  let S = R(await rpc('getSiteData'));
  assert.equal(S.settings.schoolName, 'โรงเรียนอำนาจเจริญ2', 'ชื่อโรงเรียนจากระบบ');
  assert.ok(S.menu.length === 6 && S.slides.length === 2 && S.programs.length === 3 && S.links.length >= 7 && S.newsletters.length === 1, 'ข้อมูลตัวอย่างครั้งแรก');
  assert.ok(S.news.length >= 1 && S.news.every((n) => n.status === 'published' && !('content' in n)), 'หน้าแรกเห็นเฉพาะข่าวที่ขึ้นเว็บ ไม่ส่งเนื้อหาเต็ม');
  assert.ok(S.actions.stats.students === 120 && S.actions.stats.levels.length >= 1 && S.actions.stats.teachers >= 10, 'สถิติดึงจากระบบ');
  assert.equal(S.settings.statStudents, '120');
  assert.ok(S.actions.staff.length >= 10 && S.actions.staff.every((t) => Object.keys(t).sort().join() === 'group,hid,img,k,name,pos,role'), 'ทำเนียบบุคลากรไม่มีอีเมล/รหัสผู้ใช้');
  assert.equal(R(await rpc('webAuth')), '', 'คนทั่วไปไม่มีปุ่มดินสอ');
  assert.equal(R(await rpc('webAuth', [], pr)), '', 'ครูทั่วไปไม่มีปุ่มดินสอ');
  assert.equal(R(await rpc('webAuth', [], web)), 'session', 'เจ้าหน้าที่เว็บไซต์มีปุ่มดินสอ');
  assert.equal(R(await rpc('webAuth', [], T.T01.cookie)), 'session', 'ผู้บริหารมีปุ่มดินสอ (เหมือนตั๋ว ผอ./รอง ผอ. เดิม)');
  { const x = await rpc('adminInit', ['x']); deny(x, 401); assert.match(x.data.error, /^SESSION/); }
  deny(await rpc('adminSave', ['x', 'Menu', { label: 'แฮก', url: '/' }], pr), 401, 'ครูทั่วไปแก้เว็บไม่ได้');
  deny(await rpc('login', ['password']), 400, 'ไม่มีรหัสผ่านแยก ใช้บัญชีระบบ');
  const I = R(await rpc('adminInit', ['session'], web));
  assert.ok(I.schema.News && I.schema.Menu && I.settingsFields.length > 30 && I.dyn.menuParents.length === 7 && I.dyn.pages.length === 2, 'ข้อมูลเริ่มโหมดแก้ไข');
  // เมนู + หน้าเว็บ + ประวัติแก้ไข
  deny(await rpc('adminSave', ['s', 'Menu', { label: 'x', url: 'javascript:alert(1)' }], web), 400, 'ลิงก์เมนูต้อง https:// หรือ /');
  deny(await rpc('adminSave', ['s', 'Nope', {}], web), 400);
  const pg = R(await rpc('adminSave', ['s', 'Pages', { title: 'รับสมัครนักเรียน', content: 'รอบที่ 1', status: 'draft' }], web));
  deny(await rpc('getPage', [pg.id, '']), 404, 'หน้าแบบร่างคนทั่วไปไม่เห็น');
  assert.equal(R(await rpc('getPage', [pg.id, 's'], web)).title, 'รับสมัครนักเรียน');
  const form = [{ t: 'form', key: 'f1', h: 'ใบสมัคร', done: 'รับใบสมัครแล้ว', items: [{ l: 'ชื่อ', req: 1 }, { l: 'อีเมล', type: 'email' }] }];
  R(await rpc('adminSave', ['s', 'Pages', { id: pg.id, content: '[[blocks]]' + JSON.stringify(form), status: 'published' }], web));
  const revs = R(await rpc('adminRevisions', ['s', pg.id], web));
  assert.equal(revs.length, 1); assert.equal(R(await rpc('adminRevisionGet', ['s', revs[0].row, pg.id], web)), 'รอบที่ 1', 'ย้อนดูฉบับก่อนแก้ได้');
  deny(await rpc('adminRevisionGet', ['s', revs[0].row, 'other'], web), 400);
  const mn = R(await rpc('adminSave', ['s', 'Menu', { label: 'รับสมัคร', page: pg.id, order: 7, status: 'published' }], web));
  deny(await rpc('submitForm', [pg.id, 'f1', { values: { q1: 'a@b.c' } }]), 400, 'ข้อบังคับต้องกรอก');
  deny(await rpc('submitForm', [pg.id, 'f1', { values: { q0: 'เด็กชายทดสอบ', q1: 'ไม่ใช่อีเมล' } }]), 400);
  assert.equal(R(await rpc('submitForm', [pg.id, 'f1', { values: { q0: 'เด็กชายทดสอบ', q1: 'a@b.c' } }])).msg, 'รับใบสมัครแล้ว');
  R(await rpc('submitForm', [pg.id, 'f1', { values: { q0: 'บอต' }, hp: 'x' }]));
  assert.deepEqual(R(await rpc('adminFormData', ['s', pg.id, 'f1'], web)).map((x) => x.a[0][1]), ['เด็กชายทดสอบ'], 'ข้อมูลแบบฟอร์ม (ช่องหลอกบอตไม่บันทึก)');
  R(await rpc('adminDelete', ['s', 'Pages', pg.id], web));
  assert.ok(!R(await rpc('adminList', ['s', 'Menu'], web)).some((m) => m.id === mn.id), 'ลบหน้าแล้วเมนูที่ลิงก์ไปหายด้วย');
  // ข่าว: ข่าวครูรอตรวจขึ้นเป็น pending ในโหมดแก้ไข → เผยแพร่ → แจ้งผู้ลงข่าว
  const pend = ok(await call('POST', '/api/news', { title: 'ข่าวจากครู รอตรวจ', body: 'รายละเอียด', audience: 'public' }, pr)).id;
  let NL = R(await rpc('adminList', ['s', 'News'], web));
  assert.equal(NL.find((n) => n.id === String(pend)).status, 'pending', 'ข่าวครูรอตรวจ');
  assert.ok(!R(await rpc('getSiteData')).news.some((n) => n.id === String(pend)), 'ยังไม่ขึ้นหน้าเว็บ');
  R(await rpc('adminSave', ['s', 'News', { id: String(pend), title: 'ข่าวจากครู (เรียบเรียงแล้ว)', summary: 'ย่อ', status: 'published' }], web));
  assert.ok(DB.raw.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND entity_id = ? AND title LIKE 'ข่าวขึ้นเว็บไซต์แล้ว%'").get(T.T12.id, String(pend)), 'แจ้งครูผู้ลงข่าว');
  assert.equal(DB.raw.prepare('SELECT title FROM news WHERE id = ?').get(pend).title, 'ข่าวจากครู รอตรวจ', 'ไม่แก้ข่าวในแอปของครู แก้เฉพาะฉบับบนเว็บ');
  const ni = R(await rpc('getNewsItem', [String(pend)]));
  assert.ok(ni.title === 'ข่าวจากครู (เรียบเรียงแล้ว)' && ni.content === 'รายละเอียด' && ni.views === 1, 'อ่านข่าวเต็ม นับผู้อ่าน');
  const mine = R(await rpc('adminSave', ['s', 'News', { title: 'ข่าวลงจากหน้าเว็บ', content: 'เนื้อหา', category: 'ประกาศ', pinned: true, status: 'published' }], web));
  S = R(await rpc('getSiteData'));
  assert.equal(S.news[0].id, mine.id, 'ข่าวปักหมุดขึ้นก่อน');
  R(await rpc('adminSlideNews', ['s', mine.id, true], web));
  S = R(await rpc('getSiteData')); assert.ok(S.slides.some((x) => x.newsId === mine.id) && S.news[0].slide, 'ข่าวขึ้นสไลด์หน้าแรก');
  R(await rpc('adminSlidePin', ['s', 'news:' + mine.id, true], web));
  assert.equal(R(await rpc('getSiteData')).slides[0].id, 'news:' + mine.id, 'ปักหมุดสไลด์ไว้แรก');
  R(await rpc('adminSave', ['s', 'News', { id: mine.id, status: 'draft' }], web));
  assert.ok(!R(await rpc('getSiteData')).news.some((n) => n.id === mine.id), 'แบบร่างไม่ขึ้นเว็บ');
  deny(await rpc('getNewsItem', [mine.id]), 404);
  R(await rpc('adminDelete', ['s', 'News', String(pend)], web));
  assert.equal(DB.raw.prepare('SELECT status, web_title FROM news WHERE id = ?').get(pend).web_title, null, 'ลบจากเว็บ ข่าวในแอปยังอยู่');
  // ตั้งค่า เทมเพลต จัดหน้าแรก บุคลากร
  deny(await rpc('adminSaveSettings', ['s', { logo: 'javascript:alert(1)' }], web), 400);
  S = R(await rpc('adminSaveSettings', ['s', { template: 'ocean', tagline: 'คำขวัญทดสอบ', statAuto: '0', statStudents: '999' }], web));
  assert.equal(S.template, 'ocean');
  S = R(await rpc('getSiteData')); assert.ok(S.settings.statStudents === '999' && S.settings.tagline === 'คำขวัญทดสอบ', 'กรอกตัวเลขเองได้');
  R(await rpc('adminHomeLayout', ['s', ['news', 'slide<x>'], ['awards']], web));
  assert.equal(R(await rpc('getSiteData')).settings.homeOrder, 'news,slidex');
  const k = S.actions.staff[0].k;
  R(await rpc('adminStaffHide', ['s', k, true], web));
  assert.ok(!R(await rpc('getSiteData')).actions.staff.some((t) => t.k === k) && R(await rpc('adminSiteData', ['s'], web)).actions.staff.find((t) => t.k === k).hid, 'ซ่อนบุคลากรบางคน');
  // ติดต่อโรงเรียน → ข้อความในหลังบ้าน
  deny(await rpc('submitContact', [{ name: 'ก', email: '', message: 'สั้น' }]), 400);
  R(await rpc('submitContact', [{ name: 'บอต', email: 'x', message: 'ข้อความโฆษณา', website: 'spam' }]));
  R(await rpc('submitContact', [{ name: 'คุณป้าทดสอบ', email: '080-000-0001', message: 'สอบถามการรับสมัคร' }]));
  let ML = R(await rpc('adminList', ['s', 'Messages'], web));
  const m1 = ML.find((m) => m.name === 'คุณป้าทดสอบ'); assert.ok(m1 && m1.status === 'new' && !ML.some((m) => m.name === 'บอต'), 'ข้อความติดต่อ');
  R(await rpc('adminSave', ['s', 'Messages', { id: m1.id, status: 'done' }], web));
  assert.equal(DB.raw.prepare('SELECT status FROM site_messages WHERE id = ?').get(Number(m1.id)).status, 'closed');
  // อัปโหลดรูป/ไฟล์ (R2) เสิร์ฟเฉพาะไฟล์เว็บ
  deny(await rpc('adminUpload', ['s', btoa('<svg/>'), 'image/svg+xml', 'x.svg'], web), 400, 'ไม่รับ SVG/HTML เป็นรูป');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const url = R(await rpc('adminUpload', ['s', png, 'image/png', 'รูป.png'], web));
  assert.match(url, /^https:\/\/anc2\.example\/api\/site\/file\/site\//);
  const fr = await worker.fetch(new Request(url), env, ctx);
  assert.ok(fr.status === 200 && fr.headers.get('content-type') === 'image/png' && /sandbox/.test(fr.headers.get('content-security-policy')), 'เปิดรูปที่อัปโหลดได้');
  deny(await call('GET', '/api/site/file/site/backup-x.json'), 404, 'เปิดไฟล์อื่นใน R2 ไม่ได้');
  assert.match(R(await rpc('adminUploadFile', ['s', btoa('hello'), 'text/plain', 'a.txt'], web)), /\/api\/site\/file\/site\//);
  deny(await rpc('adminUploadFile', ['s', btoa('x'), 'text/html', 'a.html'], web), 400);
  // สถิติผู้เข้าชม
  const v = R(await rpc('visitHit')); assert.ok(v.today >= 1 && v.total >= v.today && v.year >= v.today, 'สถิติผู้เข้าชม');
  // หน้าเว็บ: ไม่มีลิงก์ระบบเดิม ทุกคำสั่งที่หน้าเว็บเรียกมีจริง และโค้ดอ่านได้
  {
    const html = readFileSync(`${ROOT}/public/site.html`, 'utf8');
    assert.ok(!/script\.google\.com|google\.script\.run|anc\.ac\.th/.test(html), 'ไม่เหลือลิงก์ Apps Script เดิม');
    const js = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
    new Function(js); // แปลงโค้ดได้ (ไม่มี syntax error)
    const fns = new Set([...js.matchAll(/\b(?:run|eapi)\(\s*'(\w+)'/g)].map((m) => m[1]).concat(['visitHit', 'visitStats', 'webAuth']));
    for (const fn of fns) { const x = await rpc(fn, ['s'], web); assert.ok(!(x.status === 404 && /ไม่พบคำสั่ง/.test(x.data.error)), 'คำสั่งที่หน้าเว็บเรียกต้องมี: ' + fn); }
  }
  delete env.FILES;
}

// ---------------------------------------------------------------- 18. แชทในระบบ
section('18. แชท: ห้องครูทั้งโรงเรียน กลุ่ม คุยสองคน และห้องประจำชั้นกับผู้ปกครอง (ผู้ปกครองไม่เห็นกันเอง)');
{
  const hrT = DB.raw.prepare('SELECT user_id FROM classroom_teachers WHERE classroom_id = ? ORDER BY user_id').all(room11).map((x) => x.user_id);
  const hrCode = Object.keys(T).find((k) => T[k].id === hrT[0]);
  const tA = T[hrCode].cookie, tB = T.T05.cookie, tC = T.T06.cookie;
  const p1 = parentCookie;
  const p2 = (await call('POST', '/api/auth/login', { login: 'phone:0822222222', password: 'parent-90002' })).cookie;
  const p1id = DB.raw.prepare("SELECT user_id FROM guardians WHERE student_id = ?").get(stuId['90001']).user_id;
  const p2id = DB.raw.prepare("SELECT user_id FROM guardians WHERE student_id = ?").get(stuId['90002']).user_id;
  deny(await call('GET', '/api/chat/rooms', null, stu), 403, 'นักเรียนไม่มีแชท');
  deny(await call('GET', '/api/chat/rooms'), 401);
  let d = ok(await call('GET', '/api/chat/rooms', null, tA));
  const staffRoom = d.rooms.find((x) => x.kind === 'staff').id, hr = d.rooms.find((x) => x.kind === 'homeroom' && x.classroom_id === room11).id;
  assert.ok(d.can_create && hr, 'ครูประจำชั้นเห็นห้องครูทั้งโรงเรียนและห้องประจำชั้น');
  assert.ok(!ok(await call('GET', '/api/chat/rooms', null, tB)).rooms.some((x) => x.id === hr) || hrT.includes(T.T05.id), 'ครูอื่นไม่เห็นห้องประจำชั้นนี้');
  // ห้องครูทั้งโรงเรียน
  deny(await call('POST', `/api/chat/rooms/${staffRoom}/messages`, { body: '  ' }, tA), 400);
  const s1 = ok(await call('POST', `/api/chat/rooms/${staffRoom}/messages`, { body: 'ประชุมครูวันศุกร์ 15.30 น. ห้องประชุม 1' }, tA)).id;
  deny(await call('POST', `/api/chat/rooms/${staffRoom}/messages`, { body: 'แอบเข้า' }, p1), 403, 'ผู้ปกครองเข้าห้องครูไม่ได้');
  assert.equal(ok(await call('GET', '/api/home', null, tB)).badges.chat_unread, 1, 'ตัวเลขแชทใหม่บนหน้าแรก');
  d = ok(await call('GET', `/api/chat/rooms/${staffRoom}/messages`, null, tB)); assert.equal(d.messages.length, 1);
  assert.equal(ok(await call('GET', '/api/home', null, tB)).badges.chat_unread, 0, 'เปิดอ่านแล้วตัวเลขหายไป');
  ok(await call('POST', `/api/chat/rooms/${staffRoom}/messages`, { body: 'รับทราบครับ', reply_to: s1 }, tB));
  d = ok(await call('GET', `/api/chat/rooms/${staffRoom}/messages?after=${s1}`, null, tA)); assert.ok(d.messages.length === 1 && d.messages[0].reply_body.startsWith('ประชุมครู'), 'ตอบโดยอ้างข้อความ');
  // คุยสองคน (เปิดซ้ำได้ห้องเดิม)
  deny(await call('POST', '/api/chat/rooms', { kind: 'direct', user_id: p1id }, tA), 400, 'คุยสองคนได้เฉพาะบุคลากร');
  deny(await call('POST', '/api/chat/rooms', { kind: 'direct', user_id: T.T05.id }, p1), 403);
  const dm = ok(await call('POST', '/api/chat/rooms', { kind: 'direct', user_id: T.T05.id }, tA)).id;
  assert.equal(ok(await call('POST', '/api/chat/rooms', { kind: 'direct', user_id: T[hrCode].id }, tB)).id, dm, 'ห้องเดิม');
  ok(await call('POST', `/api/chat/rooms/${dm}/messages`, { body: 'ฝากดูห้อง ม.1/1 คาบ 3 ด้วยครับ' }, tA));
  deny(await call('GET', `/api/chat/rooms/${dm}/messages`, null, tC), 403, 'คนอื่นอ่านแชทสองคนไม่ได้');
  assert.equal(ok(await call('GET', `/api/chat/rooms/${dm}/messages`, null, tB)).room.name, DB.raw.prepare('SELECT display_name FROM users WHERE id = ?').get(T[hrCode].id).display_name);
  // กลุ่ม
  deny(await call('POST', '/api/chat/rooms', { kind: 'group', name: '', member_ids: [T.T05.id] }, tA), 400);
  deny(await call('POST', '/api/chat/rooms', { kind: 'group', name: 'กลุ่ม', member_ids: [p1id] }, tA), 400, 'เพิ่มผู้ปกครองเข้ากลุ่มครูไม่ได้');
  const g = ok(await call('POST', '/api/chat/rooms', { kind: 'group', name: 'งานกีฬาสี', member_ids: [T.T05.id] }, tA)).id;
  deny(await call('GET', `/api/chat/rooms/${g}/messages`, null, tC), 403);
  ok(await call('PUT', `/api/chat/rooms/${g}`, { add: [T.T06.id], name: 'งานกีฬาสี 2569' }, tA));
  deny(await call('PUT', `/api/chat/rooms/${g}`, { remove: [T[hrCode].id] }, tB), 403, 'เฉพาะผู้สร้างกลุ่ม');
  d = ok(await call('GET', `/api/chat/rooms/${g}/messages`, null, tC)); assert.ok(d.members.length === 3 && d.room.name === 'งานกีฬาสี 2569');
  const gm = ok(await call('POST', `/api/chat/rooms/${g}/messages`, { body: 'ขอรายชื่อนักกีฬาภายในพุธนี้' }, tC)).id;
  deny(await call('DELETE', `/api/chat/messages/${gm}`, null, tA), 403, 'ลบข้อความคนอื่นไม่ได้');
  ok(await call('DELETE', `/api/chat/messages/${gm}`, null, tC));
  d = ok(await call('GET', `/api/chat/rooms/${g}/messages`, null, tB)); assert.ok(d.messages[0].deleted && d.messages[0].body === null, 'ลบแล้วไม่เหลือเนื้อความ');
  ok(await call('PUT', `/api/chat/rooms/${g}`, { remove: [T.T06.id] }, tA)); deny(await call('GET', `/api/chat/rooms/${g}/messages`, null, tC), 403, 'เอาออกแล้วเข้าไม่ได้');
  ok(await call('POST', `/api/chat/rooms/${g}/leave`, null, tA));
  d = ok(await call('GET', `/api/chat/rooms/${g}/messages`, null, tB)); assert.equal(d.room.owner, true, 'ผู้สร้างออกแล้ว ส่งต่อให้สมาชิก');
  // ห้องประจำชั้นกับผู้ปกครอง
  d = ok(await call('GET', '/api/chat/rooms', null, p1)); assert.ok(d.rooms.length === 1 && d.rooms[0].id === hr && !d.can_create, 'ผู้ปกครองเห็นเฉพาะห้องของบุตรหลาน');
  deny(await call('POST', '/api/chat/rooms', { kind: 'group', name: 'x', member_ids: [T.T05.id] }, p1), 403);
  deny(await call('GET', `/api/chat/rooms/${staffRoom}/messages`, null, p1), 403);
  const ann = ok(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'พรุ่งนี้นักเรียนแต่งชุดพละมาโรงเรียนครับ' }, tA)).id;
  const q1 = ok(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'น้องเอไม่สบาย ขอลาพรุ่งนี้ค่ะ', reply_to: ann }, p1)).id;
  const q2 = ok(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'ชุดพละหาย ซื้อได้ที่ไหนคะ' }, p2)).id;
  deny(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'แอบส่งถึง', to_user_id: p1id }, p2), 403, 'ผู้ปกครองส่งถึงผู้ปกครองคนอื่นไม่ได้');
  deny(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'อ้างข้อความ', reply_to: q1 }, p2), 404, 'ผู้ปกครองอ้างข้อความของคนอื่นไม่ได้');
  d = ok(await call('GET', `/api/chat/rooms/${hr}/messages`, null, tA));
  assert.ok(d.messages.length === 3 && d.room.teacher && d.messages.find((m) => m.id === q1).label.includes('ผู้ปกครองของ'), 'ครูเห็นทุกข้อความ พร้อมบอกว่าเป็นผู้ปกครองของใคร');
  const ansId = ok(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'รับทราบครับ หายไว ๆ นะครับ', reply_to: q1 }, tA)).id;
  assert.equal(DB.raw.prepare('SELECT to_user_id FROM chat_messages WHERE id = ?').get(ansId).to_user_id, p1id, 'ตอบข้อความผู้ปกครอง = ตอบเฉพาะคนนั้น');
  deny(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'x', reply_to: q2, to_user_id: p1id }, tA), 400);
  ok(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'ร้านสหกรณ์โรงเรียนครับ', to_user_id: p2id }, tA));
  const seen = async (c) => ok(await call('GET', `/api/chat/rooms/${hr}/messages`, null, c)).messages.map((m) => m.body);
  let b1 = await seen(p1), b2 = await seen(p2);
  assert.deepEqual(b1, ['พรุ่งนี้นักเรียนแต่งชุดพละมาโรงเรียนครับ', 'น้องเอไม่สบาย ขอลาพรุ่งนี้ค่ะ', 'รับทราบครับ หายไว ๆ นะครับ'], 'ผู้ปกครองคนที่ 1 เห็นเฉพาะของครูและของตัวเอง');
  assert.deepEqual(b2, ['พรุ่งนี้นักเรียนแต่งชุดพละมาโรงเรียนครับ', 'ชุดพละหาย ซื้อได้ที่ไหนคะ', 'ร้านสหกรณ์โรงเรียนครับ'], 'ผู้ปกครองคนที่ 2 ไม่เห็นข้อความของผู้ปกครองคนที่ 1');
  d = ok(await call('GET', `/api/chat/rooms/${hr}/messages`, null, p2)); assert.ok(d.messages.every((m) => !m.label) && d.room.note.includes('ผู้ปกครองคนอื่นไม่เห็น'));
  assert.ok(!JSON.stringify(ok(await call('GET', '/api/chat/rooms', null, p2))).includes('ไม่สบาย'), 'ข้อความล่าสุดในรายการห้องก็ไม่รั่ว');
  assert.equal(ok(await call('GET', '/api/home', null, p1)).badges.chat_unread, 0);
  ok(await call('POST', `/api/chat/rooms/${hr}/messages`, { body: 'แจ้งผู้ปกครองทุกท่าน ประชุมผู้ปกครองวันเสาร์' }, tA));
  assert.equal(ok(await call('GET', '/api/home', null, p1)).badges.chat_unread, 1, 'ผู้ปกครองเห็นตัวเลขแชทใหม่');
  assert.equal(ok(await call('GET', '/api/home', null, p2)).badges.chat_unread, 1);
  // หน้าเก่ากว่า
  for (let i = 0; i < 55; i++) DB.raw.prepare('INSERT INTO chat_messages (room_id, user_id, body) VALUES (?, ?, ?)').run(staffRoom, T.T05.id, `ข้อความทดสอบ ${i}`);
  d = ok(await call('GET', `/api/chat/rooms/${staffRoom}/messages`, null, tC)); assert.ok(d.more && d.messages.length === 50 && d.messages[49].body === 'ข้อความทดสอบ 54');
  const older = ok(await call('GET', `/api/chat/rooms/${staffRoom}/messages?before=${d.messages[0].id}`, null, tC)); assert.equal(older.messages.length, 7);
  // ส่งถี่เกิน
  for (let i = 0; i < 29; i++) DB.raw.prepare("INSERT INTO chat_messages (room_id, user_id, body) VALUES (?, ?, 'x')").run(dm, T.T05.id);
  deny(await call('POST', `/api/chat/rooms/${dm}/messages`, { body: 'อีกข้อความ' }, tB), 429, 'กันส่งถี่');
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action LIKE 'chat.%'").get().n >= 5, 'บันทึกการจัดการกลุ่มและการลบ');
  // วาดหน้าจอแชทตามบทบาท
  (await import(pathToFileURL(`${ROOT}/public/chat.js`).href)).install(globalThis.__renderHelpers);
  const as = globalThis.__renderAs;
  let o = await as(tA, 'chat'); assert.ok(o.includes('คุยกับครู') && o.includes('ห้อง ม.1/1') && o.includes('ครูทั้งโรงเรียน'), 'รายการห้องของครู');
  o = await as(tA, 'chat', `r=${hr}`); assert.ok(o.includes('ผู้ปกครองของ') && o.includes('ถึง') && o.includes('ตอบเฉพาะคนนั้น'), 'ห้องประจำชั้นฝั่งครู');
  o = await as(p2, 'chat'); assert.ok(o.includes('ห้อง ม.1/1') && !o.includes('คุยกับครู') && !o.includes('ไม่สบาย'), 'รายการห้องของผู้ปกครอง');
  o = await as(p2, 'chat', `r=${hr}`); assert.ok(!o.includes('ไม่สบาย') && !o.includes('ผู้ปกครองของ เด็กชาย') && o.includes('ตอบถึงคุณเท่านั้น'), 'ห้องประจำชั้นฝั่งผู้ปกครอง');
  o = await as(tB, 'chat', `r=${dm}`); o = await as(tC, 'chat', `r=${staffRoom}`); assert.ok(o.includes('ข้อความก่อนหน้า'));
  o = await as(tB, 'chat', `r=${g}`); assert.ok(o.includes('จัดการกลุ่ม'));
  o = await as(tA, 'chat', 'new=direct'); assert.ok(o.includes('ค้นหา'));
  o = await as(tA, 'chat', 'new=group'); assert.ok(o.includes('สร้างกลุ่ม'));
  o = await as(tA, 'home'); assert.ok(o.includes('แชท'));
  o = await as(p1, 'home'); assert.ok(o.includes('แชทกับครู'), 'ผู้ปกครองมีปุ่มแชทกับครู');
}

// ---------------------------------------------------------------- 19. สำรองและส่งออก
section('19. สำรองฐานข้อมูลทุกคืนลง R2 กู้คืนได้ และส่งออกข้อมูลทั้งโรงเรียนเป็น Excel/CSV โดยไม่มีรหัสผ่านและกุญแจลับ');
{
  const { execFileSync } = await import('node:child_process');
  const { gunzipSync } = await import('node:zlib');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { DatabaseSync } = await import('node:sqlite');
  const tmp = mkdtempSync(`${tmpdir()}/at26-bk-`);
  const raw = async (path, cookie) => { const res = await worker.fetch(new Request('https://anc2.example' + path, { headers: cookie ? { cookie } : {} }), env, ctx); tick(); return { status: res.status, type: res.headers.get('content-type'), bytes: Buffer.from(await res.arrayBuffer()) }; };
  deny(await call('GET', '/api/admin/backup', null, T.T01.cookie), 403, 'ผู้บริหารที่ไม่ใช่ผู้ดูแลระบบสำรองไม่ได้');
  let d = ok(await call('GET', '/api/admin/backup', null, admin)); assert.ok(!d.bound && d.tables.some((t) => t.name === 'students') && !d.tables.some((t) => t.name === 'sessions'));
  deny(await call('POST', '/api/admin/backup/run', null, admin), 409, 'ยังไม่ผูก R2');
  // ที่เก็บไฟล์ R2 จำลอง
  const r2 = new Map([['backups/2020-01-01.ndjson.gz', Buffer.from('old')]]);
  env.BACKUP = {
    async createMultipartUpload(key) { const parts = []; return { uploadPart: async (n, b) => { parts[n - 1] = Buffer.from(b); return { partNumber: n, etag: `e${n}` }; }, complete: async (ps) => { r2.set(key, Buffer.concat(ps.map((p) => parts[p.partNumber - 1]))); }, abort: async () => {} }; },
    async list({ prefix }) { return { objects: [...r2.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ key: k, size: r2.get(k).length })) }; },
    async get(k) { const b = r2.get(k); return b ? { body: new Blob([b]).stream() } : null; },
    async delete(keys) { for (const k of [].concat(keys)) r2.delete(k); },
  };
  deny(await call('PUT', '/api/admin/backup', { keep_days: 1 }, admin), 400);
  ok(await call('PUT', '/api/admin/backup', { keep_days: 14 }, admin));
  // ใส่กุญแจลับ Google ไว้ก่อน เพื่อตรวจว่าไม่หลุดไปในไฟล์ส่งออก
  ok(await call('PUT', '/api/admin/settings', { auth_google: { client_id: 'cid-anc2', client_secret: 'GOOGLE-SECRET-XYZ', hd: 'anc2.test' } }, admin));
  const r = ok(await call('POST', '/api/admin/backup/run', null, admin));
  assert.ok(r.ok && r.rows > 1000 && r2.has(r.key) && !r2.has('backups/2020-01-01.ndjson.gz') && r.removed === 1, 'สำรองแล้ว ลบไฟล์เก่าตามวันที่ตั้ง');
  // งานตามเวลา (cron) เรียกได้
  let waited; await worker.scheduled({ cron: '0 19 * * *' }, env, { waitUntil: (p) => (waited = p) }); await waited;
  assert.ok(ok(await call('GET', '/api/admin/backup', null, admin)).last.ok);
  // ดาวน์โหลดไฟล์สำรอง แล้วกู้คืนลงฐานใหม่
  deny(await call('GET', '/api/admin/backup/files/..%2Fsecret', null, admin), 404);
  const name = r.key.slice(8);
  const dl = await raw(`/api/admin/backup/files/${name}`, admin); assert.equal(dl.status, 200);
  const lines = gunzipSync(dl.bytes).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(lines[0].actions_backup === 1 && lines.some((l) => l.table === 'students') && !lines.some((l) => l.table === 'sessions'), 'ไฟล์สำรองครบ ไม่มีเซสชัน');
  writeFileSync(`${tmp}/b.ndjson.gz`, dl.bytes);
  const sql = execFileSync(process.execPath, [`${ROOT}/scripts/backup-to-sql.mjs`, `${tmp}/b.ndjson.gz`], { maxBuffer: 1 << 28 }).toString('utf8');
  const fresh = new DatabaseSync(':memory:');
  const { readdirSync } = await import('node:fs');
  for (const f of readdirSync(`${ROOT}/migrations`).sort()) fresh.exec(readFileSync(`${ROOT}/migrations/${f}`, 'utf8'));
  fresh.exec('BEGIN'); fresh.exec(sql); fresh.exec('COMMIT');
  for (const t of ['students', 'users', 'attendance_marks', 'good_logs', 'chat_messages', 'scores', 'auth_identities', 'news'])
    assert.equal(fresh.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, DB.raw.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, `กู้คืนตาราง ${t} ครบ`);
  assert.equal(fresh.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0, 'ไม่กู้คืนเซสชัน (ทุกคนต้องเข้าระบบใหม่)');
  assert.equal(fresh.prepare("SELECT first_name FROM students WHERE student_code = '90001'").get().first_name, DB.raw.prepare("SELECT first_name FROM students WHERE student_code = '90001'").get().first_name);
  // ส่งออก Excel
  deny(await call('GET', '/api/admin/export/school.xlsx', null, T.T01.cookie), 403);
  const x = await raw('/api/admin/export/school.xlsx', admin);
  assert.ok(x.status === 200 && x.type.includes('spreadsheetml') && x.bytes.subarray(0, 2).toString() === 'PK');
  const xs = x.bytes.toString('utf8');
  assert.ok(!xs.includes('pbkdf2') && !xs.includes('GOOGLE-SECRET') && !/secret_enc&quot;:&quot;(?!\*\*\*)/.test(xs) && !xs.includes('token_hash'), 'ไม่มีรหัสผ่าน โทเคน หรือกุญแจลับในไฟล์');
  writeFileSync(`${tmp}/s.xlsx`, x.bytes); if (process.env.XLSX_OUT) writeFileSync(process.env.XLSX_OUT, x.bytes);
  const info = JSON.parse(execFileSync('python3', ['-I', '-c', `
import zipfile, re, json, sys
z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
wb = z.read('xl/workbook.xml').decode()
names = re.findall(r'<sheet name="([^"]+)"', wb)
i = names.index('students') + 1
rows = len(re.findall(r'<row ', z.read('xl/worksheets/sheet%d.xml' % i).decode()))
import xml.dom.minidom
for n in z.namelist():
    if n.endswith('.xml') or n.endswith('.rels'): xml.dom.minidom.parseString(z.read(n))
print(json.dumps({'names': names, 'students_rows': rows}))
`, `${tmp}/s.xlsx`]).toString());
  assert.equal(info.names[0], 'อ่านก่อน');
  assert.ok(info.names.includes('attendance_marks') && info.names.includes('chat_messages') && !info.names.includes('sessions') && !info.names.includes('invites'), 'แท็บละตาราง');
  assert.equal(info.students_rows, DB.raw.prepare('SELECT COUNT(*) n FROM students').get().n + 1, 'แถวนักเรียนครบ (รวมหัวตาราง)');
  // CSV ทีละตาราง
  const c = await raw('/api/admin/export/table.csv?table=students', admin);
  const ct = c.bytes.toString('utf8');
  assert.ok(ct.startsWith('﻿id,') && ct.trim().split('\n').length === DB.raw.prepare('SELECT COUNT(*) n FROM students').get().n + 1, 'CSV นักเรียนครบ มี BOM');
  assert.ok(!(await raw('/api/admin/export/table.csv?table=auth_identities', admin)).bytes.toString('utf8').includes('pbkdf2'), 'CSV ไม่มีค่าแฮชรหัสผ่าน');
  assert.ok(!(await raw('/api/admin/export/table.csv?table=settings', admin)).bytes.toString('utf8').includes('secret_enc'));
  assert.equal((await raw('/api/admin/export/table.csv?table=sessions', admin)).status, 404);
  assert.equal((await raw('/api/admin/export/table.csv?table=students', T.T01.cookie)).status, 403);
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action IN ('backup.run','backup.download','export.xlsx','export.csv')").get().n >= 6, 'บันทึกทุกการสำรองและส่งออก');
  // หน้าจอแท็บสำรอง/ส่งออก ทั้งตอนผูก R2 แล้วและยังไม่ผูก
  const { makeAdminBackup } = await import(pathToFileURL(`${ROOT}/public/backup.js`).href);
  const hh = globalThis.__renderHelpers;
  const draw = makeAdminBackup({ ...hh, GET: async (p) => ok(await call('GET', p, null, admin)) });
  for (const bound of [true, false]) {
    if (!bound) delete env.BACKUP;
    const el = { innerHTML: '', querySelector: () => null }; await draw(el); const h = el.innerHTML;
    assert.ok(!/undefined|NaN|\[object /.test(h.replace(/<[^>]*>/g, ' ')) && h.includes('สำรองตอนนี้') === bound && h.includes('school.xlsx') && h.includes('table.csv?table=students'), `หน้าสำรอง (ผูก R2: ${bound})`);
    if (bound) assert.ok(h.includes(name)); else assert.ok(h.includes('BACKUP') && h.includes('0 19 * * *'));
  }
  delete env.BACKUP;
}

// ---------------------------------------------------------------- 20. ไฟล์สำหรับกรอก SGS
section('20. ส่งออกคะแนน ปพ.5 เป็นไฟล์ Excel สำหรับกรอก SGS ตามสิทธิ์');
{
  const { readXlsx } = await import(pathToFileURL(`${ROOT}/scripts/lib/xlsx-read.mjs`).href);
  const get = async (q, cookie) => { const res = await worker.fetch(new Request('https://anc2.example/api/grades/sgs.xlsx' + q, { headers: cookie ? { cookie } : {} }), env, ctx); tick(); return { status: res.status, cd: res.headers.get('content-disposition') || '', bytes: Buffer.from(await res.arrayBuffer()) }; };
  const c = ok(await call('GET', `/api/grades/courses/${gradeCourse}`, null, T[gradeTeacher].cookie));
  // ครูผู้สอนส่งออกรายวิชาของตัวเอง
  let x = await get(`?course_id=${gradeCourse}`, T[gradeTeacher].cookie);
  assert.equal(x.status, 200); assert.ok(x.cd.includes('sgs-') && x.cd.includes("filename*=UTF-8''"));
  let wb = readXlsx(x.bytes);
  const names = [...wb.keys()];
  assert.equal(names[0], 'อ่านก่อน'); assert.equal(names.length, 2);
  const sh = wb.get(names[1]);
  assert.equal(sh[0][0], 'เลขที่'); assert.ok(sh[0].some((h) => /^รวมระหว่างภาค/.test(h)) && sh[0].some((h) => /^ปลายภาค/.test(h)) && sh[0].includes('อ่าน คิดวิเคราะห์ เขียน'));
  assert.equal(sh[0].filter((h) => /^คุณลักษณะ \d/.test(h)).length, 8, 'คุณลักษณะครบ 8 ข้อ');
  assert.equal(sh.length - 1, c.students.length, 'นักเรียนครบทุกคน');
  const gi = sh[0].indexOf('ผลการเรียน'), oi = sh[0].indexOf('ผลเดิมก่อนแก้'), ti = sh[0].indexOf('รวม (100)');
  const nums = sh.slice(1).map((r) => r[0]); assert.deepEqual(nums, [...nums].sort((a, b) => a - b), 'เรียงตามเลขที่');
  assert.equal(String(sh[1][gi]), c.students[0].final); assert.equal(Number(sh[1][ti]), c.students[0].total);
  assert.equal(String(sh[9][gi]), '1', 'ผลหลังแก้ มส.'); assert.equal(String(sh[9][oi]), 'มส', 'เก็บผลเดิมไว้');
  const ix = wb.get('อ่านก่อน').find((r) => r[0] === names[1]); assert.equal(ix[7], 'อนุมัติแล้ว');
  // ครูวิชาอื่น ผู้ปกครอง ไม่ได้
  assert.equal((await get(`?course_id=${gradeCourse}`, T.T05.cookie)).status, 403);
  assert.equal((await get(`?course_id=${gradeCourse}`, parentCookie)).status, 403);
  assert.equal((await get(`?classroom_id=${room11}`, T[gradeTeacher].cookie)).status, 403, 'ครูทั่วไปส่งออกทั้งห้องไม่ได้');
  assert.equal((await get('', null)).status, 401);
  // งานวัดผล: ทั้งห้อง และทั้งโรงเรียน (เฉพาะที่อนุมัติแล้ว)
  x = await get(`?classroom_id=${room11}`, T.T14.cookie); assert.equal(x.status, 200);
  if (process.env.SGS_OUT) writeFileSync(process.env.SGS_OUT, x.bytes);
  wb = readXlsx(x.bytes);
  const roomCourses = DB.raw.prepare('SELECT COUNT(*) n FROM courses WHERE term_id = ? AND classroom_id = ?').get(termId, room11).n;
  assert.equal(wb.size, roomCourses + 1, 'ทุกรายวิชาของห้อง');
  const draft = [...wb.values()].slice(1).find((r) => r.length > 1 && r[1][r[0].indexOf('ผลการเรียน')] == null && r[1][r[0].indexOf('ร้อยละเวลาเรียน')] !== undefined);
  assert.ok(draft, 'รายวิชาที่ยังไม่อนุมัติไม่ใส่ผลการเรียน');
  x = await get('?approved=1', T.T08.cookie); assert.equal(x.status, 200);
  wb = readXlsx(x.bytes);
  assert.equal(wb.size - 1, DB.raw.prepare("SELECT COUNT(*) n FROM courses WHERE term_id = ? AND status = 'approved'").get(termId).n, 'ทั้งโรงเรียนเฉพาะที่อนุมัติ');
  x = await get('', T.T14.cookie); assert.equal(x.status, 200);
  assert.equal(readXlsx(x.bytes).size - 1, DB.raw.prepare('SELECT COUNT(*) n FROM courses WHERE term_id = ?').get(termId).n, 'ทั้งโรงเรียนทุกรายวิชา');
  x = await get('?grade=M1', T.T14.cookie); assert.equal(x.status, 200); assert.ok(x.cd.includes('grade-M1'));
  assert.equal(readXlsx(x.bytes).size - 1, DB.raw.prepare("SELECT COUNT(*) n FROM courses c JOIN classrooms cl ON cl.id = c.classroom_id WHERE c.term_id = ? AND cl.grade_code = 'M1'").get(termId).n, 'ส่งออกทีละระดับชั้น');
  assert.equal((await get('?grade=ZZ', T.T14.cookie)).status, 404);
  const all = x.bytes.toString('latin1'); assert.ok(!/pbkdf2|token_hash|secret/.test(all));
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'grades.export_sgs'").get().n >= 4, 'บันทึกทุกการส่งออก');
  // หน้าจอมีปุ่ม
  const g = readFileSync(`${ROOT}/public/grades.js`, 'utf8');
  assert.ok(g.includes('/api/grades/sgs.xlsx?course_id=') && g.includes('/api/grades/sgs.xlsx?classroom_id=') && g.includes('/api/grades/sgs.xlsx?approved=1') && g.includes("q.set('grade'"));
  for (let i = 0; i < 4; i++) tick();
}

// ---------------------------------------------------------------- 21. หัวใจครู
section('21. หัวใจครู: คิดจากเช็คคาบ เช็คแถว และการให้ความดี 30 วัน ส่งกำลังใจ และรายงานผู้บริหาร');
{
  (await import(pathToFileURL(`${ROOT}/public/heart.js`).href)).install(globalThis.__renderHelpers);
  const as = globalThis.__renderAs;
  // วันเรียนย้อนหลัง 3 วัน (จันทร์-ศุกร์) ทุกห้องเช็คแถวแล้ว
  const past = []; for (let i = 1; past.length < 3; i++) { const d = addDays(today, -i); if (dow(d) <= 5) past.push(d); }
  const rooms = DB.raw.prepare('SELECT id FROM classrooms WHERE term_id = ?').all(termId).map((x) => x.id);
  const ins = DB.raw.prepare('INSERT OR IGNORE INTO attendance_sessions (classroom_id, on_date, slot) VALUES (?, ?, ?)');
  for (const d of past) for (const c of rooms) ins.run(c, d, 0);
  // เลือกครูที่ไม่มีลาและไม่มีสอนแทนในช่วงนี้ และเป็นครูประจำชั้น
  const from = addDays(today, -30);
  const pick = Object.keys(T).find((k) => k !== 'T01' && DB.raw.prepare('SELECT COUNT(*) n FROM classroom_teachers WHERE user_id = ?').get(T[k].id).n
    && !DB.raw.prepare("SELECT COUNT(*) n FROM requests WHERE kind = 'staff_leave' AND user_id = ? AND status NOT IN ('rejected','cancelled') AND ends_on >= ? AND starts_on < ?").get(T[k].id, from, today).n
    && !DB.raw.prepare("SELECT COUNT(*) n FROM substitutions WHERE (owner_id = ? OR substitute_id = ?) AND on_date BETWEEN ? AND ? AND status <> 'cancelled'").get(T[k].id, T[k].id, from, today).n);
  assert.ok(pick, 'มีครูให้ทดสอบ');
  const me = T[pick];
  // คาบของครูในวันเรียนที่คิด (คิดเองจากฐานข้อมูล เพื่อเทียบกับระบบ)
  const D = DB.raw.prepare("SELECT DISTINCT on_date d FROM attendance_sessions WHERE slot = 0 AND on_date BETWEEN ? AND ? AND on_date NOT IN (SELECT on_date FROM holidays)").all(from, addDays(today, -1)).map((x) => x.d);
  const mine = DB.raw.prepare('SELECT id, weekday w, slot, classroom_id cid FROM timetable_entries WHERE term_id = ? AND teacher_id = ?').all(termId, me.id);
  const due = D.flatMap((d) => mine.filter((e) => e.w === dow(d)).map((e) => ({ ...e, d })));
  assert.ok(due.length > 2, 'ครูมีคาบในวันเรียน');
  // เช็คคาบไปแล้วสองคาบ
  for (const e of due.slice(0, 2)) ins.run(e.cid, e.d, e.slot);
  const has = (e) => !!DB.raw.prepare('SELECT 1 FROM attendance_sessions WHERE classroom_id = ? AND on_date = ? AND slot = ?').get(e.cid, e.d, e.slot);
  let h = ok(await call('GET', '/api/heart', null, me.cookie));
  assert.equal(h.days, D.length, 'วันเรียนตรงกับวันที่มีการเช็คแถว');
  assert.equal(h.heart.period.due, due.length, 'จำนวนคาบที่ต้องเช็ค');
  assert.equal(h.heart.period.done, due.filter(has).length, 'จำนวนคาบที่เช็คแล้ว');
  const hrN = DB.raw.prepare('SELECT COUNT(*) n FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE ct.user_id = ? AND c.term_id = ?').get(me.id, termId).n;
  assert.equal(h.heart.line.due, hrN * D.length, 'เช็คแถวห้องประจำชั้นทุกวันเรียน');
  assert.ok(h.heart.score >= 0 && h.heart.score <= 100);
  assert.ok(h.heart.missed.length > 0 && h.heart.missed.every((m) => m.room && m.d < today), 'รายการที่ยังไม่เช็ค');
  // เช็คย้อนหลังแล้วคะแนนขึ้นทันที
  const before = h.heart.period.done, sc0 = h.heart.score;
  const miss = due.find((e) => !has(e)); ins.run(miss.cid, miss.d, miss.slot);
  h = ok(await call('GET', '/api/heart', null, me.cookie));
  assert.equal(h.heart.period.done, before + 1); assert.ok(h.heart.score >= sc0, 'เช็คเพิ่มแล้วคะแนนไม่ลด');
  // ลาวันหนึ่งแล้ว คาบวันนั้นไม่นับ
  const leaveDay = due[due.length - 1].d;
  DB.raw.prepare("INSERT INTO requests (term_id, kind, user_id, leave_kind, subject, starts_on, ends_on, status, created_by) VALUES (?, 'staff_leave', ?, 'personal', 'ทดสอบหัวใจ (สมมติ)', ?, ?, 'approved', ?)").run(termId, me.id, leaveDay, leaveDay, me.id);
  h = ok(await call('GET', '/api/heart', null, me.cookie));
  assert.equal(h.heart.period.due, due.filter((e) => e.d !== leaveDay).length, 'ไม่นับคาบวันลา');
  assert.equal(h.heart.line.due, hrN * (D.length - 1), 'ไม่นับเช็คแถววันลา');
  // ครูคนอื่นดูหัวใจของคนอื่นไม่ได้ ผู้บริหารดูได้
  const other = T[Object.keys(T).find((k) => k !== pick && k !== 'T01' && k !== 'T12')];
  deny(await call('GET', `/api/heart?user_id=${me.id}`, null, other.cookie), 403, 'ครูดูหัวใจคนอื่นไม่ได้');
  assert.equal(ok(await call('GET', `/api/heart?user_id=${me.id}`, null, T.T01.cookie)).heart.id, me.id, 'ผู้บริหารดูได้');
  deny(await call('GET', '/api/heart', null, parentCookie), 403, 'ผู้ปกครองไม่มีหัวใจครู');
  deny(await call('GET', '/api/heart', null, stu), 403, 'นักเรียนไม่มีหัวใจครู');
  // ส่งกำลังใจ: วันละครั้งต่อคน ส่งให้ตัวเองไม่ได้ ผู้รับได้แจ้งเตือน
  ok(await call('POST', '/api/heart/cheer', { to_user: me.id, message: 'ขอบคุณที่ช่วยกันนะครับ' }, other.cookie), 'ส่งกำลังใจ');
  deny(await call('POST', '/api/heart/cheer', { to_user: me.id }, other.cookie), 409, 'วันละครั้งต่อคน');
  deny(await call('POST', '/api/heart/cheer', { to_user: me.id }, me.cookie), 400, 'ส่งให้ตัวเองไม่ได้');
  deny(await call('POST', '/api/heart/cheer', { to_user: DB.raw.prepare("SELECT id FROM users WHERE kind = 'student' LIMIT 1").get().id }, other.cookie), 404, 'ส่งได้เฉพาะครู');
  deny(await call('POST', '/api/heart/cheer', { to_user: me.id }, parentCookie), 403, 'ผู้ปกครองส่งไม่ได้');
  assert.equal(ok(await call('GET', '/api/home', null, me.cookie)).badges.cheers_new, 1, 'ตัวเลขบนไอคอนหัวใจครู');
  h = ok(await call('GET', '/api/heart', null, me.cookie));
  assert.equal(h.cheers[0].message, 'ขอบคุณที่ช่วยกันนะครับ'); assert.equal(h.heart.cheers, 1);
  assert.equal(ok(await call('GET', '/api/home', null, me.cookie)).badges.cheers_new, 0, 'เปิดดูแล้วตัวเลขหายไป');
  assert.ok(ok(await call('GET', '/api/heart', null, other.cookie)).people.find((p) => p.id === me.id).cheered, 'แสดงว่าส่งแล้ววันนี้');
  // รายงานและตั้งค่า
  deny(await call('GET', '/api/heart/report', null, other.cookie), 403, 'ครูทั่วไปดูรายงานไม่ได้');
  let rp = ok(await call('GET', '/api/heart/report', null, T.T12.cookie), 'งานบุคคลดูรายงานได้');
  assert.equal(rp.rows.length, DB.raw.prepare("SELECT COUNT(*) n FROM users WHERE kind = 'staff' AND status = 'active'").get().n, 'ครบทุกคน');
  assert.equal(rp.rows.find((r) => r.id === me.id).period.done, h.heart.period.done, 'รายงานตรงกับหน้าของครู');
  deny(await call('PUT', '/api/heart/settings', { w_period: 1, w_line: 1, w_good: 1, good_target: 5, days: 30 }, T.T12.cookie), 403, 'งานบุคคลตั้งค่าไม่ได้');
  deny(await call('PUT', '/api/heart/settings', { w_period: 0, w_line: 0, w_good: 0, good_target: 5, days: 30 }, T.T01.cookie), 400);
  ok(await call('PUT', '/api/heart/settings', { w_period: 100, w_line: 0, w_good: 0, good_target: 5, days: 30 }, T.T01.cookie), 'ผู้บริหารตั้งน้ำหนัก');
  h = ok(await call('GET', '/api/heart', null, me.cookie));
  assert.equal(h.heart.score, Math.round((h.heart.period.done / h.heart.period.due) * 100), 'คิดจากเช็คคาบอย่างเดียว');
  // ค่าเริ่มต้นตามระบบเดิม: แถว 20 คาบ 40 ความดี 40 ส่วนความดีเทียบครูทั้งโรงเรียน (min-max)
  ok(await call('PUT', '/api/heart/settings', { w_period: 0, w_line: 0, w_good: 100, good_target: 20, good_mode: 'relative', days: 30 }, T.T01.cookie));
  rp = ok(await call('GET', '/api/heart/report', null, T.T01.cookie));
  {
    const gs = rp.rows.filter((r) => r.good_pct != null);
    const mx = Math.max(...gs.map((r) => r.good)), mn = Math.min(...rp.rows.map((r) => r.good));
    const top = gs.find((r) => r.good === mx), low = gs.find((r) => r.good === mn);
    if (mx > mn) { assert.equal(top.score, 100, 'ครูที่ให้ความดีมากสุดได้เต็มส่วนความดี'); if (low) assert.equal(low.score, 0, 'น้อยสุดได้ 0'); }
    for (const r of gs) assert.equal(r.good_pct, mx > mn ? Math.round(((r.good - mn) / (mx - mn)) * 100) : mx > 0 ? 100 : 0, 'สูตร (n−min)/(max−min)');
    assert.ok(rp.rows.every((r) => r.score == null || (r.level && r.level.e)), 'ทุกคนมีระดับหัวใจ');
  }
  ok(await call('PUT', '/api/heart/settings', { w_period: 40, w_line: 20, w_good: 40, good_target: 20, good_mode: 'relative', days: 30 }, T.T01.cookie));
  assert.deepEqual([rp.cfg.w_period, rp.cfg.w_line].length, 2);
  // ความดีทั้งโรงเรียน + ครูต้นแบบ (ครูทุกคนดูได้ ไม่เห็นคะแนนของใคร)
  {
    const sc = ok(await call('GET', '/api/heart/school', null, other.cookie), 'ครูทั่วไปดูความดีทั้งโรงเรียน');
    assert.ok(sc.models.length <= 20 && sc.models.every((m) => m.name && m.level && !('score' in m)), 'ครูต้นแบบไม่เกิน 20 ท่าน มีชื่อ ไม่มีคะแนน');
    assert.equal(sc.levels.length, 5); assert.ok(sc.total.n >= 0 && Array.isArray(sc.groups));
    deny(await call('GET', '/api/heart/school', null, stu), 403, 'นักเรียนดูไม่ได้');
    deny(await call('GET', '/api/heart/school', null, parentCookie), 403, 'ผู้ปกครองดูไม่ได้');
  }
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE entity = 'settings' OR action LIKE 'settings%'").get().n >= 1, 'บันทึกการตั้งค่า');
  // หน้าจอ
  let o = await as(me.cookie, 'home'); assert.ok(o.includes('หัวใจครู'), 'ไอคอนหัวใจครูบนหน้าแรก');
  o = await as(me.cookie, 'heart'); assert.ok(o.includes('ของฉัน') && o.includes('กำลังใจจากเพื่อนครู') && !o.includes('รายงานผู้บริหาร') && o.includes('ครูต้นแบบ 20 ท่าน') && o.includes('เกณฑ์'));
  o = await as(me.cookie, 'heart', 't=school'); assert.ok(o.includes('ความดีแยกตามกลุ่มสาระ') && o.includes('🌱'));
  o = await as(me.cookie, 'heart', 't=model'); assert.ok(o.includes('ไม่ได้เรียงตามคะแนน'));
  o = await as(me.cookie, 'heart', 't=rule'); assert.ok(o.includes('92 คะแนนขึ้นไป') && o.includes('40%') && o.includes('20%'));
  o = await as(other.cookie, 'heart', 't=cheer'); assert.ok(o.includes('ส่งแล้ววันนี้') && o.includes('ส่งกำลังใจ'));
  o = await as(T.T01.cookie, 'heart', 't=report'); assert.ok(o.includes('เฉลี่ยทั้งโรงเรียน') && o.includes('👑'));
  o = await as(T.T01.cookie, 'heart', 't=set'); assert.ok(o.includes('คิดย้อนหลัง') && o.includes('เทียบกับครูทั้งโรงเรียน (แบบเดิม)'));
  o = await as(other.cookie, 'heart', 't=report'); assert.ok(o.includes('ของฉัน') && !o.includes('เฉลี่ยทั้งโรงเรียน'), 'ครูทั่วไปเปิดรายงานไม่ได้');
  o = await as(parentCookie, 'heart'); assert.ok(o.includes('สำหรับครูและบุคลากร'));
  const hj = readFileSync(`${ROOT}/public/heart.js`, 'utf8'); assert.ok((hj.match(/xbar\(/g) || []).length >= 5, 'มีปุ่ม PDF/รูปภาพทุกหน้าที่พิมพ์ได้');
  // ---- ความเหมือนระบบเดิม: ไม่มี confirm()/alert() ของเบราว์เซอร์ ข้อความผิดพลาดค้าง 9 วินาที ลำดับปุ่มหน้าแรก ----
  {
    const { readdirSync } = await import('node:fs');
    for (const f of readdirSync(`${ROOT}/public`).filter((x) => x.endsWith('.js'))) {
      const src = readFileSync(`${ROOT}/public/${f}`, 'utf8');
      assert.ok(!/(^|[^\w.])(confirm|alert|prompt)\(/.test(src), `${f} ไม่ใช้กล่องของเบราว์เซอร์`);
    }
    const aj = readFileSync(`${ROOT}/public/app.js`, 'utf8');
    assert.ok(aj.includes('err ? 9000') && aj.includes('function askBox'), 'ข้อความผิดพลาด 9 วินาที และกล่องยืนยันในหน้า');
    assert.ok(aj.includes('if (my !== navSeq)'), 'หน้าที่โหลดช้าไม่เขียนทับหน้าที่เปิดอยู่');
    o = await as(me.cookie, 'home');
    const order = ['เช็คชื่อ', 'ธนาคารความดี', 'ตารางสอน', 'ลา/สอนแทน', 'เช็ค มส.', 'คะแนน ปพ.5', 'ข่าว/หนังสือ', 'เว็บไซต์โรงเรียน', 'หัวใจครู'].map((k) => o.indexOf(`>${k}<`));
    assert.ok(order.every((i, n) => i > 0 && (n === 0 || i > order[n - 1])), 'ลำดับปุ่มหน้าแรกตามระบบเดิม');
  }
  // ---- นักเรียนแก้ข้อมูลของตัวเอง (ชื่อเล่น คติประจำใจ กิจกรรมเครื่องแบบ เบอร์โทร อีเมล) ----
  {
    const sid = DB.raw.prepare('SELECT s.id FROM students s JOIN sessions x ON x.user_id = s.user_id LIMIT 1').get()?.id;
    const r1 = ok(await call('PUT', '/api/students/me/profile', { nickname: 'น้องเอ', motto: 'ตั้งใจเรียน', uniform_activity: 'ยุวกาชาด' }, stu), 'นักเรียนแก้ข้อมูลตัวเอง');
    assert.equal(r1.uniform_activity, 'ยุวกาชาด');
    deny(await call('PUT', '/api/students/me/profile', { first_name: 'ชื่อใหม่' }, stu), 400, 'แก้ชื่อจริงไม่ได้');
    deny(await call('PUT', '/api/students/me/profile', { uniform_activity: 'ฟุตบอล' }, stu), 400, 'กิจกรรมต้องอยู่ในรายการ');
    deny(await call('PUT', '/api/students/me/profile', { nickname: 'x' }, me.cookie), 403, 'ครูใช้ทางนี้ไม่ได้');
    deny(await call('PUT', '/api/students/me/profile', { nickname: 'x' }, parentCookie), 403, 'ผู้ปกครองแก้แทนไม่ได้');
    deny(await call('PUT', '/api/students/me/profile', { nickname: 'x' }, null), 401, 'ต้องเข้าสู่ระบบ');
    const row = DB.raw.prepare("SELECT nickname, motto, uniform_activity FROM students WHERE nickname = 'น้องเอ'").get();
    assert.deepEqual({ ...row }, { nickname: 'น้องเอ', motto: 'ตั้งใจเรียน', uniform_activity: 'ยุวกาชาด' });
    assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'student.profile'").get().n >= 1, 'บันทึกประวัติการแก้');
    // เบอร์โทรและอีเมล (โรงเรียนเลือกให้แก้ได้แบบระบบเดิม)
    const r2 = ok(await call('PUT', '/api/students/me/profile', { phone: '081-234-5678', email: ' Nong.A@Example.com ' }, stu), 'นักเรียนใส่เบอร์และอีเมล');
    assert.equal(r2.phone, '0812345678'); assert.equal(r2.email, 'nong.a@example.com'); assert.equal(r2.nickname, 'น้องเอ', 'ช่องอื่นไม่หาย');
    deny(await call('PUT', '/api/students/me/profile', { phone: '12345' }, stu), 400, 'เบอร์ผิดรูปแบบ');
    deny(await call('PUT', '/api/students/me/profile', { email: 'ไม่ใช่อีเมล' }, stu), 400, 'อีเมลผิดรูปแบบ');
    const me2 = DB.raw.prepare('SELECT s.id, e.classroom_id FROM students s JOIN sessions x ON x.user_id = s.user_id JOIN enrollments e ON e.student_id = s.id WHERE s.phone = ? LIMIT 1').get('0812345678');
    assert.ok(me2, 'หานักเรียนที่แก้');
    const seen = async (cookie) => ok(await call('GET', `/api/students/${me2.id}/summary`, null, cookie)).student.contact || null;
    assert.equal((await seen(stu))?.phone, '0812345678', 'นักเรียนเห็นของตัวเอง');
    const hrIds = DB.raw.prepare('SELECT user_id FROM classroom_teachers WHERE classroom_id = ?').all(me2.classroom_id).map((x) => x.user_id);
    const hrKey = Object.keys(T).find((k) => hrIds.includes(T[k].id));
    assert.ok(hrKey, 'ห้องนี้มีครูประจำชั้น'); assert.equal((await seen(T[hrKey].cookie))?.email, 'nong.a@example.com', 'ครูประจำชั้นเห็น');
    const other = Object.keys(T).find((k) => T[k].cookie && k !== 'T08' && !hrIds.includes(T[k].id) && !DB.raw.prepare("SELECT 1 FROM user_roles WHERE user_id = ? AND role_key IN ('admin','registrar')").get(T[k].id));
    assert.equal(await seen(T[other].cookie), null, 'ครูที่ไม่ใช่ครูประจำชั้นไม่เห็นเบอร์นักเรียน');
    assert.equal((await seen(admin))?.phone, '0812345678', 'ผู้ดูแลเห็น');
    void sid;
  }
}

section('22. สลิปเงินเดือน (ระบบเสริมของบุคลากร): ผู้ดูแลเชื่อม ตั๋วอายุสั้นลงนามด้วยกุญแจ ผู้ดูแลไม่เห็นเงินเดือน');
{
  (await import(pathToFileURL(`${ROOT}/public/slip.js`).href)).install(globalThis.__renderHelpers);
  const as = globalThis.__renderAs;
  const SECRET = 'S'.repeat(20) + 'slip-test-secret_' + 'x'.repeat(10);
  deny(await call('GET', '/api/addons/slip/ticket', null, T.T03.cookie), 404, 'ยังไม่ได้เชื่อม');
  let s = ok(await call('GET', '/api/addons/slip/staff', null, T.T03.cookie)); assert.equal(s.installed, false);
  deny(await call('POST', '/api/admin/addons', { key: 'slip', audience: 'staff', app_url: 'http://slip.example', secret: SECRET }, admin), 400, 'ต้องเป็น https');
  deny(await call('POST', '/api/admin/addons', { key: 'slip', audience: 'staff', app_url: 'https://slip.example', secret: 'short' }, admin), 400, 'กุญแจสั้นเกินไป');
  deny(await call('POST', '/api/admin/addons', { key: 'slip', audience: 'staff', app_url: 'https://slip.example', secret: SECRET }, T.T01.cookie), 403, 'ผู้บริหารเชื่อมไม่ได้');
  let r = ok(await call('POST', '/api/admin/addons', { key: 'slip', name: 'สลิปเงินเดือน', audience: 'staff', app_url: 'https://slip.example/any/path', secret: SECRET }, admin), 'ผู้ดูแลเชื่อม');
  assert.equal(r.app_url, 'https://slip.example'); assert.ok(!JSON.stringify(r).includes(SECRET), 'ไม่ส่งกุญแจกลับ');
  // งานการเงิน: ใส่บทบาทผ่านการนำเข้าบุคลากรตามปกติ
  ok(await call('POST', '/api/admin/import/staff', { rows: [{ display_name: 'นางสาวคำนวณ เลขดี', email: 't14@anc2.test', staff_code: 'T14', roles: ['teacher', 'measurement', 'finance'] }] }, admin));
  s = ok(await call('GET', '/api/addons/slip/staff', null, T.T14.cookie)); assert.equal(s.installed, true); assert.equal(s.finance, true);
  assert.ok(!JSON.stringify(s).includes(SECRET) && !('secret_enc' in s.addon), 'หน้าครูไม่มีกุญแจ');
  r = ok(await call('GET', '/api/addons/slip/ticket', null, T.T03.cookie), 'ครูขอตั๋ว');
  assert.ok(r.url.startsWith('https://slip.example/#t='));
  const tok = r.url.split('#t=')[1]; const [b64, sig] = tok.split('.');
  assert.equal(sig, await hmacHex(SECRET, b64), 'ลงนามด้วยกุญแจของระบบสลิป');
  const pl = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
  assert.equal(pl.aud, 'slip'); assert.equal(pl.staff_code, 'T03'); assert.equal(pl.finance, false); assert.ok(pl.exp - pl.iat === 120 && pl.jti && pl.sub.startsWith('s_'));
  assert.ok(!('email' in pl) && !('user_id' in pl) && /^s_[0-9a-f]{24}$/.test(pl.sub), 'ไม่ส่งอีเมลหรือรหัสผู้ใช้จริง');
  const pl2 = JSON.parse(Buffer.from(ok(await call('GET', '/api/addons/slip/ticket', null, T.T03.cookie)).url.split('#t=')[1].split('.')[0], 'base64url').toString('utf8'));
  assert.equal(pl2.sub, pl.sub, 'รหัสแฝงคงที่'); assert.notEqual(pl2.jti, pl.jti, 'ตั๋วแต่ละใบไม่ซ้ำ');
  assert.equal(JSON.parse(Buffer.from(ok(await call('GET', '/api/addons/slip/ticket', null, T.T14.cookie)).url.split('#t=')[1].split('.')[0], 'base64url').toString('utf8')).finance, true, 'งานการเงิน');
  deny(await call('GET', '/api/addons/slip/ticket', null, stu), 403, 'นักเรียนขอตั๋วไม่ได้');
  deny(await call('GET', '/api/addons/slip/ticket', null, parentCookie), 403, 'ผู้ปกครองขอตั๋วไม่ได้');
  deny(await call('GET', '/api/addons/slip/link', null, stu), 404, 'ระบบเสริมของบุคลากรใช้ทางของนักเรียนไม่ได้');
  // ปิดการเชื่อม: ตั๋วใหม่ออกไม่ได้
  deny(await call('POST', '/api/admin/addons/slip/disable', {}, T.T01.cookie), 403);
  ok(await call('POST', '/api/admin/addons/slip/disable', {}, admin));
  deny(await call('GET', '/api/addons/slip/ticket', null, T.T03.cookie), 404, 'ปิดแล้วออกตั๋วไม่ได้');
  ok(await call('POST', '/api/admin/addons', { key: 'slip', name: 'สลิปเงินเดือน', audience: 'staff', app_url: 'https://slip.example', secret: SECRET }, admin), 'เชื่อมใหม่');
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action IN ('addon.install', 'addon.disable') AND entity_id = 'slip'").get().n >= 3, 'บันทึกการเชื่อม');
  // หน้าจอ
  let o = await as(T.T03.cookie, 'home'); assert.ok(o.includes('สลิปเงินเดือน'), 'ไอคอนบนหน้าแรก');
  o = await as(T.T03.cookie, 'slip'); assert.ok(o.includes('เปิดสลิปเงินเดือน') && !o.includes('เชื่อมระบบสลิปเงินเดือน'));
  o = await as(admin, 'slip'); assert.ok(o.includes('เชื่อมระบบสลิปเงินเดือน') && o.includes('https://slip.example'));
  o = await as(parentCookie, 'slip'); assert.ok(o.includes('สำหรับครูและบุคลากร'));
  globalThis.__slipSecret = SECRET;
}

// ---------------------------------------------------------------- 23. ระบบที่ระบบเดิมมี (รุ่น 0.6)
section('23. รุ่น 0.6: งานบุคคล ปฏิทินผู้บริหาร ทะเบียน DMC ดูแลนักเรียน รูป แต่งกาย QR เวรสภา ขอบคุณครู ขอออก เสาธง ไปราชการ');
{
  const rq = await import(pathToFileURL(`${ROOT}/src/requests.js`).href);
  const pp = await import(pathToFileURL(`${ROOT}/src/people.js`).href);
  const sid = stuId['90001'];
  const uid = (code) => T[code].id;
  const wd = (d) => ((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
  // บทบาทเพิ่ม: T05 เช็คแต่งกาย
  ok(await call('POST', '/api/admin/import/staff', { rows: [{ display_name: 'นายแรงดี ฟิสิกส์ไทย', email: 't05@anc2.test', staff_code: 'T05', subject_group: 'วิทยาศาสตร์', roles: ['teacher', 'dress'], homeroom: 'ม.2/2' }] }, admin));
  T.T05.cookie = (await call('POST', '/api/auth/login', { login: 't05', password: 'Pass-T05-2569' })).cookie;

  // --- งานบุคคล
  let r = ok(await call('GET', '/api/hr/staff', null, T.T12.cookie));
  assert.ok(r.rows.length >= 14 && r.can_edit, 'งานบุคคลเห็นทุกคนและแก้ได้');
  assert.equal(r.groups.find((g) => g.label === 'วิทยาศาสตร์').flag_day, 1, 'เวรเสาธงวิทย์ = จันทร์');
  assert.equal(r.groups.find((g) => g.label === 'คณิตศาสตร์').flag_day, 4, 'คณิต = พฤหัส');
  r = ok(await call('GET', '/api/hr/staff', null, T.T02.cookie));
  assert.ok(!r.can_edit && r.rows.length && r.rows.every((x) => x.group_label === 'คณิตศาสตร์'), 'หัวหน้าสาระเห็นเฉพาะกลุ่มตัวเอง');
  deny(await call('GET', '/api/hr/staff', null, T.T03.cookie), 403, 'ครูทั่วไปเปิดงานบุคคลไม่ได้');
  deny(await call('PUT', `/api/hr/staff/${uid('T14')}`, { hr_status: 'retired', hr_effective_on: today }, T.T02.cookie), 403);
  deny(await call('PUT', `/api/hr/staff/${uid('T14')}`, { hr_status: 'retired' }, T.T12.cookie), 400, 'ต้องมีวันที่มีผล');
  ok(await call('PUT', `/api/hr/staff/${uid('T14')}`, { hr_status: 'retired', hr_effective_on: today, academic_rank: 'ชำนาญการพิเศษ' }, T.T12.cookie));
  assert.equal(DB.raw.prepare('SELECT status FROM users WHERE id = ?').get(uid('T14')).status, 'disabled', 'เกษียณแล้วปิดบัญชี');
  r = ok(await call('GET', '/api/hr/staff', null, T.T12.cookie)); assert.ok(!r.rows.some((x) => x.id === uid('T14')), 'ทำเนียบซ่อนคนที่พ้นแล้ว');
  r = ok(await call('GET', '/api/hr/staff?all=1', null, T.T12.cookie)); assert.equal(r.rows.find((x) => x.id === uid('T14')).academic_rank, 'ชำนาญการพิเศษ');
  ok(await call('PUT', `/api/hr/staff/${uid('T14')}`, { hr_status: 'active' }, T.T12.cookie));
  assert.equal(DB.raw.prepare('SELECT status FROM users WHERE id = ?').get(uid('T14')).status, 'active', 'กลับมาปฏิบัติงาน เปิดบัญชีคืน');
  deny(await call('POST', '/api/hr/late', { user_id: uid('T03'), at_time: '8:5' }, T.T12.cookie), 400);
  ok(await call('POST', '/api/hr/late', { user_id: uid('T03'), at_time: '08:15', note: 'รถติด' }, T.T12.cookie));
  r = ok(await call('GET', '/api/hr/summary', null, T.T12.cookie));
  assert.ok(r.from.endsWith('-10-01') || r.from.endsWith('-04-01'), 'รอบประเมิน 1 ต.ค. / 1 เม.ย.');
  assert.equal(r.rows.find((x) => x.id === uid('T03')).late, 1, 'นับมาสาย');
  r = ok(await call('GET', `/api/hr/summary?from=${addDays(today, -30)}&to=${addDays(today, 30)}`, null, T.T01.cookie));
  assert.ok(r.rows.every((x) => typeof x.sick === 'number' && Array.isArray(x.flags)));
  ok(await call('PUT', '/api/hr/groups', { groups: [{ code: 'ศิลปะ', flag_day: 5 }] }, T.T12.cookie));
  deny(await call('PUT', '/api/hr/groups', { groups: [{ code: 'ศิลปะ', flag_day: 6 }] }, T.T12.cookie), 400);

  // --- ปฏิทินผู้บริหาร
  r = ok(await call('GET', '/api/exec-calendar', null, T.T03.cookie));
  assert.ok(r.execs.some((e) => e.id === uid('T01')) && !r.can_edit, 'ครูทุกคนเห็นปฏิทินผู้บริหาร');
  deny(await call('PUT', '/api/exec-calendar', { items: [{ user_id: uid('T01'), on_date: today, status: 'official' }] }, T.T03.cookie), 403);
  ok(await call('PUT', '/api/exec-calendar', { items: [{ user_id: uid('T01'), on_date: today, status: 'official', note: 'ประชุม สพม.' }, { user_id: uid('T01'), on_date: addDays(today, 1), status: 'present' }] }, T.T12.cookie));
  r = ok(await call('GET', `/api/exec-calendar?month=${today.slice(0, 7)}`, null, T.T03.cookie));
  assert.equal(r.marks.find((m) => m.on_date === today).status, 'official');
  deny(await call('GET', '/api/exec-calendar', null, stu), 403, 'นักเรียนไม่เห็น');

  // --- งานทะเบียน
  r = ok(await call('GET', '/api/registrar/students?q=90001', null, T.T08.cookie)); assert.equal(r.rows.length, 1);
  deny(await call('GET', '/api/registrar/students', null, T.T03.cookie), 403);
  ok(await call('POST', `/api/registrar/students/${stuId['90110']}/status`, { status: 'moved', note: 'ย้ายตามผู้ปกครอง' }, T.T08.cookie));
  r = ok(await call('GET', '/api/registrar/students?status=moved', null, T.T08.cookie)); assert.equal(r.rows.length, 1);
  ok(await call('POST', `/api/registrar/students/${stuId['90110']}/status`, { status: 'active' }, T.T08.cookie));

  // --- DMC
  const dmcRows = [
    { 'เลขประจำตัวนักเรียน': '90001', 'เลขบัตร': '1-2345-67890-12-3', 'ชื่อ': 'x', 'วันเกิด': '01/05/2556', 'ศาสนา': 'พุทธ', 'ที่อยู่ปัจจุบัน': '1 หมู่ 2 (สมมติ)', 'ความด้อยโอกาส': 'ยากจน' },
    { 'เลขประจำตัวนักเรียน': '99999', 'ศาสนา': 'พุทธ' },
  ];
  deny(await call('POST', '/api/registrar/dmc', { rows: dmcRows }, T.T02.cookie), 403);
  r = ok(await call('POST', '/api/registrar/dmc', { rows: dmcRows, dry_run: true }, T.T08.cookie)); assert.equal(r.matched, 1); assert.deepEqual(r.missing, ['99999']);
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM student_records').get().n, 0, 'ทดลองไม่บันทึก');
  ok(await call('POST', '/api/registrar/dmc', { rows: dmcRows }, T.T08.cookie));
  const enc = DB.raw.prepare('SELECT data, birth_date FROM student_records WHERE student_id = ?').get(sid);
  assert.ok(!enc.data.includes('ยากจน') && !enc.data.includes('1234567890123'), 'DMC เข้ารหัสในฐาน'); assert.equal(enc.birth_date, '2013-05-01');
  r = ok(await call('GET', `/api/students/${sid}/dmc`, null, T.T08.cookie)); assert.equal(r.national_id, '1234567890123'); assert.equal(r.data['ความด้อยโอกาส'], 'ยากจน');
  r = ok(await call('GET', `/api/students/${sid}/dmc`, null, T.T02.cookie)); assert.equal(r.national_id, 'x-xxxx-xxxxx-0123', 'ครูที่ปรึกษาเห็นเลขบัตร 4 ตัวท้าย');
  r = ok(await call('GET', `/api/students/${sid}/dmc`, null, T.T12.cookie)); assert.equal(r.scope, 'masked', 'แนะแนวเห็นแบบปิดเลข');
  deny(await call('GET', `/api/students/${sid}/dmc`, null, T.T03.cookie), 403, 'ครูห้องอื่นไม่เห็น DMC');
  r = ok(await call('GET', `/api/students/${sid}/dmc`, null, stu)); assert.equal(r.scope, 'masked');
  deny(await call('GET', `/api/students/${stuId['90002']}/dmc`, null, stu), 403);
  r = ok(await call('GET', '/api/dmc/summary', null, T.T03.cookie)); assert.equal(r.with_dmc, 1); assert.ok(!JSON.stringify(r).includes('ยากจน'), 'ภาพรวมไม่มีข้อมูลรายคน');
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'dmc.view'").get().n >= 1, 'บันทึกการเปิดดูเลขบัตรเต็ม');

  // --- บันทึกดูแลนักเรียน
  deny(await call('POST', `/api/students/${sid}/notes`, { detail: 'x' }, T.T03.cookie), 403);
  r = ok(await call('POST', `/api/students/${sid}/notes`, { kind: 'visit', method: 'เยี่ยมบ้าน', detail: 'พบผู้ปกครอง (สมมติ)', result: 'ผู้ปกครองดูแลดี' }, T.T02.cookie));
  ok(await call('POST', `/api/student-notes/${r.id}/close`, null, T.T02.cookie));
  r = ok(await call('GET', `/api/students/${sid}/notes`, null, T.T12.cookie)); assert.equal(r.rows[0].status, 'closed');
  deny(await call('GET', `/api/students/${sid}/notes`, null, stu), 403, 'นักเรียนไม่เห็นบันทึกของครู');

  // --- รูปนักเรียน
  const files = new Map();
  env.FILES = { put: async (k, v, o) => { files.set(k, { v, o }); }, get: async (k) => (files.has(k) ? { body: files.get(k).v } : null) };
  const png = Buffer.alloc(3000, 7).toString('base64');
  deny(await call('POST', `/api/students/${stuId['90002']}/photo`, { mime: 'image/png', b64: png }, stu), 403, 'อัปโหลดรูปคนอื่นไม่ได้');
  deny(await call('POST', `/api/students/${sid}/photo`, { mime: 'image/gif', b64: png }, stu), 400);
  ok(await call('POST', `/api/students/${sid}/photo`, { mime: 'image/png', b64: png }, stu));
  r = await worker.fetch(new Request(`https://anc2.example/api/students/${sid}/photo`, { headers: { cookie: stu } }), env, ctx); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png');
  r = await worker.fetch(new Request(`https://anc2.example/api/students/${sid}/photo`), env, ctx); assert.equal(r.status, 401, 'รูปต้องเข้าระบบ');
  deny(await call('POST', `/api/students/${sid}/photo/approve`, null, T.T03.cookie), 403);
  r = ok(await call('POST', `/api/students/${sid}/photo/approve`, null, T.T02.cookie)); assert.equal(r.points, 10);
  deny(await call('POST', `/api/students/${sid}/photo/approve`, null, T.T02.cookie), 409, 'ให้ +10 ครั้งเดียว');
  deny(await call('POST', `/api/students/${sid}/photo`, { mime: 'image/png', b64: png }, stu), 409, 'ผ่านแล้วนักเรียนเปลี่ยนเองไม่ได้');
  ok(await call('POST', `/api/students/${sid}/photo`, { mime: 'image/jpeg', b64: png }, T.T02.cookie), 'ครูที่ปรึกษาเปลี่ยนให้ได้');
  assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM good_logs WHERE student_id = ? AND label LIKE '%รูป%'").get(sid).n, 1);

  // --- เช็คแต่งกาย
  deny(await call('GET', '/api/dress/init', null, T.T03.cookie), 403, 'ไม่ได้รับสิทธิ์');
  r = ok(await call('GET', '/api/dress/init', null, T.T05.cookie)); assert.ok(r.items.length >= 4 && r.items.every((i) => i.points < 0), 'รายการแต่งกายเป็นหักคะแนน');
  const look = ok(await call('GET', '/api/students/lookup?code=90003', null, T.T05.cookie)); assert.equal(look.student_code, '90003');
  deny(await call('GET', '/api/students/lookup?code=90003', null, stu), 403);
  const op = 'dress-' + today;
  r = ok(await call('POST', '/api/dress/save', { op_id: op, rows: [{ student_id: look.id, item_ids: [r.items[0].id, r.items[1].id] }] }, T.T05.cookie)); assert.equal(r.saved, 2);
  r = ok(await call('POST', '/api/dress/save', { op_id: op, rows: [{ student_id: look.id, item_ids: [1] }] }, T.T05.cookie)); assert.equal(r.duplicate, true, 'กดซ้ำไม่บันทึกซ้ำ');
  r = ok(await call('GET', '/api/dress/init', null, T.T05.cookie)); assert.equal(r.today.length, 2);

  // --- QR
  r = ok(await call('GET', `/api/students/${sid}/qr`, null, stu)); assert.equal(r.text, 'AT26:90001');
  deny(await call('GET', `/api/students/${stuId['90002']}/qr`, null, stu), 403);

  // --- เวรสภานักเรียน
  deny(await call('GET', '/api/gate/init', null, stu), 403, 'นักเรียนทั่วไปใช้หน้าประตูไม่ได้');
  deny(await call('PUT', '/api/gate/council', { duty: { 1: ['90001'] } }, T.T03.cookie), 403);
  deny(await call('PUT', '/api/gate/council', { duty: { 1: ['55555'] } }, T.T09.cookie), 400, 'เลขไม่มีในระบบ');
  ok(await call('PUT', '/api/gate/council', { duty: { 1: ['90001'], 2: ['90001'], 3: ['90001'], 4: ['90001'], 5: ['90001'] } }, T.T09.cookie));
  r = ok(await call('GET', '/api/gate/council', null, T.T09.cookie)); assert.ok(r.names['90001']);
  if (wd(today) <= 5) { ok(await call('GET', '/api/gate/init', null, stu), 'สภานักเรียนเวรวันนี้ใช้หน้าประตูได้'); deny(await call('PUT', '/api/gate/council', { duty: {} }, stu), 403, 'แต่ตั้งเวรเองไม่ได้'); }
  else deny(await call('GET', '/api/gate/init', null, stu), 403, 'วันหยุดไม่มีเวร');
  ok(await call('PUT', '/api/gate/council', { duty: {} }, T.T09.cookie));

  // --- ขอบคุณครู
  r = ok(await call('GET', '/api/thanks/teachers', null, stu)); assert.ok(r.rows.length > 0);
  const tid = r.rows[0].id;
  ok(await call('POST', '/api/thanks', { teacher_id: tid, message: 'ขอบคุณที่สอนสนุกครับ' }, stu));
  deny(await call('POST', '/api/thanks', { teacher_id: tid }, stu), 409, 'วันละครั้งต่อครู');
  deny(await call('POST', '/api/thanks', { teacher_id: tid }, T.T03.cookie), 403);
  assert.ok(DB.raw.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND kind = 'heart'").get(tid), 'ครูได้แจ้งเตือน');
  r = ok(await call('GET', '/api/thanks/teachers', null, stu)); assert.equal(r.rows.find((x) => x.id === tid).thanked_today, true);

  // --- ขอออกนอกโรงเรียน
  deny(await call('POST', '/api/exit', { student_id: sid, out_at: '10:00', back_at: '09:00', reason: 'ไปหาหมอ' }, stu), 400, 'เวลากลับก่อนออก');
  r = ok(await call('POST', '/api/exit', { student_id: sid, out_at: '10:00', back_at: '11:30', reason: 'ไปหาหมอฟัน (สมมติ)', pickup: 'มารดา' }, stu)); const exitId = r.id; assert.equal(r.status, 'pending');
  deny(await call('POST', `/api/exit/${exitId}/gate`, { action: 'out' }, T.T13.cookie), 409, 'ยังไม่อนุมัติออกไม่ได้');
  deny(await call('POST', `/api/exit/${exitId}/decide`, { approve: true }, T.T03.cookie), 403);
  ok(await call('POST', `/api/exit/${exitId}/decide`, { approve: true }, T.T02.cookie));
  r = ok(await call('GET', `/api/exit?date=${today}`, null, T.T13.cookie)); assert.ok(r.can_gate && r.rows.some((x) => x.id === exitId && x.data.pickup === 'มารดา'));
  ok(await call('POST', `/api/exit/${exitId}/gate`, { action: 'out' }, T.T13.cookie));
  ok(await call('POST', `/api/exit/${exitId}/gate`, { action: 'returned' }, T.T13.cookie));
  assert.ok(DB.raw.prepare("SELECT COUNT(*) n FROM notifications WHERE kind = 'exit' AND user_id = (SELECT user_id FROM guardians WHERE student_id = ?)").get(sid).n >= 2, 'ผู้ปกครองรู้ทั้งตอนออกและกลับ');
  deny(await call('POST', `/api/exit/${exitId}/gate`, { action: 'out' }, stu), 403);

  // --- จองหน้าเสาธง (วันอังคาร: เวรการงาน+สังคม)
  const tue = addDays(nextMon, 1);
  deny(await call('POST', '/api/flag', { on_date: today, title: 'x' }, T.T02.cookie), 400, 'จองวันนี้ไม่ได้');
  deny(await call('POST', '/api/flag', { on_date: tue, title: 'x' }, stu), 403);
  ok(await call('POST', '/api/flag', { on_date: tue, title: 'คณิตคิดเร็วหน้าเสาธง' }, T.T02.cookie));
  deny(await call('POST', '/api/flag', { on_date: tue, title: 'ซ้ำกลุ่ม' }, T.T03.cookie), 409, 'กลุ่มเดียวกันจองวันเดียวกันซ้ำไม่ได้');
  ok(await call('POST', '/api/flag', { on_date: tue, title: 'วิทย์น่ารู้' }, T.T04.cookie));
  deny(await call('POST', '/api/flag', { on_date: tue, title: 'อ่านข่าว' }, T.T06.cookie), 409, 'ครบ 2 รายการ');
  r = ok(await call('POST', '/api/flag', { on_date: tue, title: 'สาธิตงานช่าง' }, T.T11.cookie)); assert.equal(r.duty, true, 'กลุ่มเวรวันนั้นจองได้แม้ครบ');
  r = ok(await call('GET', `/api/flag?from=${today}`, null, T.T03.cookie));
  const tueRows = r.rows.filter((x) => x.on_date === tue); assert.equal(tueRows.length, 3); assert.equal(tueRows[0].group_label, 'การงานอาชีพ', 'กลุ่มเวรขึ้นก่อน');
  deny(await call('POST', `/api/flag/${tueRows[0].id}/decide`, { approve: true }, T.T03.cookie), 403);
  for (const x of tueRows) ok(await call('POST', `/api/flag/${x.id}/decide`, { approve: x.group_label !== 'วิทยาศาสตร์' }, T.T09.cookie));
  r = ok(await call('GET', '/api/flag', null, stu)); assert.ok(r.rows.every((x) => x.status === 'approved'), 'นักเรียนเห็นเฉพาะที่อนุมัติ วันนี้/พรุ่งนี้');
  DB.raw.prepare("UPDATE requests SET starts_on = ?, ends_on = ? WHERE id = ?").run(addDays(today, 1), addDays(today, 1), tueRows[0].id);
  assert.equal(await rq.flagReminders(DB), 1, 'เตือนก่อนวันจริง'); assert.equal(await rq.flagReminders(DB), 0, 'เตือนครั้งเดียว');

  // --- คำสั่งไปราชการ
  const wed = addDays(nextMon, 2);
  deny(await call('POST', '/api/travel', { title: 'อบรม', starts_on: wed, ends_on: wed, people: [{ user_id: uid('T07') }] }, T.T03.cookie), 403);
  deny(await call('POST', '/api/travel', { title: 'อบรม', starts_on: wed, ends_on: wed, people: [{ user_id: uid('T07') }], expenses: { allowance: 'full', no_budget: true } }, T.T12.cookie), 400, 'ข้อ 5 ห้ามคู่ข้อ 1');
  r = ok(await call('POST', '/api/travel', { title: 'อบรมการสอนภาษาอังกฤษ (สมมติ)', place: 'จังหวัดอุบลราชธานี', starts_on: wed, ends_on: wed,
    people: [{ user_id: uid('T07'), duty: 'ผู้เข้าอบรม' }], expenses: { allowance: 'full', vehicle: 'public' } }, T.T12.cookie));
  const travelId = r.id; assert.match(r.order_no, /^1\/25\d\d$/);
  assert.equal(DB.raw.prepare('SELECT status FROM staff_attendance WHERE user_id = ? AND on_date = ?').get(uid('T07'), wed).status, 'official', 'วันไปราชการลงการมาปฏิบัติราชการ');
  r = ok(await call('GET', `/api/travel/${travelId}`, null, T.T07.cookie)); assert.equal(r.people[0].duty, 'ผู้เข้าอบรม'); assert.equal(r.signer.display_name, 'นายผู้อำนวย ทดสอบการ');
  deny(await call('GET', `/api/travel/${travelId}`, null, T.T03.cookie), 403, 'คนอื่นเปิดคำสั่งไม่ได้');
  r = ok(await call('GET', '/api/travel', null, T.T07.cookie)); assert.equal(r.rows.length, 1);
  r = ok(await call('GET', '/api/news', null, T.T07.cookie)); assert.ok(JSON.stringify(r).includes('คำสั่งไปราชการ'), 'ลง E-Office ให้รับทราบ');
  ok(await call('POST', `/api/travel/${travelId}/cancel`, null, T.T12.cookie));
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM staff_attendance WHERE request_id = ?').get(travelId).n, 0, 'ยกเลิกแล้วล้างวันไปราชการ');

  // --- ส่งขยะให้ร้านรับซื้อ
  r = ok(await call('POST', '/api/waste/handover', { receiver: 'ร้านรับซื้อของเก่า (สมมติ)', items: [{ code: 'PET', qty: 1 }] }, T.T11.cookie));
  deny(await call('POST', '/api/waste/handover', { receiver: 'x', items: [{ code: 'PET', qty: 1 }] }, T.T03.cookie), 403);

  // --- งานตามเวลา
  assert.equal(typeof (await pp.weeklyNudge(DB)), 'number');
  await pp.hrNightly(DB);
  delete env.FILES;
}

// ---------------------------------------------------------------- 24. หน้าจอรุ่น 0.6
section('24. วาดหน้าจอรุ่น 0.6 ทุกหน้าตามบทบาท');
{
  (await import(pathToFileURL(`${ROOT}/public/more.js`).href)).install(globalThis.__renderHelpers);
  globalThis.__renderHelpers.state.settings = ok(await call('GET', '/api/settings', null, admin));
  const as = globalThis.__renderAs;
  const sid = stuId['90001'];
  // ข้อมูลตัวอย่างให้หน้าจอมีของแสดง
  const wed = addDays(nextMon, 2), thu = addDays(nextMon, 3);
  const tr = ok(await call('POST', '/api/travel', { title: 'ประชุมเชิงปฏิบัติการ (สมมติ)', place: 'สพม.อำนาจเจริญ', starts_on: wed, ends_on: thu, people: [{ user_id: T.T07.id }, { user_id: T.T06.id, duty: 'วิทยากร' }], expenses: { allowance: '2of3', vehicle: 'school', driver: true }, thai_digits: true }, T.T12.cookie));
  ok(await call('POST', '/api/flag', { on_date: addDays(nextMon, 4), title: 'อ่านบทกลอนหน้าเสาธง' }, T.T06.cookie));
  ok(await call('POST', '/api/exit', { student_id: sid, out_at: '13:00', reason: 'ไปทำบัตรประชาชน (สมมติ)' }, stu));
  let o;
  for (const t of ['staff', 'summary', 'late', 'groups']) o = await as(T.T12.cookie, 'hr', 't=' + t);
  o = await as(T.T12.cookie, 'hr', 't=staff'); assert.ok(o.includes('ทำเนียบบุคลากร') && o.includes('แก้ไข'), 'งานบุคคลแก้ได้');
  o = await as(T.T12.cookie, 'hr', 't=summary'); assert.ok(o.includes('ลาป่วย') && o.includes('มาสาย'));
  o = await as(T.T02.cookie, 'hr', 't=staff'); assert.ok(!o.includes('data-a="edit"'), 'หัวหน้าสาระดูอย่างเดียว');
  o = await as(T.T12.cookie, 'hr', 't=groups'); assert.ok(o.includes('วันเวรกิจกรรมหน้าเสาธง'));
  o = await as(T.T03.cookie, 'exec'); assert.ok(o.includes('ปฏิทินผู้บริหาร') && o.includes('นายผู้อำนวย') && !o.includes('exSave'), 'ครูเห็น แก้ไม่ได้');
  o = await as(T.T12.cookie, 'exec'); assert.ok(o.includes('exSave'), 'ธุรการแก้ได้');
  for (const t of ['board', 'book', 'duty', 'queue']) await as(T.T09.cookie, 'flag', 't=' + t);
  o = await as(T.T09.cookie, 'flag', 't=queue'); assert.ok(o.includes('อ่านบทกลอนหน้าเสาธง') && o.includes('อนุมัติ'));
  o = await as(stu, 'flag'); assert.ok(o.includes('กิจกรรมหน้าเสาธง') && !o.includes('จองหน้าเสาธง'), 'นักเรียนดูอย่างเดียว');
  o = await as(T.T12.cookie, 'travel', 't=list'); assert.ok(o.includes('ประชุมเชิงปฏิบัติการ'));
  o = await as(T.T12.cookie, 'travel', 't=new'); assert.ok(o.includes('ไม่ผูกพันงบประมาณ'));
  o = await as(T.T07.cookie, 'travel', '', String(tr.id));
  assert.ok(o.includes('คำสั่งโรงเรียนอำนาจเจริญ2') && o.includes('วิทยากร') && o.includes('2 ใน 3 ส่วน') && o.includes('พนักงานขับรถ') && /ที่ [๐-๙]+\/[๐-๙]+/.test(o), 'คำสั่ง A4 เลขไทย');
  o = await as(T.T02.cookie, 'exit', 't=queue'); assert.ok(o.includes('ไปทำบัตรประชาชน'), 'ครูประจำชั้นเห็นคำขอ');
  o = await as(T.T13.cookie, 'exit', 't=gate');
  o = await as(stu, 'exit', 't=mine'); assert.ok(o.includes('ไปทำบัตรประชาชน'));
  o = await as(parentCookie, 'exit', 't=new'); assert.ok(o.includes('ส่งคำขอ'));
  o = await as(T.T05.cookie, 'dress'); assert.ok(o.includes('เช็คแต่งกาย') && o.includes('บันทึกแล้ววันนี้'));
  o = await as(T.T08.cookie, 'registrar', 't=list'); assert.ok(o.includes('90001'));
  o = await as(T.T08.cookie, 'registrar', 't=dmc'); o = await as(T.T08.cookie, 'registrar', 't=sum'); assert.ok(o.includes('มีข้อมูล DMC'));
  for (const t of ['notes', 'dmc', 'photo']) o = await as(T.T02.cookie, 'care', 't=' + t, String(sid));
  o = await as(T.T02.cookie, 'care', 't=dmc', String(sid)); assert.ok(o.includes('x-xxxx-xxxxx-0123'), 'ครูที่ปรึกษาเห็นเลขบัตรแบบปิด');
  o = await as(T.T02.cookie, 'care', 't=notes', String(sid)); assert.ok(o.includes('เยี่ยมบ้าน'));
  o = await as(stu, 'photo'); assert.ok(o.includes('รูปผ่านการตรวจแล้ว'));
  o = await as(stu, 'qr'); assert.ok(o.includes('<svg') && o.includes('90001'), 'บัตร QR');
  o = await as(T.T03.cookie, 'qr'); assert.ok(o.includes('เปิดกล้องสแกน'));
  o = await as(T.T09.cookie, 'council'); assert.ok(o.includes('วันจันทร์'));
  o = await as(stu, 'thanks'); assert.ok(o.includes('ขอบคุณ'));
  o = await as(T.T03.cookie, 'home'); assert.ok(o.includes('ปฏิทินผู้บริหาร') && o.includes('คำสั่งไปราชการ') && !o.includes('งานบุคคล'), 'เมนูครูทั่วไป');
  o = await as(T.T12.cookie, 'home'); assert.ok(o.includes('งานบุคคล'));
  o = await as(stu, 'home'); assert.ok(o.includes('บัตร QR') && o.includes('ขอบคุณครู') && o.includes('ขอออกนอกโรงเรียน'));
  o = await as(T.T02.cookie, 'student', '', String(sid)); assert.ok(o.includes('#/care/'), 'ลิงก์ดูแลช่วยเหลือจากหน้านักเรียน');
  // ชุมนุม: เช็คชื่อ ผลประเมิน
  const club = DB.raw.prepare('SELECT id, advisor_id FROM clubs ORDER BY id LIMIT 1').get();
  const adv = Object.values(T).find((x) => x.id === club.advisor_id).cookie;
  const mem = DB.raw.prepare('SELECT student_id FROM club_members WHERE club_id = ?').all(club.id);
  assert.ok(mem.length, 'ชุมนุมมีสมาชิกให้ทดสอบ');
  {
    deny(await call('POST', `/api/clubs/${club.id}/check`, { date: today, marks: mem.map((m) => ({ student_id: m.student_id, present: true })) }, T.T03.cookie === adv ? T.T04.cookie : T.T03.cookie), 403, 'ไม่ใช่ครูที่ปรึกษา');
    ok(await call('POST', `/api/clubs/${club.id}/check`, { date: today, topic: 'ฝึกซ้อม', marks: mem.map((m, i) => ({ student_id: m.student_id, present: i > 0 })) }, adv));
    let r = ok(await call('GET', `/api/clubs/${club.id}/roster`, null, adv)); assert.equal(r.sessions.length, 1); assert.equal(r.rows.find((x) => x.id === mem[0].student_id).pct, 0);
    ok(await call('POST', `/api/clubs/${club.id}/results`, { items: [{ student_id: mem[0].student_id, result: 'fail' }] }, adv));
    for (const t of ['roster', 'check', 'result']) o = await as(adv, 'club', 't=' + t, String(club.id));
    o = await as(adv, 'club', 't=roster', String(club.id)); assert.ok(o.includes('มผ') && o.includes('ฝึกซ้อม'));
    ok(await call('DELETE', `/api/clubs/${club.id}/sessions/${r.sessions[0].id}`, null, adv));
  }
}

// ---------------------------------------------------------------- ความเสถียร
section('ความเสถียร: ตรวจสุขภาพ ล้างข้อมูลหมดอายุ ลองอ่านซ้ำเมื่อฐานสะดุด');
{
  const h = ok(await call('GET', '/api/health'));
  assert.equal(h.ok, true); assert.equal(h.version, env.APP_VERSION); assert.ok(h.schema, 'มีรุ่นโครงฐานข้อมูล');
  assert.ok(!JSON.stringify(h).includes('อำนาจเจริญ'), 'health ไม่บอกชื่อโรงเรียน');
  // ล้างข้อมูลหมดอายุ: เซสชันหมดอายุหาย เซสชันที่ยังใช้ได้อยู่ต่อ
  const uid = DB.raw.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get().id;
  DB.raw.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('old-x', ?, datetime('now','-1 day'))").run(uid);
  DB.raw.prepare("INSERT INTO login_attempts (key, at) VALUES ('old@x', datetime('now','-3 days'))").run();
  DB.raw.prepare("INSERT INTO applied_ops (op_id, applied_at) VALUES ('old-op', datetime('now','-40 days'))").run();
  DB.raw.prepare("INSERT INTO error_log (route, message, at) VALUES ('/old', 'x', datetime('now','-100 days'))").run();
  const before = DB.raw.prepare("SELECT COUNT(*) n FROM sessions WHERE datetime(expires_at) > datetime('now')").get().n;
  const { cleanup } = await import(pathToFileURL(`${ROOT}/src/index.js`).href);
  await cleanup(DB);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM sessions WHERE token_hash = 'old-x'").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM sessions").get().n, before, 'เซสชันที่ยังใช้ได้ไม่ถูกลบ');
  assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM login_attempts WHERE key = 'old@x'").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM applied_ops WHERE op_id = 'old-op'").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM error_log WHERE route = '/old'").get().n, 0);
  ok(await call('GET', '/api/me', null, admin), 'ผู้ดูแลยังใช้งานต่อได้หลังล้าง');
  // ฐานสะดุดชั่วคราว: คำสั่งอ่านลองใหม่ คำสั่งเขียนไม่ลองซ้ำ
  const { retryRead } = await import(pathToFileURL(`${ROOT}/src/db.js`).href);
  let n = 0;
  const flaky = () => { n++; if (n < 3) throw new Error('D1_ERROR: Network connection lost.'); return 'ok'; };
  assert.equal(await retryRead('SELECT 1', flaky), 'ok'); assert.equal(n, 3);
  n = 0; await assert.rejects(retryRead('INSERT INTO x VALUES (1)', flaky)); assert.equal(n, 1, 'คำสั่งเขียนไม่ลองซ้ำ');
  n = 0; await assert.rejects(retryRead('SELECT 1', () => { n++; throw new Error('no such table: x'); })); assert.equal(n, 1, 'ข้อผิดพลาดถาวรไม่ลองซ้ำ');
  // งานตามเวลา: สำรองไม่ได้ผูก R2 ก็ยังล้างข้อมูลต่อ ไม่พัง
  DB.raw.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('old-y', ?, datetime('now','-1 day'))").run(uid);
  await worker.scheduled({}, env, ctx);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(DB.raw.prepare("SELECT COUNT(*) n FROM sessions WHERE token_hash = 'old-y'").get().n, 0, 'งานตามเวลาล้างเซสชันหมดอายุ');
  tick();
}

section('แจ้งเตือนรุ่นใหม่: เฉพาะผู้ดูแล ครั้งเดียวต่อรุ่น หายเมื่ออัปเดตแล้ว เว็บกลางล่มไม่กระทบงานอื่น');
{
  const oldFetch = globalThis.fetch, oldVer = env.APP_VERSION;
  let feed = async () => new Response(JSON.stringify({ latest: { version: '9.0.0', notes: 'แก้ <b>คะแนน</b>' } }));
  let asked = 0;
  globalThis.fetch = async (u, o) => (String(u).startsWith(env.RELEASES_URL) ? (asked++, feed()) : oldFetch(u, o));
  const night = async () => { let p; const q0 = counter.q; await worker.scheduled({}, env, { waitUntil: (x) => (p = x) }); await p; tick(); return counter.q - q0; };
  const notes = () => DB.raw.prepare("SELECT n.user_id, n.title, n.entity_id, n.read_at, (SELECT COUNT(*) FROM user_roles r WHERE r.user_id = n.user_id AND r.role_key = 'admin') AS adm FROM notifications n WHERE n.kind = 'update' ORDER BY n.id").all();
  const errs = () => DB.raw.prepare("SELECT COUNT(*) n FROM error_log WHERE route LIKE 'cron:%'").get().n;
  const admins = DB.raw.prepare("SELECT COUNT(DISTINCT u.id) n FROM users u JOIN user_roles r ON r.user_id = u.id WHERE r.role_key = 'admin' AND u.status = 'active'").get().n;
  const home = async (c) => ok(await call('GET', '/api/home', null, c));
  const as = globalThis.__renderAs;
  const e0 = errs();
  const base = (await home(admin)).badges.unread;
  const cost = await night();
  assert.equal(asked, 1);
  assert.equal(notes().length, admins, 'ผู้ดูแลทุกคนได้คนละครั้ง'); assert.ok(admins >= 1 && notes().every((n) => n.adm === 1 && n.title === 'มีรุ่นใหม่ 9.0.0'), 'เฉพาะผู้ดูแล');
  await night(); assert.equal(notes().length, admins, 'รุ่นเดิมไม่แจ้งซ้ำ');
  let h = await home(admin); assert.equal(h.update.version, '9.0.0'); assert.equal(h.badges.unread, base + 1);
  for (const c of [T.T03.cookie, stu, parentCookie]) assert.equal((await home(c)).update, undefined, 'ครู นักเรียน ผู้ปกครองไม่เห็น');
  let o = await as(admin, 'home'); assert.ok(o.includes('มีรุ่นใหม่ 9.0.0') && o.includes('ดูและอัปเดต') && o.includes('&#60;b&#62;'), 'การ์ดหน้าแรก และข้อความจากเว็บกลางไม่กลายเป็น HTML');
  assert.ok(!(await as(T.T03.cookie, 'home')).includes('มีรุ่นใหม่'));
  o = await as(admin, 'news', 't=noti'); assert.ok(o.includes('มีรุ่นใหม่ 9.0.0') && o.includes('#/admin?t=health'), 'แจ้งเตือนกดไปหน้าอัปเดต');
  // เว็บกลางล่มหรือส่งข้อมูลเพี้ยน: งานคืนไม่พัง ของเดิมไม่หาย
  for (const bad of [async () => { throw new Error('down'); }, async () => new Response('x', { status: 500 }), async () => new Response('<html>'), async () => new Response('{}')]) { feed = bad; await night(); }
  assert.equal(notes().filter((n) => !n.read_at).length, admins); assert.equal(errs(), e0, 'ไม่มีข้อผิดพลาดจากงานคืน');
  // มีรุ่นถัดไปก่อนอัปเดต: แจ้งรุ่นใหม่ ของเก่าถือว่าอ่านแล้ว
  feed = async () => new Response(JSON.stringify({ latest: { version: '9.0.1' } }));
  await night(); assert.deepEqual(notes().filter((n) => !n.read_at).map((n) => n.entity_id), Array(admins).fill('9.0.1'));
  // อัปเดตแล้ว: หายทันทีที่เปิดหน้าแรก
  env.APP_VERSION = '9.0.1';
  h = await home(admin); assert.equal(h.update, undefined); assert.equal(h.badges.unread, base, 'เลขแจ้งเตือนลดทันที');
  assert.ok(!(await as(admin, 'home')).includes('มีรุ่นใหม่'));
  await night(); assert.equal(notes().length, admins * 2);
  env.APP_VERSION = oldVer; globalThis.fetch = oldFetch;
  DB.raw.prepare("DELETE FROM settings WHERE key = 'meta.release_cache'").run();
  console.log('  คำสั่งฐานข้อมูลของงานคืนทั้งหมด:', cost);
}

// ---------------------------------------------------------------- สรุป
const audit = DB.raw.prepare('SELECT COUNT(*) n FROM audit_log').get().n;
const tables = Object.fromEntries(['students', 'users', 'timetable_entries', 'attendance_marks', 'good_logs', 'gate_logs', 'requests', 'substitutions', 'discipline_cases', 'clubs', 'news', 'notifications', 'waste_tx', 'inbound_events', 'staff_attendance', 'courses', 'scores', 'course_results'].map((t) => [t, DB.raw.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]));
console.log('โรงเรียนอำนาจเจริญ2: ผ่านทุกระบบ');
for (const s of results) console.log(`  ✓ ${s.name} (${s.checks} คำขอ)`);
console.log('  ข้อมูลในฐาน:', JSON.stringify(tables));
console.log('  บันทึกการแก้ไข (audit):', audit, ' คำสั่งฐานข้อมูลรวม:', counter.q);

if (DUMP) {
  // ส่งออกข้อมูลสมมติเป็น SQL สำหรับใส่ใน D1 ทดสอบ (ไม่รวมเซสชันและลิงก์เชิญ · รหัสผ่านเก็บเป็นค่าแฮชของบัญชีทดสอบเท่านั้น)
  const SKIP = new Set(['d1_migrations', 'sqlite_sequence', 'sessions', 'login_attempts', 'invites', 'applied_ops', 'error_log', '_cf_KV']);
  const q = (v) => (v === null ? 'NULL' : typeof v === 'number' || typeof v === 'bigint' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
  const tablesAll = DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY rowid").all().map((t) => t.name).filter((t) => !SKIP.has(t));
  const out = ['PRAGMA defer_foreign_keys = true;'];
  for (const t of tablesAll) {
    const rows = DB.raw.prepare(`SELECT * FROM "${t}"`).all();
    if (!rows.length) continue;
    out.push(`DELETE FROM "${t}";`);
    const cols = Object.keys(rows[0]);
    for (const r of rows) out.push(`INSERT INTO "${t}" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map((c) => q(r[c])).join(',')});`);
  }
  writeFileSync(DUMP, out.join('\n') + '\n');
  console.log('  ส่งออก SQL:', DUMP, out.length, 'คำสั่ง');
}
