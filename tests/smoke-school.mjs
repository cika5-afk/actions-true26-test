// ทดสอบเส้นทางหลักของ ActionsTrue26 แบบครบวงจรในเครื่อง
import assert from 'node:assert/strict';
import { makeD1, counter } from './d1shim.mjs';

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = resolve(process.argv[2] || '.');
const worker = (await import(pathToFileURL(`${ROOT}/src/index.js`).href)).default;
const DB = makeD1(`${ROOT}/migrations`);
const env = {
  DB,
  ASSETS: { fetch: async () => new Response('asset') },
  APP_VERSION: '0.1.0',
  RELEASES_URL: 'https://actions.samadio.com/releases.json',
  HUB_URL: 'https://actions.samadio.com',
  SETUP_CODE: 'TEST-CODE-1234',
  APP_SECRET: 'x'.repeat(40),
};
const hubCalls = [];
globalThis.fetch = async (url, init) => {
  hubCalls.push(String(url));
  if (String(url).endsWith('releases.json')) return new Response(JSON.stringify({ latest: { version: '0.2.0', notes: 'ทดสอบ' } }));
  return new Response('{}');
};
const ctx = { waitUntil: (p) => p };
const BASE = 'https://school.example';

async function call(method, path, body, cookie, csrf = true) {
  const headers = { 'content-type': 'application/json' };
  if (csrf) headers['x-at26'] = '1';
  if (cookie) headers.cookie = cookie;
  const res = await worker.fetch(new Request(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' }), env, ctx);
  const setCookie = res.headers.get('set-cookie');
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, cookie: setCookie ? setCookie.split(';')[0] : null, location: res.headers.get('location') };
}

let r = await call('GET', '/api/setup/status');
assert.equal(r.data.claimed, false);
assert.equal(r.data.secrets_ok, true);

r = await call('POST', '/api/setup/claim', { setup_code: 'TEST-CODE-1234' }, null, false);
assert.equal(r.status, 403, 'ต้องกัน CSRF');
r = await call('POST', '/api/setup/claim', { setup_code: 'WRONG', display_name: 'a', email: 'a@x.th', password: 'longpassword1' });
assert.equal(r.status, 403);
r = await call('POST', '/api/setup/claim', { setup_code: 'TEST-CODE-1234', display_name: 'ผู้ดูแล', email: 'admin@school.th', password: 'short' });
assert.equal(r.status, 400, 'รหัสผ่านสั้นต้องถูกปฏิเสธ');
r = await call('POST', '/api/setup/claim', { setup_code: 'TEST-CODE-1234', display_name: 'ผู้ดูแล', email: 'admin@school.th', password: 'longpassword1' });
assert.equal(r.status, 200, JSON.stringify(r.data));
const admin = r.cookie;
assert.ok(hubCalls.some((u) => u.endsWith('/api/installs')), 'ต้องแจ้ง actions.samadio.com');
r = await call('POST', '/api/setup/claim', { setup_code: 'TEST-CODE-1234', display_name: 'x', email: 'b@x.th', password: 'longpassword1' });
assert.equal(r.status, 409, 'ยึดซ้ำไม่ได้');

r = await call('PUT', '/api/admin/settings', { school: { name: 'โรงเรียนทดสอบ', code: '1037000000' }, auth_google: { client_id: 'cid', client_secret: 'sec', hd: 'school.th' } }, admin);
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.settings.login.google, true);
const enc = DB.raw.prepare("SELECT value FROM settings WHERE key='auth.google'").get().value;
assert.ok(!enc.includes('"sec"'), 'secret ต้องถูกเข้ารหัส');
const auditRow = DB.raw.prepare("SELECT after FROM audit_log WHERE entity_id='auth.google'").get().after;
assert.ok(auditRow.includes('***'), 'audit ต้องไม่มีค่าลับ');

r = await call('PUT', '/api/admin/grades', { stages: ['lower_secondary', 'upper_secondary'] }, admin);
assert.equal(r.data.length, 6);

r = await call('PUT', '/api/admin/terms', { year_be: 2570, term_no: 1, starts_on: '2027-05-17', ends_on: '2027-10-08', is_current: true, periods: 8, rules_template: 'secondary', holidays: [{ on_date: '2027-07-28', label: 'วันเฉลิมพระชนมพรรษา' }] }, admin);
assert.equal(r.status, 200, JSON.stringify(r.data));
const termId = r.data.term_id;
r = await call('GET', '/api/admin/terms', null, admin);
assert.equal(r.data[0].slots.length, 9);
assert.equal(r.data[0].holidays.length, 1);

r = await call('PUT', '/api/admin/classrooms', { term_id: termId, rooms: [{ grade_code: 'M4', count: 2 }] }, admin);
assert.deepEqual(r.data.map((c) => c.label), ['ม.4/1', 'ม.4/2']);

const rows = [
  { student_code: '10001', prefix: 'นาย', first_name: 'ก', last_name: 'หนึ่ง', gender: 'ชาย', class: 'ม.4/1', number: 1 },
  { student_code: '10002', prefix: 'นางสาว', first_name: 'ข', last_name: 'สอง', gender: 'หญิง', class: 'ม.4/1', number: 2 },
  { student_code: '10003', prefix: 'นาย', first_name: 'ค', last_name: 'สาม', gender: 'M', class: 'ม. 4/2', number: 1 },
];
r = await call('POST', '/api/admin/import/students', { term_id: termId, rows: [...rows, { student_code: '10001', first_name: 'x', last_name: 'y', class: 'ม.9/9' }] }, admin);
assert.equal(r.data.ok, false);
assert.equal(r.data.errors.length, 1);
r = await call('POST', '/api/admin/import/students', { term_id: termId, rows, dry_run: true }, admin);
assert.equal(r.data.valid, 3);
r = await call('POST', '/api/admin/import/students', { term_id: termId, rows }, admin);
assert.equal(r.data.imported, 3);

r = await call('POST', '/api/admin/import/staff', { rows: [{ display_name: 'ครูเอ', email: 'teacher.a@school.th', homeroom: 'ม.4/1' }] }, admin);
const inviteUrl = r.data.results[0].invite_url;
assert.ok(inviteUrl && inviteUrl.includes('#/invite/'));
const token = inviteUrl.split('#/invite/')[1];
r = await call('POST', '/api/auth/accept-invite', { token, password: 'teacherpass1' });
assert.equal(r.status, 200);
const teacher = r.cookie;
r = await call('POST', '/api/auth/accept-invite', { token, password: 'teacherpass1' });
assert.equal(r.status, 410, 'ลิงก์เชิญใช้ซ้ำไม่ได้');

r = await call('GET', '/api/me', null, teacher);
assert.equal(r.data.homerooms[0].label, 'ม.4/1');
r = await call('GET', '/api/classrooms', null, teacher);
const [c1, c2] = r.data.classrooms;
assert.equal(c1.mine, true);

r = await call('GET', `/api/attendance/sheet?classroom_id=${c1.id}&date=2027-05-17&slot=0`, null, teacher);
assert.equal(r.data.can_mark, true);
assert.equal(r.data.students.length, 2);
r = await call('GET', `/api/attendance/sheet?classroom_id=${c2.id}&date=2027-05-17&slot=0`, null, teacher);
assert.equal(r.data.can_mark, false, 'ไม่ใช่ห้องประจำชั้น เช็กเข้าแถวไม่ได้');
r = await call('GET', `/api/attendance/sheet?classroom_id=${c2.id}&date=2027-05-17&slot=3`, null, teacher);
assert.equal(r.data.can_mark, true, 'คาบเรียนครูเช็กได้');
const s1 = (await call('GET', `/api/attendance/sheet?classroom_id=${c1.id}&date=2027-05-17&slot=0`, null, teacher)).data.students;

const ops = [
  { op_id: 'op-aaaaaaaa-1', classroom_id: c1.id, date: '2027-05-17', slot: 0, student_id: s1[0].id, code: 1 },
  { op_id: 'op-aaaaaaaa-2', classroom_id: c1.id, date: '2027-05-17', slot: 0, student_id: s1[1].id, code: 3 },
  { op_id: 'op-aaaaaaaa-3', classroom_id: c2.id, date: '2027-05-17', slot: 0, student_id: s1[1].id, code: 1 },
  { op_id: 'op-aaaaaaaa-4', classroom_id: c1.id, date: '2027-05-17', slot: 0, student_id: s1[0].id, code: 7 },
];
r = await call('POST', '/api/attendance/ops', { ops }, teacher);
assert.deepEqual(r.data.results.map((x) => x.status), ['ok', 'ok', 'error', 'error'], JSON.stringify(r.data));
r = await call('POST', '/api/attendance/ops', { ops: ops.slice(0, 2) }, teacher);
assert.deepEqual(r.data.results.map((x) => x.status), ['duplicate', 'duplicate'], 'ส่งซ้ำต้องไม่ซ้อน');
r = await call('POST', '/api/attendance/ops', { ops: [{ ...ops[0], op_id: 'op-aaaaaaaa-5', code: 2 }] }, teacher);
assert.equal(r.data.results[0].status, 'ok');
r = await call('GET', `/api/attendance/sheet?classroom_id=${c1.id}&date=2027-05-17&slot=0`, null, teacher);
assert.equal(r.data.marks.find((m) => m.student_id === s1[0].id).code, 2, 'แก้สถานะได้');
// ส่งทั้งห้องครั้งเดียว: จำนวนคำสั่งฐานข้อมูลต้องคงที่ ไม่โตตามจำนวนคน (กันเพดาน CPU/คำสั่งของ Workers ฟรี)
{
  const many = [];
  for (let i = 0; i < 40; i++) many.push({ op_id: `op-bulk-${String(i).padStart(4, '0')}`, classroom_id: c1.id, date: '2027-05-18', slot: 0, student_id: s1[i % 2].id, code: 1 + (i % 3) });
  const q0 = counter.q;
  r = await call('POST', '/api/attendance/ops', { ops: many }, teacher);
  const used = counter.q - q0;
  assert.ok(r.data.results.every((x) => x.status === 'ok'), JSON.stringify(r.data.results.slice(0, 2)));
  assert.ok(used < 25, `ใช้คำสั่งฐานข้อมูล ${used} ครั้ง (ควรคงที่)`);
}

r = await call('GET', '/api/reports/daily?date=2027-05-17&slot=0', null, admin);
const row = r.data.rows.find((x) => x.id === c1.id);
assert.equal(row.total, 2); assert.equal(row.absent, 1); assert.equal(row.late, 1);
r = await call('GET', '/api/reports/daily?date=2027-05-17&slot=0', null, teacher);
assert.equal(r.data.rows.length, 1, 'ครูเห็นเฉพาะห้องตัวเอง');

r = await call('GET', '/api/admin/health', null, teacher);
assert.equal(r.status, 403);
r = await call('GET', '/api/admin/health', null, admin);
assert.equal(r.data.update_available, true);
assert.match(r.data.schema, /^\d{4}_.*\.sql$/);

r = await call('POST', '/api/auth/login', { email: 'teacher.a@school.th', password: 'wrong-password' });
assert.equal(r.status, 401);
r = await call('POST', '/api/auth/login', { email: 'TEACHER.A@school.th', password: 'teacherpass1' });
assert.equal(r.status, 200);
r = await call('POST', '/api/auth/logout', null, teacher);
r = await call('GET', '/api/me', null, teacher);
assert.equal(r.status, 401, 'ออกจากระบบแล้วต้องใช้ไม่ได้');

r = await call('GET', '/api/auth/google/start');
assert.ok(r.location.startsWith('https://accounts.google.com/'), r.location);
assert.ok(r.location.includes('hd=school.th'));

r = await call('GET', '/api/nope');
assert.equal(r.status, 404);
r = await call('GET', '/index.html');
assert.equal(r.data, 'asset');

const audits = DB.raw.prepare('SELECT COUNT(*) n FROM audit_log').get().n;
console.log('ผ่านทุกข้อ  audit rows:', audits);
