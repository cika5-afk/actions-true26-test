// ทดสอบระบบรวม v0.2: บทบาท ตารางสอน ความดี สาย/กักแถว นักเรียน ผู้ปกครอง ผู้บริหาร
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeD1 } from './d1shim.mjs';

const ROOT = resolve(process.argv[2] || '.');
const worker = (await import(pathToFileURL(`${ROOT}/src/index.js`).href)).default;
const DB = makeD1(`${ROOT}/migrations`);
const env = { DB, ASSETS: { fetch: async () => new Response('asset') }, APP_VERSION: '0.2.0', RELEASES_URL: 'https://x/releases.json', HUB_URL: 'https://x', SETUP_CODE: 'CODE-1234', APP_SECRET: 'y'.repeat(40) };
globalThis.fetch = async () => new Response('{}');
const ctx = { waitUntil: (p) => p };
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

async function call(method, path, body, cookie) {
  const headers = { 'content-type': 'application/json', 'x-at26': '1' };
  if (cookie) headers.cookie = cookie;
  const res = await worker.fetch(new Request('https://s.example' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, ctx);
  const sc = res.headers.get('set-cookie');
  const t = await res.text();
  let data; try { data = JSON.parse(t); } catch { data = t; }
  return { status: res.status, data, cookie: sc ? sc.split(';')[0] : null };
}
const ok = (r, msg) => assert.equal(r.status, 200, (msg || '') + ' ' + JSON.stringify(r.data));

// ตั้งโรงเรียน
let r = await call('POST', '/api/setup/claim', { setup_code: 'CODE-1234', display_name: 'ผู้ดูแล', email: 'admin@s.th', password: 'adminpassword1' });
ok(r); const admin = r.cookie;
ok(await call('PUT', '/api/admin/grades', { stages: ['lower_secondary'] }, admin));
r = await call('PUT', '/api/admin/terms', { year_be: 2569, term_no: 2, starts_on: addDays(today, -40), ends_on: addDays(today, 60), is_current: true, periods: 7, rules_template: 'secondary', holidays: [] }, admin);
ok(r); const termId = r.data.term_id;
ok(await call('PUT', '/api/admin/classrooms', { term_id: termId, rooms: [{ grade_code: 'M2', count: 2 }] }, admin));
ok(await call('POST', '/api/admin/import/students', { term_id: termId, rows: [
  { student_code: '40534', prefix: 'เด็กชาย', first_name: 'ภูมิ', last_name: 'ใจดี', gender: 'ชาย', class: 'ม.2/1', number: 1 },
  { student_code: '40535', prefix: 'เด็กหญิง', first_name: 'ฟ้า', last_name: 'ใสสะอาด', gender: 'หญิง', class: 'ม.2/1', number: 2 },
  { student_code: '40601', prefix: 'เด็กชาย', first_name: 'นนท์', last_name: 'มีสุข', gender: 'ชาย', class: 'ม.2/2', number: 1 },
] }, admin));

// บุคลากรพร้อมรหัสครู
r = await call('POST', '/api/admin/import/staff', { rows: [
  { display_name: 'นางสุภัสสรา อินทร์งาม', email: 't26@s.th', staff_code: 'D026', homeroom: 'ม.2/1', subject_group: 'สุขศึกษาและพลศึกษา', phone: '0800000026' },
  { display_name: 'นายวิทยา ตัวอย่างดี', email: 'dir@s.th', staff_code: 'D901', roles: ['director', 'teacher'] },
  { display_name: 'นายประตู ใจดี', email: 'gate@s.th', staff_code: 'D050', roles: ['teacher', 'gate'] },
] }, admin);
ok(r);
const accept = async (i, pw) => { const tok = r.data.results[i].invite_url.split('#/invite/')[1]; const a = await call('POST', '/api/auth/accept-invite', { token: tok, password: pw }); ok(a); return a.cookie; };
const results = r.data.results;
await accept(0, 'teacherpass26'); await accept(1, 'directorpass1'); await accept(2, 'gatepass12345');
// เข้าระบบด้วยรหัสครู
r = await call('POST', '/api/auth/login', { login: 'd026', password: 'teacherpass26' }); ok(r, 'login by staff code'); const teacher = r.cookie;
r = await call('POST', '/api/auth/login', { login: 'D901', password: 'directorpass1' }); ok(r); const director = r.cookie;
r = await call('POST', '/api/auth/login', { login: 'D050', password: 'gatepass12345' }); ok(r); const gate = r.cookie;
assert.ok(results.every((x) => !x.warning), JSON.stringify(results));

// หน้าแรกครู
const rooms = (await call('GET', '/api/classrooms', null, teacher)).data.classrooms;
const c1 = rooms.find((c) => c.label === 'ม.2/1'), c2 = rooms.find((c) => c.label === 'ม.2/2');
r = await call('GET', '/api/home', null, teacher); ok(r);
assert.equal(r.data.homerooms[0].label, 'ม.2/1'); assert.equal(r.data.profile.staff_code, 'D026');

// ตารางสอน
const wd = ((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
const dayName = ['', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'][wd];
const tt = [
  { teacher: 'D026', day: dayName, slot: 1, classroom: 'ม.2/1', code: 'พ22102', name: 'สุขศึกษา' },
  { teacher: 't26@s.th', day: dayName, slot: 3, classroom: 'ม.2/2', code: 'พ22104', name: 'พลศึกษา' },
  { teacher: 'นายวิทยา ตัวอย่างดี', day: 'จันทร์', slot: 2, classroom: 'ม.2/1', code: 'ค22102', name: 'คณิตศาสตร์' },
];
r = await call('POST', '/api/admin/import/timetable', { rows: [...tt, { teacher: 'X999', day: 'จันทร์', slot: 1, classroom: 'ม.2/1', code: 'a' }], dry_run: true }, admin);
assert.equal(r.data.ok, false); assert.match(r.data.errors[0].error, /ไม่พบครู/);
r = await call('POST', '/api/admin/import/timetable', { rows: tt, replace: true }, teacher);
assert.equal(r.status, 403, 'ครูทั่วไปนำเข้าตารางไม่ได้');
r = await call('POST', '/api/admin/import/timetable', { rows: tt, replace: true }, admin); ok(r); assert.equal(r.data.imported, 3);
r = await call('GET', '/api/home', null, teacher);
assert.deepEqual(r.data.today_periods.map((p) => p.slot), [1, 3]);
r = await call('GET', '/api/timetable?teacher_id=me', null, teacher); ok(r); assert.equal(r.data.entries.length, 2);
r = await call('GET', `/api/timetable?classroom_id=${c1.id}`, null, teacher); assert.equal(r.data.entries.length, 2);

// ความดี
const items = (await call('GET', '/api/good/items', null, teacher)).data.items;
const pItem = items.find((i) => i.kind === 'P' && !i.needs_approval), big = items.find((i) => i.needs_approval && i.kind === 'P'), nItem = items.find((i) => i.kind === 'N' && !i.needs_approval);
const roster = (await call('GET', `/api/roster?classroom_id=${c1.id}`, null, teacher)).data;
const [s1, s2] = roster.students; assert.equal(roster.mine, true);
r = await call('POST', '/api/good/give', { student_ids: [s1.id, s2.id], item_id: pItem.id, op_id: 'good-op-0001' }, teacher); ok(r); assert.equal(r.data.status, 'ok');
r = await call('POST', '/api/good/give', { student_ids: [s1.id, s2.id], item_id: pItem.id, op_id: 'good-op-0001' }, teacher); assert.equal(r.data.duplicate, true, 'ส่งซ้ำไม่ซ้อน');
r = await call('POST', '/api/good/give', { student_ids: [s1.id], item_id: nItem.id }, teacher); assert.equal(r.status, 400, 'หักต้องมีเหตุผล');
ok(await call('POST', '/api/good/give', { student_ids: [s1.id], item_id: nItem.id, note: 'ใช้โทรศัพท์คาบ 2' }, teacher));
r = await call('POST', '/api/good/give', { student_ids: [s1.id], item_id: big.id, note: 'แข่งคณิต' }, teacher); assert.equal(r.data.status, 'pending');
r = await call('GET', '/api/good/pending', null, teacher); assert.equal(r.status, 403);
r = await call('GET', '/api/good/pending', null, director); assert.equal(r.data.rows.length, 1);
ok(await call('POST', '/api/good/review', { ids: [r.data.rows[0].id], approve: true }, director));

// สาย/กักแถว
r = await call('GET', '/api/gate/lookup?q=405', null, teacher); assert.equal(r.status, 403, 'ครูทั่วไปไม่มีสิทธิ์ประตู');
r = await call('GET', '/api/gate/lookup?q=4053', null, gate); assert.equal(r.data.rows.length, 2);
ok(await call('POST', '/api/gate/mark', { student_id: s1.id, kind: 'late' }, gate));
r = await call('POST', '/api/gate/mark', { student_id: s1.id, kind: 'late' }, gate); assert.equal(r.data.duplicate, true);
r = await call('GET', `/api/attendance/sheet?classroom_id=${c1.id}&date=${today}&slot=0`, null, teacher);
assert.equal(r.data.marks.find((m) => m.student_id === s1.id).code, 3, 'ประตูบันทึกสายในเข้าแถว');
r = await call('GET', '/api/gate/today', null, teacher); assert.equal(r.data.rows.length, 1);

// ห้องประจำชั้น: บัญชีนักเรียน + ลิงก์ผู้ปกครอง
r = await call('POST', '/api/student-logins', { classroom_id: c2.id }, teacher); assert.equal(r.status, 403, 'ไม่ใช่ห้องตัวเอง');
r = await call('POST', '/api/student-logins', { classroom_id: c1.id }, teacher); ok(r); assert.equal(r.data.created.length, 2);
const pw = r.data.created[0].password;
r = await call('POST', '/api/auth/login', { login: '40534', password: pw }); ok(r, 'student login'); const student = r.cookie;
r = await call('GET', '/api/home', null, student); assert.equal(r.status, 403, 'รหัสเริ่มต้นต้องเปลี่ยนก่อน'); assert.equal(r.data.code, 'must_change');
r = await call('POST', '/api/auth/password', { current: pw, password: pw }, student); assert.equal(r.status, 400, 'ห้ามใช้รหัสเดิม');
ok(await call('POST', '/api/auth/password', { current: pw, password: 'firstchangepw' }, student));
r = await call('GET', '/api/home', null, student); ok(r);
assert.equal(r.data.children[0].student_code, '40534'); assert.equal(r.data.children[0].good_net, pItem.points + nItem.points + big.points);
r = await call('GET', `/api/students/${s1.id}/summary`, null, student); ok(r); assert.equal(r.data.gate.late, 1); assert.equal(r.data.attendance.lineup.late, 1);
r = await call('GET', `/api/students/${s2.id}/summary`, null, student); assert.equal(r.status, 403, 'นักเรียนดูของคนอื่นไม่ได้');
r = await call('GET', `/api/timetable?classroom_id=${c1.id}`, null, student); ok(r);
r = await call('GET', `/api/timetable?classroom_id=${c2.id}`, null, student); assert.equal(r.status, 403);
ok(await call('POST', '/api/auth/password', { current: 'firstchangepw', password: 'newstudentpw' }, student));

r = await call('POST', `/api/students/${s1.id}/guardian-invite`, null, teacher); ok(r);
let gtok = r.data.invite_url.split('#/invite/')[1];
r = await call('POST', '/api/auth/accept-invite', { token: gtok, password: 'parentpass12', phone: '12' }); assert.equal(r.status, 400);
r = await call('POST', '/api/auth/accept-invite', { token: gtok, password: 'parentpass12', phone: '081-234-5678' }); ok(r);
r = await call('POST', '/api/auth/login', { login: '0812345678', password: 'parentpass12' }); ok(r, 'parent login'); let parent = r.cookie;
// ลูกคนที่สอง ผูกกับเบอร์เดิม
r = await call('POST', `/api/students/${s2.id}/guardian-invite`, null, teacher); gtok = r.data.invite_url.split('#/invite/')[1];
r = await call('POST', '/api/auth/accept-invite', { token: gtok, password: 'wrongpassword1', phone: '0812345678' }); assert.equal(r.status, 409);
r = await call('POST', '/api/auth/accept-invite', { token: gtok, password: 'parentpass12', phone: '0812345678' }); ok(r); assert.equal(r.data.merged, true);
r = await call('GET', '/api/home', null, parent); assert.equal(r.data.children.length, 2, 'ผู้ปกครองเห็นลูก 2 คน');
r = await call('GET', `/api/students/${s2.id}/summary`, null, parent); ok(r);
const s3 = (await call('GET', `/api/roster?classroom_id=${c2.id}`, null, teacher)).data.students[0];
r = await call('GET', `/api/students/${s3.id}/summary`, null, parent); assert.equal(r.status, 403);
r = await call('GET', '/api/roster?classroom_id=' + c1.id, null, parent); assert.equal(r.status, 403);

// ผู้บริหาร
r = await call('GET', '/api/dashboard', null, teacher); assert.equal(r.status, 403);
r = await call('GET', '/api/dashboard', null, director); ok(r);
assert.equal(r.data.gate.late, 1); assert.equal(r.data.by_grade[0].students, 3);


// ธนาคารความดีแบบใหม่: กระดาน/ค้นหาทุกห้อง/ประวัติ
r = await call('GET', `/api/good/board?q=${encodeURIComponent('405')}`, null, teacher); ok(r); assert.ok(r.data.students.length >= 1, 'ค้นหาทุกห้อง');
r = await call('GET', `/api/good/history?from=2000-01-01&to=2100-01-01`, null, teacher); ok(r); assert.ok(r.data.rows.length >= 1);

// หน้าเช็คกักแถว/มาสายแบบใหม่: บันทึกทั้งชุด · ก ไม่เขียนทับ ส · ลบแจ้งผิด
r = await call('GET', '/api/gate/init', null, gate); ok(r); assert.ok(r.data.students.length >= 3);
r = await call('POST', '/api/gate/save', { items: [{ student_id: s2.id, mark: 'ก' }, { student_id: s1.id, mark: 'ก' }] }, gate); ok(r);
assert.equal(r.data.saved, 1, 'คนที่เป็น ส แล้วไม่ถูกเขียนทับเป็น ก'); assert.deepEqual(r.data.skipped, [s1.id]);
r = await call('GET', '/api/gate/day', null, gate); assert.equal(r.data.map[s2.id], 'ก'); assert.equal(r.data.map[s1.id], 'ส');
ok(await call('POST', '/api/gate/save', { items: [{ student_id: s2.id, mark: 'ส' }] }, gate));
r = await call('GET', '/api/gate/day', null, gate); assert.equal(r.data.map[s2.id], 'ส', 'ก → ส ได้');
ok(await call('POST', '/api/gate/save', { items: [{ student_id: s2.id, mark: '' }] }, gate));
r = await call('GET', '/api/gate/day', null, gate); assert.equal(r.data.map[s2.id], undefined, 'ลบแจ้งผิดได้');
r = await call('GET', '/api/gate/summary', null, director); ok(r);

// สรุปเช็คชื่อแบบแดชบอร์ดเดิม
r = await call('GET', '/api/stats/overview', null, teacher); ok(r); assert.ok(r.data.rooms.length >= 1 && r.data.slots.length >= 1);
r = await call('GET', '/api/stats/students', null, director); ok(r); assert.ok(r.data.rows.length >= 3);
r = await call('GET', '/api/stats/range', null, teacher); ok(r); assert.ok(r.data.students.length >= 3);
r = await call('GET', `/api/stats/week?classroom_id=${r.data.students[0].cid}`, null, teacher); ok(r);
r = await call('GET', '/api/stats/teachers', null, teacher); assert.equal(r.status, 403, 'สถิติครูเฉพาะผู้บริหาร');
r = await call('GET', '/api/stats/teachers', null, director); ok(r);
r = await call('GET', '/api/stats/ms', null, teacher); ok(r);
r = await call('GET', '/api/stats/mine', null, teacher); ok(r); assert.ok(Array.isArray(r.data.homerooms));

const n = DB.raw.prepare('SELECT COUNT(*) n FROM audit_log').get().n;
console.log('ระบบรวมผ่านทุกข้อ  audit rows:', n);
