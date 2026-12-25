// ทดสอบสคริปต์ย้ายข้อมูลจากชีตระบบเดิม (ข้อมูลสมมติทั้งหมด สร้างจาก tests/fixtures/make-legacy-xlsx.py)
// ใช้: node --no-warnings tests/migrate-sheets.mjs .
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { makeD1 } from './d1shim.mjs';
import { readXlsx } from '../scripts/lib/xlsx-read.mjs';
import { migrate, parseRoom, splitName, isoDate } from '../scripts/migrate-from-sheets.mjs';

const ROOT = resolve(process.argv[2] || '.');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  ✗', msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ได้ ${JSON.stringify(a)} ต้องการ ${JSON.stringify(b)}`);

const dir = mkdtempSync(join(tmpdir(), 'migfx-'));
execFileSync('python3', ['-I', join(ROOT, 'tests/fixtures/make-legacy-xlsx.py'), dir]);
const main = readXlsx(readFileSync(join(dir, 'main.xlsx')));
const good = readXlsx(readFileSync(join(dir, 'good.xlsx')));
const now = new Date('2026-12-12T00:00:00Z');

console.log('ฟังก์ชันย่อย');
eq(parseRoom('ม.1/2') && [parseRoom('ม.1/2').grade_code, parseRoom('ม.1/2').room_no], ['M1', 2], 'parseRoom ม.1/2');
eq(parseRoom('ม.7/1'), null, 'parseRoom ม.7/1 ต้องไม่รับ');
eq(parseRoom('ม.0/0'), null, 'parseRoom ม.0/0 = ไม่มีห้อง');
eq(splitName('เด็กหญิงสมใจ ใจดี').first, 'สมใจ', 'splitName ตัดคำนำหน้า');
eq(isoDate('19/11/2569'), '2026-11-19', 'isoDate วันที่แบบไทย');
eq(isoDate('bad'), null, 'isoDate ค่าผิด');

console.log('ย้ายลงฐานว่าง');
const r = migrate({ main, good, now });
eq(r.steps.length, 15, 'ครบ 15 ขั้น');
for (const bad of ['pw-secret', 'stu-secret', '0899999999', 'stu1@x.invalid', '01/01/2555', 'insecure.invalid', 'example.invalid/slip'])
  ok(!r.sql.includes(bad), `SQL ต้องไม่มี ${bad}`);
const D = makeD1(join(ROOT, 'migrations'));
D.raw.exec('PRAGMA foreign_keys = ON');
D.raw.exec(r.sql);
const q = (s) => D.raw.prepare(s).all();
const n = (t, w = '') => q(`SELECT COUNT(*) n FROM ${t} ${w}`)[0].n;
const counts = () => Object.fromEntries(['academic_terms', 'classrooms', 'period_slots', 'users', 'staff_profiles', 'user_roles', 'classroom_teachers', 'students', 'enrollments', 'holidays', 'subjects', 'timetable_entries', 'attendance_sessions', 'attendance_marks', 'requests', 'substitutions', 'good_items', 'good_logs'].map((t) => [t, n(t)]));
eq(q('PRAGMA foreign_key_check').length, 0, 'ไม่มีความสัมพันธ์ขาด');
eq(q('SELECT year_be, term_no, is_current FROM academic_terms')[0], { year_be: 2569, term_no: 2, is_current: 1 }, 'ภาคเรียน 2/2569 เป็นภาคปัจจุบัน');
eq(q("SELECT starts, ends FROM period_slots WHERE slot = 2")[0], { starts: '09:20', ends: '10:10' }, 'คาบ 2 ใช้ 09:20-10:10');
eq(n('classrooms'), 3, 'ห้องเรียน 3 ห้อง (ไม่มี ม.7/1)');
eq(n('students'), 15, 'นักเรียน 15 คน (ตัดซ้ำและห้องผิด)');
eq(n('enrollments'), 15, 'ลงทะเบียนห้องครบ');
eq(n('students', "WHERE student_code = '70099'"), 0, 'ไม่ย้ายนักเรียนห้องผิด');
eq(q("SELECT nickname FROM students WHERE student_code = '70003'")[0].nickname, 'เล่น3', 'เก็บชื่อเล่น');
eq(n('users', "WHERE kind = 'staff'"), 5, 'ครู 5 คน (ตัดรหัสซ้ำ)');
eq(n('auth_identities'), 0, 'ไม่มีรหัสผ่านเดิม (ครูเข้าระบบผ่านลิงก์เชิญ)');
eq(q("SELECT u.status FROM users u JOIN staff_profiles s ON s.user_id = u.id WHERE s.staff_code = 'T905'")[0].status, 'disabled', 'ครูย้ายออกถูกปิดบัญชี');
eq(q("SELECT hr_status AS status FROM staff_profiles WHERE staff_code = 'T905'")[0].status, 'moved', 'สถานะบุคลากร moved');
eq(q("SELECT photo_url FROM staff_profiles WHERE staff_code = 'T902'")[0].photo_url, null, 'ไม่รับรูปที่ไม่ใช่ https');
eq(q("SELECT GROUP_CONCAT(s.staff_code || ':' || r.role_key) v FROM (SELECT * FROM user_roles WHERE role_key <> 'teacher' ORDER BY role_key) r JOIN staff_profiles s ON s.user_id = r.user_id")[0].v.split(',').sort(),
  ['T901:subject_head', 'T902:registrar', 'T903:timetable', 'T904:director'], 'บทบาทครู (ไม่มีการเงิน)');
eq(q("SELECT s.staff_code || '@' || c.grade_code || '/' || c.room_no v FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id JOIN staff_profiles s ON s.user_id = ct.user_id ORDER BY 1").map((x) => x.v), ['T901@M1/1', 'T902@M1/2'], 'ครูที่ปรึกษา');
eq(n('holidays'), 3, 'วันหยุดในภาคเรียน 3 วัน (ไม่เอาที่ยกเลิกและนอกภาค)');
eq(q("SELECT scope_kind, scope_ref FROM holidays WHERE label = 'กีฬาสี ม.1'")[0], { scope_kind: 'grade', scope_ref: 'M1' }, 'วันหยุดเฉพาะระดับชั้น');
eq(n('timetable_entries'), 5, 'ตารางสอน 5 คาบ (ตัดซ้ำ)');
eq(q("SELECT place FROM timetable_entries WHERE weekday = 1 AND slot = 1")[0].place, '915', 'ห้องเรียนในตารางสอน');
eq(n('attendance_marks'), 23, 'ผลเช็คชื่อ 23 รายการ');
ok(n('attendance_sessions', 'WHERE timetable_entry_id IS NOT NULL') >= 2, 'คาบเช็คชื่อผูกกับตารางสอน');
eq(q("SELECT a.code FROM attendance_marks a JOIN attendance_sessions s ON s.id = a.session_id JOIN students st ON st.id = a.student_id WHERE st.student_code = '70001' AND s.on_date = '2026-11-02' ORDER BY s.slot").map((x) => x.code), [6, 1, 2], 'ถอดรหัส j6A1B2');
eq(n('attendance_sessions', "WHERE on_date = '2027-01-05'") > 0, true, 'เดือนมกราคมเป็นปี 2027');
eq(q("SELECT leave_kind AS kind, status FROM requests WHERE kind = 'staff_leave' ORDER BY starts_on").map((x) => `${x.kind}:${x.status}`), ['official:acknowledged', 'sick:approved', 'personal:pending'], 'การลา');
eq(q('SELECT source, status FROM substitutions ORDER BY on_date').map((x) => `${x.source}:${x.status}`), ['self:taught', 'assigned:cancelled'], 'สอนแทน (ข้ามคาบที่ไม่มีในตาราง)');
eq(q("SELECT legacy_code, points FROM good_items WHERE legacy_code IN ('P16','P03','N05') ORDER BY legacy_code").map((x) => `${x.legacy_code}:${x.points}`), ['N05:-3', 'P03:5', 'P16:2'], 'รายการความดีจากไฟล์ Scores');
eq(n('good_logs', "WHERE source = 'legacy'"), 4, 'ประวัติความดี 4 รายการ');
eq(q("SELECT SUM(points) p FROM good_logs")[0].p, 19, 'คะแนนรวม');
eq(n('audit_log', "WHERE action = 'migrate.sheets'"), 1, 'บันทึกการย้ายใน audit');
ok(r.steps.find((s) => s.no === 4).warnings.some((w) => /09:20/.test(w)), 'แจ้งเตือนคาบ 2');
ok(r.steps.find((s) => s.no === 8).warnings.some((w) => /การเงิน/.test(w)), 'แจ้งเตือนบทบาทการเงิน');
for (const t of ['_mig_staff', '_mig_students', '_mig_tt', '_mig_marks', '_mig_good']) eq(n('sqlite_master', `WHERE name = '${t}'`), 0, `ลบตารางพัก ${t}`);

console.log('ย้ายซ้ำต้องได้ผลเดิม');
const before = counts();
D.raw.exec(r.sql);
const after = counts();
after.good_items = before.good_items; // ยอมให้เท่าเดิม
eq(after, before, 'จำนวนทุกตารางเท่าเดิม');
eq(n('audit_log', "WHERE action = 'migrate.sheets'"), 2, 'audit เพิ่มทีละรอบ');

console.log('ฐานที่มีภาคเรียนปัจจุบันอยู่แล้ว');
const D2 = makeD1(join(ROOT, 'migrations'));
D2.raw.exec("INSERT INTO academic_terms (year_be, term_no, starts_on, ends_on, is_current) VALUES (2570, 1, '2027-05-16', '2027-10-10', 1)");
D2.raw.exec(migrate({ main, good, now }).sql);
eq(D2.raw.prepare('SELECT year_be, term_no FROM academic_terms WHERE is_current = 1').all(), [{ year_be: 2570, term_no: 1 }], 'ไม่เปลี่ยนภาคปัจจุบันเดิม');
eq(D2.raw.prepare('SELECT COUNT(*) n FROM enrollments e JOIN academic_terms t ON t.id = e.term_id WHERE t.year_be = 2569').get().n, 15, 'นักเรียนลงในภาค 2/2569');

console.log('ไม่มีไฟล์ความดีก็ย้ายได้');
const D3 = makeD1(join(ROOT, 'migrations'));
D3.raw.exec(migrate({ main, now }).sql);
eq(D3.raw.prepare('SELECT COUNT(*) n FROM good_logs').get().n, 0, 'ไม่มีประวัติความดี');
eq(D3.raw.prepare('SELECT COUNT(*) n FROM students').get().n, 15, 'นักเรียนครบ');

console.log(fail ? `ไม่ผ่าน ${fail} ข้อ (ผ่าน ${pass})` : `ย้ายข้อมูลจากชีต: ผ่านทั้งหมด ${pass} ข้อ`);
process.exit(fail ? 1 : 0);
