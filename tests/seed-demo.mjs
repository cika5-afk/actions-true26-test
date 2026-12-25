// โรงเรียนตัวอย่าง (ข้อมูลสมมติทั้งหมด) สำหรับลองระบบในเครื่องและหน้าเดโม
// บัญชี: ผู้ดูแล admin@demo.local · ครู D026 (ประจำชั้น ม.5/1) · ผอ. D901 · ประตู D050 · นักเรียน 20534 · ผู้ปกครอง 0812345678
// รหัสผ่านทุกบัญชี: demo123456
import { hashPassword } from '../src/util.js';

const PW = 'demo123456';
let rs = 20260611;
const rnd = () => ((rs = (rs * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const FIRST_M = ['ภูมิ', 'ธนกร', 'ณัฐวุฒิ', 'กิตติพัฒน์', 'ปัณณวัฒน์', 'ศุภกร', 'อนันต์', 'ชยพล', 'ธีรภัทร', 'วรเมธ', 'พีรพัฒน์', 'ก้องภพ', 'สิรวิชญ์', 'ปกรณ์', 'ภาคิน'];
const FIRST_F = ['ฟ้าใส', 'ปิยธิดา', 'ณัฐณิชา', 'กมลชนก', 'ศิริวรรณ', 'พิมพ์ชนก', 'ชนิดา', 'อรอุมา', 'ธนพร', 'สุพิชญา', 'เบญญาภา', 'กัญญาณัฐ', 'วริศรา', 'ปภาวี', 'ญาดา'];
const LAST = ['ใจดี', 'มีสุข', 'ศรีงาม', 'แสงทอง', 'บุญมา', 'ทองดี', 'คำแก้ว', 'สายสุวรรณ', 'พรหมมา', 'ชัยมงคล', 'อินทร์แก้ว', 'สมบูรณ์', 'ศรีสว่าง', 'วงศ์ดี', 'รุ่งเรือง'];
const GROUPS = [['ภาษาไทย', 'ท', 'ภาษาไทย'], ['คณิตศาสตร์', 'ค', 'คณิตศาสตร์'], ['วิทยาศาสตร์และเทคโนโลยี', 'ว', 'วิทยาศาสตร์'], ['สังคมศึกษาฯ', 'ส', 'สังคมศึกษา'], ['สุขศึกษาและพลศึกษา', 'พ', 'สุขศึกษา'], ['ศิลปะ', 'ศ', 'ศิลปะ'], ['การงานอาชีพ', 'ง', 'การงานอาชีพ'], ['ภาษาต่างประเทศ', 'อ', 'ภาษาอังกฤษ']];

export async function seed(worker, env) {
  const db = env.DB;
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  let cookie = null;
  const call = async (method, path, body) => {
    const r = await worker.fetch(new Request('https://localhost' + path, { method, headers: { 'content-type': 'application/json', 'x-at26': '1', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
    const sc = r.headers.get('set-cookie');
    if (sc && !cookie) cookie = sc.split(';')[0];
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(path + ': ' + JSON.stringify(data));
    return data;
  };
  await call('POST', '/api/setup/claim', { setup_code: env.SETUP_CODE, display_name: 'ผู้ดูแลระบบ', email: 'admin@demo.local', password: PW });
  await call('PUT', '/api/admin/settings', { school: { name: 'โรงเรียนตัวอย่างวิทยา', code: '0000000000', province: 'ตัวอย่าง' } });
  await call('PUT', '/api/admin/grades', { stages: ['lower_secondary', 'upper_secondary'] });
  const t = await call('PUT', '/api/admin/terms', { year_be: 2569, term_no: 2, starts_on: addDays(today, -45), ends_on: addDays(today, 75), is_current: true, periods: 7, lineup_time: '07:50', rules_template: 'secondary', holidays: [] });
  const grades = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'];
  await call('PUT', '/api/admin/classrooms', { term_id: t.term_id, rooms: grades.map((g) => ({ grade_code: g, count: 3 })) });

  // นักเรียน 18 ห้อง ห้องละ 28-34 คน
  const rows = [];
  let code = 21001;
  for (let lv = 1; lv <= 6; lv++) for (let rm = 1; rm <= 3; rm++) {
    const n = 28 + Math.floor(rnd() * 7);
    for (let no = 1; no <= n; no++) {
      const f = rnd() < 0.5;
      rows.push({ student_code: String(lv === 2 && rm === 1 && no === 1 ? 20534 : code++), prefix: lv <= 3 ? (f ? 'เด็กหญิง' : 'เด็กชาย') : (f ? 'นางสาว' : 'นาย'), first_name: pick(f ? FIRST_F : FIRST_M), last_name: pick(LAST), gender: f ? 'หญิง' : 'ชาย', class: `ม.${lv}/${rm}`, number: no });
    }
  }
  await call('POST', '/api/admin/import/students', { term_id: t.term_id, rows });

  // ครู 36 คน + ผู้บริหาร + เจ้าหน้าที่ประตู
  const staff = [
    { display_name: 'นายวิทยา ตัวอย่างดี', email: 'd901@demo.local', staff_code: 'D901', position: 'ผู้อำนวยการ', roles: ['director', 'teacher'] },
    { display_name: 'นางสาวกานดา รองดี', email: 'd902@demo.local', staff_code: 'D902', position: 'รองผู้อำนวยการ', roles: ['director', 'timetable', 'registrar', 'teacher'] },
    { display_name: 'นายประตู มั่นคง', email: 'd050@demo.local', staff_code: 'D050', position: 'ครู', subject_group: 'กิจการนักเรียน', roles: ['teacher', 'gate', 'discipline'] },
  ];
  let k = 1;
  for (let lv = 1; lv <= 6; lv++) for (let rm = 1; rm <= 3; rm++) for (let j = 0; j < 2; j++) {
    const f = rnd() < 0.6;
    const g = GROUPS[(k - 1) % GROUPS.length];
    const id = 'D' + String(k).padStart(3, '0');
    staff.push({ display_name: id === 'D026' ? 'นางสุภัสสรา อินทร์งาม' : `${f ? 'นาง' : 'นาย'}${pick(f ? FIRST_F : FIRST_M)} ${pick(LAST)}`, email: id.toLowerCase() + '@demo.local', staff_code: id, position: pick(['ครู', 'ครูชำนาญการ', 'ครูชำนาญการพิเศษ']), subject_group: g[0], phone: '08000000' + String(k).padStart(2, '0'), homeroom: `ม.${lv}/${rm}`, roles: ['teacher'] });
    k++;
  }
  await call('POST', '/api/admin/import/staff', { rows: staff });
  const users = db.raw.prepare("SELECT u.id, sp.staff_code, sp.group_code AS subject_group FROM users u JOIN staff_profiles sp ON sp.user_id = u.id WHERE u.kind = 'staff'").all();
  const hash = await hashPassword(PW);
  for (const u of users) {
    db.raw.prepare("INSERT OR IGNORE INTO auth_identities (user_id, provider, subject, secret) SELECT id, 'password', email, ? FROM users WHERE id = ?").run(hash, u.id);
    db.raw.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(u.id);
  }

  // ตารางสอน: ครูสอนตามกลุ่มสาระ
  const teachersBy = {};
  for (const u of users) if (/^D0\d\d$/.test(u.staff_code) && u.staff_code !== 'D050') (teachersBy[u.subject_group] ||= []).push(u.staff_code);
  const DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'];
  const tt = [];
  const busy = new Set();
  for (let lv = 1; lv <= 6; lv++) for (let rm = 1; rm <= 3; rm++) for (let d = 0; d < 5; d++) for (let p = 1; p <= 7; p++) {
    if (d === 2 && p === 7) { continue; }
    for (let tries = 0; tries < 8; tries++) {
      const g = GROUPS[Math.floor(rnd() * GROUPS.length)];
      const tc = pick(teachersBy[g[0]] || ['D026']);
      if (busy.has(`${tc}|${d}|${p}`)) continue;
      busy.add(`${tc}|${d}|${p}`);
      const term = '2';
      tt.push({ teacher: tc, day: DAYS[d], slot: p, classroom: `ม.${lv}/${rm}`, code: `${g[1]}${lv <= 3 ? 2 : 3}${lv <= 3 ? lv : lv - 3}10${term}`, name: g[2] });
      break;
    }
  }
  await call('POST', '/api/admin/import/timetable', { rows: tt, replace: true });

  // ประวัติย้อนหลัง 20 วันทำการ: เข้าแถว + ความดี + มาสาย
  const studs = db.raw.prepare('SELECT s.id, e.classroom_id FROM students s JOIN enrollments e ON e.student_id = s.id').all();
  const byRoom = {};
  for (const s of studs) (byRoom[s.classroom_id] ||= []).push(s.id);
  const homeroom = Object.fromEntries(db.raw.prepare('SELECT classroom_id, MIN(user_id) AS u FROM classroom_teachers GROUP BY classroom_id').all().map((r) => [r.classroom_id, r.u]));
  const items = db.raw.prepare('SELECT * FROM good_items WHERE needs_approval = 0').all();
  const gateUser = users.find((u) => u.staff_code === 'D050').id;
  const ins = {
    sess: db.raw.prepare('INSERT INTO attendance_sessions (classroom_id, on_date, slot, taken_by, taken_at) VALUES (?, ?, 0, ?, ?)'),
    mark: db.raw.prepare('INSERT INTO attendance_marks (session_id, student_id, code, marked_by) VALUES (?, ?, ?, ?)'),
    good: db.raw.prepare("INSERT INTO good_logs (term_id, student_id, item_id, label, points, note, on_date, status, given_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'ok', ?)"),
    gate: db.raw.prepare('INSERT OR IGNORE INTO gate_logs (term_id, student_id, on_date, kind, at_time, recorded_by) VALUES (?, ?, ?, ?, ?, ?)'),
  };
  const d026Room = db.raw.prepare("SELECT ct.classroom_id AS c FROM classroom_teachers ct JOIN staff_profiles sp ON sp.user_id = ct.user_id WHERE sp.staff_code = 'D026'").get()?.c;
  db.raw.exec('BEGIN');
  let day = today, done = 0;
  while (done < 20) {
    const wd = new Date(day + 'T00:00:00Z').getUTCDay();
    if (wd >= 1 && wd <= 5) {
      for (const [cid, ids] of Object.entries(byRoom)) {
        if (day === today && (Number(cid) % 6 === 0 || Number(cid) === d026Room)) continue; // วันนี้ยังเช็คไม่ครบทุกห้อง
        const sid = ins.sess.run(Number(cid), day, homeroom[cid], day + ' 00:55:00').lastInsertRowid;
        for (const s of ids) {
          const x = rnd();
          const c = x < 0.9 ? 1 : x < 0.94 ? 3 : x < 0.97 ? 2 : x < 0.99 ? 5 : 4;
          ins.mark.run(sid, s, c, homeroom[cid]);
          if (c === 3) ins.gate.run(t.term_id, s, day, rnd() < 0.8 ? 'late' : 'detention', '08:0' + Math.floor(rnd() * 9), gateUser);
          if (rnd() < 0.06) { const it = pick(items); ins.good.run(t.term_id, s, it.id, it.label, it.points, it.kind === 'N' ? 'บันทึกตัวอย่าง' : null, day, homeroom[cid]); }
        }
      }
      done++;
    }
    day = addDays(day, -1);
  }
  db.raw.exec('COMMIT');

  // บัญชีนักเรียนตัวอย่าง + ผู้ปกครอง
  const stu = db.raw.prepare("SELECT id, prefix, first_name, last_name FROM students WHERE student_code = '20534'").get();
  const uid = db.raw.prepare("INSERT INTO users (kind, display_name, status) VALUES ('student', ?, 'active')").run(`${stu.prefix}${stu.first_name} ${stu.last_name}`).lastInsertRowid;
  db.raw.prepare('UPDATE students SET user_id = ? WHERE id = ?').run(uid, stu.id);
  db.raw.prepare("INSERT INTO auth_identities (user_id, provider, subject, secret) VALUES (?, 'password', 'stu:20534', ?)").run(uid, hash);
  const gid = db.raw.prepare("INSERT INTO users (kind, display_name, status) VALUES ('guardian', 'นางมาลี ใจดี', 'active')").run().lastInsertRowid;
  db.raw.prepare("INSERT INTO guardians (student_id, user_id, relation) VALUES (?, ?, 'มารดา')").run(stu.id, gid);
  db.raw.prepare("INSERT INTO auth_identities (user_id, provider, subject, secret) VALUES (?, 'password', 'phone:0812345678', ?)").run(gid, hash);
  await call('POST', '/api/setup/step', { step: 'done' });
}
