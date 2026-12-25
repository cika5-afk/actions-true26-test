// เว็บไซต์โรงเรียน แบบเดียวกับต้นฉบับ WebAppAnc2026 (Apps Script) ย้ายมาใช้ D1 + R2
// หน้าเว็บ (public/site.html) ยกหน้าตาและการทำงานจากต้นฉบับเกือบทั้งหมด เรียกคำสั่งชื่อเดียวกับ google.script.run เดิม
// ผ่าน POST /api/site/rpc/<ชื่อคำสั่ง> · ข้อมูลแต่ละแท็บของชีตเดิม = แถวในตาราง site_rows
// โหมดแก้ไข (ปุ่มดินสอ): ผู้ที่เข้าระบบ ActionsTrue26 อยู่และเป็นเจ้าหน้าที่เว็บไซต์ / ผู้บริหาร / ผู้ดูแล (แทนตั๋ว ?t= จาก Actions2026)
// ข่าวใช้ตาราง news เดิม: ครูลงข่าวในแอปแล้วเลือกขึ้นเว็บ = "pending" รอเจ้าหน้าที่เว็บไซต์ตรวจ (เหมือนต้นฉบับ)
import { all, one, run, audit, getSetting, currentTerm } from './db.js';
import { currentUser, hasRole } from './auth.js';
import { HttpError, json, todayTH, sha256, randomToken } from './util.js';

const SCHEMA = {
  News: {
    label: 'ข่าวประชาสัมพันธ์', extra: ['views'],
    fields: [
      { k: 'title', l: 'หัวข้อข่าว', t: 'text', req: 1 },
      { k: 'category', l: 'หมวดหมู่', t: 'select', opts: ['ข่าว', 'ประกาศ', 'กิจกรรม', 'วิชาการ'] },
      { k: 'summary', l: 'เนื้อหาย่อ', t: 'textarea', rows: 3 },
      { k: 'content', l: 'เนื้อหาเต็ม', t: 'textarea', rows: 10 },
      { k: 'image', l: 'รูปภาพปก', t: 'image' },
      { k: 'pinned', l: 'ปักหมุดข่าวสำคัญ', t: 'bool' },
      { k: 'status', l: 'สถานะ (pending = ครูส่งจาก ActionsTrue26 รอเจ้าหน้าที่เว็บไซต์ตรวจ)', t: 'select', opts: ['published', 'pending', 'draft'] },
      { k: 'date', l: 'วันที่', t: 'date' }
    ]
  },
  Teachers: {
    label: 'บุคลากร',
    fields: [
      { k: 'name', l: 'ชื่อ-นามสกุล', t: 'text', req: 1 },
      { k: 'position', l: 'ตำแหน่ง', t: 'text' },
      { k: 'department', l: 'กลุ่มสาระ / ฝ่าย', t: 'text' },
      { k: 'email', l: 'อีเมล', t: 'text' },
      { k: 'bio', l: 'ประวัติโดยย่อ', t: 'textarea', rows: 4 },
      { k: 'image', l: 'รูปถ่าย', t: 'image' },
      { k: 'order', l: 'ลำดับแสดงผล', t: 'number' },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Activities: {
    label: 'กิจกรรม',
    fields: [
      { k: 'title', l: 'ชื่อกิจกรรม', t: 'text', req: 1 },
      { k: 'date', l: 'วันที่จัดกิจกรรม', t: 'date' },
      { k: 'location', l: 'สถานที่', t: 'text' },
      { k: 'description', l: 'รายละเอียด', t: 'textarea', rows: 5 },
      { k: 'image', l: 'รูปภาพ', t: 'image' },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Programs: {
    label: 'หลักสูตร',
    fields: [
      { k: 'badge', l: 'ป้ายสั้น (เช่น ม.1 - ม.3)', t: 'text' },
      { k: 'title', l: 'ชื่อหลักสูตร', t: 'text', req: 1 },
      { k: 'description', l: 'รายละเอียด', t: 'textarea', rows: 4 },
      { k: 'order', l: 'ลำดับแสดงผล', t: 'number' },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Menu: {
    label: 'เมนู', sortBy: 'order', cols: ['label', 'parent', 'page', 'url', 'status'],
    fields: [
      { k: 'label', l: 'ชื่อเมนู', t: 'text', req: 1 },
      { k: 'parent', l: 'อยู่ภายใต้เมนู (เว้นว่าง = เมนูหลัก / เลือก = เป็นเมนูย่อย)', t: 'select', dyn: 'menuParents' },
      { k: 'page', l: 'ลิงก์ไปหน้าที่สร้างเอง (เลือกจากรายการ)', t: 'select', dyn: 'pages' },
      { k: 'url', l: 'หรือใส่ลิงก์เอง: https://... (ระบบภายนอก เปิดแท็บใหม่) หรือ /news /about /teachers /activities /contact (หน้าในเว็บ)', t: 'text' },
      { k: 'icon', l: 'ไอคอน', t: 'select', opts: ['|ไม่มีไอคอน', 'fa-house|หน้าแรก', 'fa-circle-info|ข้อมูล', 'fa-bullhorn|ประกาศ', 'fa-chalkboard-user|ครู / บุคลากร',
        'fa-user-graduate|นักเรียน', 'fa-book-open|หลักสูตร / หนังสือ', 'fa-images|รูปภาพ / กิจกรรม', 'fa-phone|โทรศัพท์', 'fa-calendar-days|ปฏิทิน',
        'fa-file-lines|เอกสาร', 'fa-download|ดาวน์โหลด', 'fa-clipboard-list|แบบฟอร์ม', 'fa-chart-line|รายงาน / ผลการเรียน', 'fa-coins|การเงิน',
        'fa-bell|บริการ / แจ้งเตือน', 'fa-shield-heart|ความดี / คุณธรรม', 'fa-puzzle-piece|ทั่วไป', 'fa-gear|ตั้งค่า', 'fa-link|ลิงก์',
        'fa-award|รางวัล', 'fa-school|โรงเรียน', 'fa-graduation-cap|การศึกษา'] },
      { k: 'button', l: 'แสดงเป็นปุ่มเด่น (เมนูหลักเท่านั้น)', t: 'bool' },
      { k: 'order', l: 'ลำดับแสดงผล', t: 'number' },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Pages: {
    label: 'หน้าเว็บ', cols: ['title', 'image', 'status'],
    fields: [
      { k: 'title', l: 'ชื่อหน้า', t: 'text', req: 1 },
      { k: 'content', l: 'เนื้อหา (ขึ้นบรรทัดใหม่ได้ ลิงก์ https:// จะกดได้อัตโนมัติ)', t: 'textarea', rows: 12 },
      { k: 'image', l: 'รูปภาพประกอบ (ไม่บังคับ)', t: 'image' },
      { k: 'embed', l: 'ฝังฟอร์ม/เอกสารในหน้า (ไม่บังคับ): ลิงก์ Embed จาก Google Forms, Docs, Slides, Sheets หรือ YouTube', t: 'text' },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Slides: {
    label: 'สไลด์หน้าแรก', sortBy: 'order', cols: ['image', 'title', 'status'],
    fields: [
      { k: 'image', l: 'รูปสไลด์ (แนวนอน แนะนำ 1600×700)', t: 'image', req: 1 },
      { k: 'title', l: 'หัวข้อบนสไลด์ (ไม่บังคับ)', t: 'text' },
      { k: 'caption', l: 'ข้อความสั้น (ไม่บังคับ)', t: 'textarea', rows: 2 },
      { k: 'link', l: 'ลิงก์เมื่อกดปุ่ม (ไม่บังคับ): https://... หรือ /news /contact /page/รหัสหน้า', t: 'text' },
      { k: 'btn', l: 'ข้อความบนปุ่ม (เช่น อ่านต่อ / สมัครเรียน)', t: 'text' },
      { k: 'start', l: 'เริ่มแสดง (เว้นว่าง = ทันที)', t: 'date' },
      { k: 'end', l: 'หยุดแสดงหลังวันที่ (เว้นว่าง = ไม่หมดอายุ)', t: 'date' },
      { k: 'order', l: 'ลำดับ', t: 'number' },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Links: {
    label: 'ลิงก์ระบบงาน / บริการออนไลน์', sortBy: 'order', cols: ['title', 'kind', 'url', 'status'],
    fields: [
      { k: 'title', l: 'ชื่อระบบ / บริการ', t: 'text', req: 1 },
      { k: 'kind', l: 'แสดงในส่วน', t: 'select', opts: ['service|บริการออนไลน์ & เครือข่ายการศึกษา', 'work|ระบบบริหารงาน 4 กลุ่ม (ส่วนติดต่อ)', 'media|เผยแพร่สื่อ (รูปโปสเตอร์ · ลิงก์ไม่บังคับ)'] },
      { k: 'url', l: 'ลิงก์ (https://...)', t: 'text' },
      { k: 'icon', l: 'ไอคอน Font Awesome (เช่น fa-book-open, fa-coins, fa-users, fa-building) — ไม่ใส่ก็ได้', t: 'text' },
      { k: 'image', l: 'โลโก้ (ไม่บังคับ — ถ้าใส่จะแสดงแทนไอคอน)', t: 'image' },
      { k: 'description', l: 'คำอธิบายสั้น', t: 'textarea', rows: 2 },
      { k: 'order', l: 'ลำดับ', t: 'number' },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Awards: {
    label: 'ผลงานและรางวัล', cols: ['title', 'who', 'level', 'date', 'status'],
    fields: [
      { k: 'title', l: 'ชื่อผลงาน / รางวัล', t: 'text', req: 1 },
      { k: 'who', l: 'ผู้ได้รับรางวัล (นักเรียน / ครู / ทีม)', t: 'text' },
      { k: 'level', l: 'ระดับรางวัล', t: 'select', opts: ['ระดับนานาชาติ', 'ระดับประเทศ', 'ระดับภาค', 'ระดับจังหวัด / เขตพื้นที่', 'ระดับโรงเรียน', 'อื่น ๆ'] },
      { k: 'date', l: 'วันที่ได้รับรางวัล', t: 'date' },
      { k: 'image', l: 'ภาพผลงาน', t: 'image' },
      { k: 'description', l: 'รายละเอียดเพิ่มเติม', t: 'textarea', rows: 5 },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Newsletters: {
    label: 'จดหมายข่าว', cols: ['image', 'title', 'date', 'status'],
    fields: [
      { k: 'title', l: 'ชื่อจดหมายข่าว (เช่น ฉบับที่ 12 ประจำเดือน ...)', t: 'text', req: 1 },
      { k: 'date', l: 'วันที่', t: 'date' },
      { k: 'image', l: 'ภาพจดหมายข่าว (หน้าแรก)', t: 'image', req: 1 },
      { k: 'pages', l: 'ภาพหน้าถัดไป (ถ้ามีหลายหน้า กดปุ่มแทรกรูปด้านล่าง)', t: 'textarea', rows: 3 },
      { k: 'file', l: 'ลิงก์ไฟล์ PDF (ไม่บังคับ)', t: 'text' },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['published', 'draft'] }
    ]
  },
  Messages: {
    label: 'ข้อความติดต่อ', noAdd: true,
    fields: [
      { k: 'name', l: 'ชื่อผู้ส่ง', t: 'text' },
      { k: 'email', l: 'อีเมล / โทรศัพท์', t: 'text' },
      { k: 'message', l: 'ข้อความ', t: 'textarea', rows: 6 },
      { k: 'status', l: 'สถานะ', t: 'select', opts: ['new', 'read', 'done'] },
      { k: 'date', l: 'วันที่ส่ง', t: 'date' }
    ]
  }
};

const SETTINGS_FIELDS = [
  { k: 'schoolName', l: 'ชื่อโรงเรียน', t: 'text' },
  { k: 'schoolNameEn', l: 'ชื่อภาษาอังกฤษ', t: 'text' },
  { k: 'tagline', l: 'คำขวัญ (หัวข้อใหญ่หน้าแรก)', t: 'text' },
  { k: 'intro', l: 'ข้อความแนะนำหน้าแรก', t: 'textarea' },
  { k: 'about', l: 'เกี่ยวกับโรงเรียน (หน้าเกี่ยวกับ)', t: 'textarea' },
  { k: 'logo', l: 'โลโก้', t: 'image' },
  { k: 'heroImage', l: 'ภาพปกหน้าแรก', t: 'image' },
  { k: 'contactImage', l: 'รูปส่วนติดต่อ (หน้าแรก)', t: 'image' },
  { k: 'template', l: 'เทมเพลตเว็บไซต์', t: 'select', opts: ['sage|ธรรมชาติ (เขียวหม่น)', 'ocean|ฟ้าคราม', 'navy|กรมท่า (เมนูสีเข้ม)', 'royal|ม่วงทอง', 'sunrise|ส้มอบอุ่น', 'classic|คลาสสิก (ขาว-ดำ)', 'emerald|มรกต', 'crimson|แดงเลือดหมู', 'oxford|ออกซ์ฟอร์ด', 'forest|เขียวไอวี', 'teal|เขียวน้ำทะเล', 'slate|เทาสเลต', 'rose|ชมพูกุหลาบ', 'lavender|ลาเวนเดอร์', 'sand|ครีมน้ำตาล', 'charcoal|ดำ-ทอง', 'midnight|มิดไนท์ (โหมดมืด)'] },
  { k: 'primaryColor', l: 'สีหลัก (เช่น #5b7f63 เขียวหม่น)', t: 'text' },
  { k: 'statStudents', l: 'สถิติ: จำนวนนักเรียน', t: 'text' },
  { k: 'statStaff', l: 'สถิติ: ครูและบุคลากร', t: 'text' },
  { k: 'statRooms', l: 'สถิติ: ห้องเรียน', t: 'text' },
  { k: 'statFounded', l: 'สถิติ: ปีที่ก่อตั้ง', t: 'text' },
  { k: 'tickerText', l: 'อักษรวิ่ง: ข้อความประจำ (แสดงก่อนหัวข้อข่าวล่าสุด · เว้นว่าง = แสดงเฉพาะข่าว)', t: 'textarea' },
  { k: 'calendarUrl', l: 'ลิงก์ฝังปฏิทิน Google (https:' + '//calendar.google.com/calendar/embed?src=...)', t: 'text' },
  { k: 'visitBase', l: 'สถิติผู้เข้าชม: ยอดยกมาจากเว็บเดิม (บวกเพิ่มใน "ปีนี้" และ "ทั้งหมด")', t: 'text' },
  { k: 'tNews', l: 'ชื่อหัวข้อ: กลุ่มข่าวสาร (หน้าแรก)', t: 'text' },
  { k: 'tActs', l: 'ชื่อหัวข้อ: กลุ่มข่าวกิจกรรม (หน้าแรก)', t: 'text' },
  { k: 'tAwards', l: 'ชื่อหัวข้อ: กลุ่มผลงาน (หน้าแรก)', t: 'text' },
  { k: 'tMedia', l: 'ชื่อหัวข้อ: กลุ่มเผยแพร่สื่อ (หน้าแรก)', t: 'text' },
  { k: 'tNl', l: 'ชื่อหัวข้อ: กลุ่มจดหมายข่าว (หน้าแรก)', t: 'text' },
  { k: 'statAuto', l: 'ตัวเลขนักเรียน / ครู / ห้องเรียน', t: 'select', opts: ['1|ดึงจาก ActionsTrue26 อัตโนมัติ', '0|กรอกเอง (ใช้ค่าด้านบน)'] },
  { k: 'dirMessage', l: 'สารจากผู้อำนวยการ (หน้าแรก)', t: 'textarea' },
  { k: 'dirImage', l: 'รูปผู้อำนวยการ (เว้นว่าง = ใช้รูปจาก ActionsTrue26)', t: 'image' },
  { k: 'actionsUrl', l: 'ลิงก์ระบบ ActionsTrue26 (ปุ่มบนเมนูเว็บ · เว้นว่าง = ไม่แสดง)', t: 'text' },
  { k: 'address', l: 'ที่อยู่', t: 'textarea' },
  { k: 'phone', l: 'โทรศัพท์', t: 'text' },
  { k: 'email', l: 'อีเมลรับข้อความ', t: 'text' },
  { k: 'openHours', l: 'เวลาทำการ', t: 'text' },
  { k: 'affiliation', l: 'สังกัด', t: 'text' },
  { k: 'facebook', l: 'ลิงก์ Facebook', t: 'text' },
  { k: 'mapUrl', l: 'ลิงก์ฝังแผนที่ (Google Maps Embed URL)', t: 'text' },
  { k: 'slideMax', l: 'สไลด์หน้าแรก: แสดงสูงสุดกี่สไลด์ (0 = ไม่จำกัด · เกินแล้วสไลด์เก่าสุดจะหลุดออกเอง)', t: 'number' },
  { k: 'slideSort', l: 'สไลด์หน้าแรก: การเรียงลำดับ', t: 'select', opts: ['new|สไลด์ใหม่ล่าสุดขึ้นก่อน (ดันสไลด์เก่าออกไปเรื่อย ๆ)', 'manual|เรียงตามที่ลากจัดเอง'] },
  { k: 'slideSec', l: 'สไลด์หน้าแรก: เปลี่ยนภาพทุกกี่วินาที (ค่าเริ่มต้น 6)', t: 'number' }
];


// ---------- ตัวช่วย ----------
const E = (msg, status = 400) => new HttpError(status, msg);
const SESSION = () => E('SESSION: หมดเวลา กรุณาเข้าสู่ระบบ ActionsTrue26 ใหม่', 401);
const str = (v) => String(v == null ? '' : v);
const newId = () => randomToken(8).replace(/[^A-Za-z0-9]/g, '').slice(0, 10) || String(Date.now());
const ROW_SHEETS = ['Teachers', 'Activities', 'Programs', 'Menu', 'Pages', 'Slides', 'Links', 'Awards', 'Newsletters'];
const byOrder = (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999);
const byDateDesc = (a, b) => str(b.date || b.updated).localeCompare(str(a.date || a.updated));
const thDate = (sqlTs) => { if (!sqlTs) return ''; const d = new Date(String(sqlTs).replace(' ', 'T') + 'Z'); return isNaN(d) ? String(sqlTs).slice(0, 10) : todayTH(d); };
const checkName = (name) => { if (!SCHEMA[name]) throw E('ข้อมูลไม่ถูกต้อง'); };

// ผู้มีสิทธิ์แก้เว็บ: เจ้าหน้าที่เว็บไซต์ ผู้บริหาร ผู้ดูแลระบบ หรือตำแหน่ง ผอ./รอง ผอ. ในโปรไฟล์
async function editor(env, req) {
  const u = await currentUser(env, req);
  if (!u || u.kind !== 'staff' || u.status !== 'active') return null;
  if (hasRole(u, 'web', 'director')) return u;
  const p = await one(env.DB, 'SELECT position FROM staff_profiles WHERE user_id = ?', u.id);
  return p && /ผู้อำนวยการ|รอง\s*ผอ|^ผอ/.test(p.position || '') ? u : null;
}

// ---------- ตั้งค่า (แทนแท็บ Settings) ----------
async function defaults(db, origin) {
  const [school, website] = await Promise.all([getSetting(db, 'school', {}), getSetting(db, 'website', {})]);
  const name = school.name || 'โรงเรียนอำนาจเจริญ2';
  const img = (n) => origin ? `${origin}/site-img-${n}.svg` : '';
  return {
    schoolName: name, schoolNameEn: 'Amnat Charoen 2 School (Test)',
    tagline: website.tagline || 'ใฝ่เรียนรู้ มีวินัย ใส่ใจผู้อื่น',
    intro: 'เว็บไซต์ทดสอบของ' + name + ' สร้างจากระบบ ActionsTrue26 ข้อมูลทั้งหมดในหน้านี้เป็นข้อมูลตัวอย่าง แก้ไขได้ด้วยปุ่มดินสอ',
    about: website.about || (name + 'เป็นโรงเรียนตัวอย่างสำหรับทดลองระบบ ActionsTrue26\nข้อความในส่วนนี้แก้ไขได้ในโหมดแก้ไข โดยคลิกที่ข้อความแล้วพิมพ์ได้ทันที'),
    logo: /^https:\/\//.test(school.logo_url || '') ? school.logo_url : '',
    heroImage: img(1), contactImage: img(2),
    template: 'sage', primaryColor: '#5b7f63',
    statStudents: '0', statStaff: '0', statRooms: '0', statFounded: 'พ.ศ. 2569',
    tickerText: '', calendarUrl: '', visitBase: '0',
    tNews: '', tActs: '', tAwards: '', tMedia: '', tNl: '',
    address: website.address || 'ที่อยู่ตัวอย่างสำหรับทดสอบระบบ (แก้ไขได้ในโหมดแก้ไข)',
    phone: website.phone || '0-0000-0000', email: website.email || 'info@anc2.test',
    openHours: 'จันทร์ - ศุกร์ 08.00 - 16.30 น.', affiliation: 'สำนักงานเขตพื้นที่การศึกษา (ตัวอย่าง)',
    facebook: website.facebook || '', mapUrl: website.map_url || '',
    homeOrder: '', homeHidden: '', pageOrder: '', slideSec: '6', slideNews: '', slideMax: '5', slideSort: 'new', slidePin: '', slideSeq: '',
    statAuto: '1', dirMessage: '', dirImage: '', staffHidden: '',
    actionsUrl: origin ? origin + '/' : '',
  };
}
async function readSettings(db, origin) {
  const out = await defaults(db, origin);
  for (const r of await all(db, "SELECT substr(key, 6) AS k, value FROM settings WHERE key LIKE 'site.%'")) if (r.k !== '_seeded') out[r.k] = JSON.parse(r.value) ?? '';
  return out;
}
const setKeys = (db, obj) => db.batch(Object.keys(obj).map((k) =>
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").bind('site.' + k, JSON.stringify(str(obj[k]).slice(0, 5000)))));
const listKey = (st, k) => str(st[k]).split(',').map((x) => x.trim()).filter(Boolean);

// ---------- แถวข้อมูล (แทนแท็บในชีต) ----------
async function readRows(db, name) {
  const rows = await all(db, 'SELECT id, data, updated_at FROM site_rows WHERE sheet = ?', name);
  const bools = SCHEMA[name].fields.filter((f) => f.t === 'bool').map((f) => f.k);
  return rows.map((r) => {
    let o = {}; try { o = JSON.parse(r.data) || {}; } catch { o = {}; }
    for (const k of bools) o[k] = o[k] === true || String(o[k]).toUpperCase() === 'TRUE';
    return { ...o, id: r.id, updated: thDate(r.updated_at) };
  });
}
const putRow = (db, name, o) => {
  const { id, updated, ...data } = o;
  return run(db, `INSERT INTO site_rows (id, sheet, data, ord, status, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
                  ON CONFLICT(id) DO UPDATE SET data = excluded.data, ord = excluded.ord, status = excluded.status, updated_at = excluded.updated_at`,
    id, name, JSON.stringify(data), Number(data.order) || null, data.status || null);
};

// ---------- ข่าว (ตาราง news) ----------
const NEWS_COLS = `id, category, title, body, web_title, web_body, web_summary, web_image, web_date, web_at, web_views, web_status,
  pinned, status, source, created_by, created_at`;
const excerpt = (s, n = 160) => { const t = str(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 3) + '…' : t; };
function newsObj(n, edit) {
  const live = n.status === 'published' && n.web_title != null;
  let status = 'published';
  if (n.status === 'draft' || n.web_status === 'returned') status = 'draft';
  else if (n.web_status === 'pending' && (edit || !live)) status = 'pending';
  const useWeb = status === 'published' && n.web_title != null;
  const title = useWeb ? n.web_title : n.title, content = useWeb ? n.web_body : n.body;
  return {
    id: String(n.id), title, category: n.category || 'ข่าว', summary: n.web_summary || excerpt(content), content: content || '',
    image: n.web_image || '', pinned: !!n.pinned, status, date: n.web_date || thDate(n.web_at || n.created_at), views: n.web_views || 0,
    updated: thDate(n.web_at || n.created_at), fromApp: n.source !== 'site',
  };
}
async function readNews(db, edit) {
  const rows = await all(db, `SELECT ${NEWS_COLS} FROM news WHERE recipients_only = 0 AND audience IN ('public','both') AND (
      (status = 'published' AND (web_title IS NOT NULL OR web_status IN ('pending','returned'))) OR (status = 'draft' AND source = 'site'))
    ORDER BY id DESC LIMIT 500`);
  return rows.map((n) => newsObj(n, edit)).filter((n) => edit || n.status === 'published');
}

async function saveNews(env, user, rec) {
  const db = env.DB;
  const pick = (k, cur) => (k in rec ? rec[k] : cur);
  const old = rec.id ? await one(db, `SELECT ${NEWS_COLS} FROM news WHERE id = ? AND status <> 'archived'`, Number(rec.id)) : null;
  if (rec.id && !old) throw E('ไม่พบข่าวนี้', 404);
  const cur = old ? newsObj(old, true) : { title: '', content: '', category: 'ข่าว', summary: '', image: '', pinned: false, status: 'published', date: '' };
  const title = str(pick('title', cur.title)).trim().slice(0, 200);
  if (!title) throw E('กรุณากรอก: หัวข้อข่าว');
  const content = str(pick('content', cur.content)).slice(0, 20000);
  const category = str(pick('category', cur.category)).slice(0, 60) || 'ข่าว';
  const summary = str(pick('summary', old ? old.web_summary || '' : '')).slice(0, 2000) || null;
  const image = str(pick('image', cur.image)).slice(0, 500) || null;
  const pinned = pick('pinned', cur.pinned) ? 1 : 0;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(pick('date', cur.date))) ? str(pick('date', cur.date)) : todayTH();
  const st = ['published', 'pending', 'draft'].includes(rec.status) ? rec.status : cur.status;
  let id;
  if (!old) {
    id = (await run(db, `INSERT INTO news (category, title, body, audience, status, source, created_by, pinned, web_status, web_title, web_body, web_summary, web_image, web_date, web_at, web_by)
      VALUES (?, ?, ?, 'public', ?, 'site', ?, ?, ?, ?, ?, ?, ?, ?, ${st === 'published' ? "datetime('now')" : 'NULL'}, ?)`,
      category, title, content || null, st === 'draft' ? 'draft' : 'published', user.id, pinned,
      st === 'published' ? 'approved' : st === 'pending' ? 'pending' : null,
      st === 'published' ? title : null, st === 'published' ? content || null : null, summary, image, date, user.id)).meta.last_row_id;
  } else {
    id = old.id;
    const site = old.source === 'site';
    const sets = ['category = ?', 'pinned = ?', 'web_summary = ?', 'web_image = ?', 'web_date = ?', "updated_at = datetime('now')"];
    const args = [category, pinned, summary, image, date];
    if (site) { sets.push('title = ?', 'body = ?'); args.push(title, content || null); }
    if (st === 'published') {
      sets.push("status = 'published'", "web_status = 'approved'", 'web_note = NULL', 'web_title = ?', 'web_body = ?', 'web_by = ?',
        `web_at = ${old.web_status === 'approved' ? 'COALESCE(web_at, datetime(\'now\'))' : "datetime('now')"}`);
      args.push(title, content || null, user.id);
    } else if (st === 'pending') {
      sets.push("status = 'published'", "web_status = 'pending'");
    } else if (site) {
      sets.push("status = 'draft'", 'web_status = NULL', 'web_title = NULL', 'web_body = NULL');
    } else {
      sets.push("web_status = 'returned'", "web_note = 'เจ้าหน้าที่เว็บไซต์ซ่อนข่าวนี้จากเว็บไซต์'", 'web_title = NULL', 'web_body = NULL', 'web_by = ?');
      args.push(user.id);
    }
    await run(db, `UPDATE news SET ${sets.join(', ')} WHERE id = ?`, ...args, id);
    // อนุมัติข่าวที่ครูส่งมา → แจ้งผู้ลงข่าวเหมือนหน้าตรวจข่าวในแอป
    if (st === 'published' && old.web_status !== 'approved' && old.created_by && old.created_by !== user.id) {
      await run(db, "INSERT INTO notifications (user_id, kind, title, body, entity, entity_id, from_user) VALUES (?, 'news', ?, ?, 'news', ?, ?)",
        old.created_by, `ข่าวขึ้นเว็บไซต์แล้ว: ${title}`, 'เจ้าหน้าที่เว็บไซต์อนุมัติข่าวของท่านขึ้นเว็บไซต์โรงเรียนแล้ว', String(id), user.id).catch(() => {});
    }
  }
  await audit(db, user.id, 'site.news_save', 'news', id, old ? { status: cur.status } : undefined, { status: st });
  return newsObj(await one(db, `SELECT ${NEWS_COLS} FROM news WHERE id = ?`, id), true);
}

// ---------- ข้อความติดต่อ (site_messages) ----------
const MSG_ST = { new: 'new', read: 'read', closed: 'done' };
async function readMessages(db) {
  return (await all(db, 'SELECT id, sender_name, sender_contact, body, status, created_at FROM site_messages ORDER BY id DESC LIMIT 300'))
    .map((m) => ({ id: String(m.id), name: m.sender_name, email: m.sender_contact || '', message: m.body, status: MSG_ST[m.status] || 'new', date: thDate(m.created_at), updated: thDate(m.created_at) }));
}

// ---------- ข้อมูลจากระบบ (แทนชีต ActionsSync): สถิติ + ทำเนียบบุคลากร ----------
const staffKey = async (id) => (await sha256('site-staff|' + id)).slice(0, 10);
function execRole(t) {
  const p = str(t.pos) + ' ' + str(t.group);
  if (/รอง\s*ผู้อำนวยการ|รอง\s*ผอ/.test(p)) return 'รอง ผอ.';
  if (/(^|\s)ผู้อำนวยการ/.test(p)) return 'ผอ.';
  return '';
}
async function actionsData(db, st, edit) {
  const term = await currentTerm(db);
  const [staffRows, lv] = await Promise.all([
    all(db, `SELECT u.id, u.display_name AS name, (SELECT label FROM subject_groups WHERE code = sp.group_code) AS grp, sp.position AS pos, sp.photo_url AS img, sp.site_order
               FROM users u LEFT JOIN staff_profiles sp ON sp.user_id = u.id WHERE u.kind = 'staff' AND u.status = 'active'
              ORDER BY COALESCE(sp.site_order, 9999), (SELECT label FROM subject_groups WHERE code = sp.group_code), u.display_name LIMIT 500`),
    term ? all(db, `SELECT g.label AS l, g.sort_order AS so, COUNT(DISTINCT c.id) AS r,
                           SUM(CASE WHEN s.gender = 'M' THEN 1 ELSE 0 END) AS m, SUM(CASE WHEN s.gender = 'F' THEN 1 ELSE 0 END) AS f, COUNT(s.id) AS n
                      FROM classrooms c JOIN grade_levels g ON g.code = c.grade_code
                      LEFT JOIN enrollments e ON e.classroom_id = c.id AND e.term_id = c.term_id
                      LEFT JOIN students s ON s.id = e.student_id AND s.status = 'active'
                     WHERE c.term_id = ? GROUP BY g.code ORDER BY g.sort_order`, term.id) : [],
  ]);
  const hid = listKey(st, 'staffHidden');
  const staff = [];
  for (const t of staffRows) {
    const o = { k: await staffKey(t.id), name: t.name, group: t.grp || '', pos: t.pos || '', img: /^https:\/\//.test(t.img || '') ? t.img : '' };
    o.role = execRole(o); o.hid = hid.includes(o.k);
    if (edit || !o.hid) staff.push(o);
  }
  const sum = (k) => lv.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const stats = { students: sum('n'), male: sum('m'), female: sum('f'), rooms: sum('r'), teachers: staffRows.length,
    levels: lv.map((x) => ({ l: x.l, r: x.r, m: x.m, f: x.f, n: x.n })) };
  return { at: new Date().toISOString(), stats, staff };
}

// ---------- ลำดับสไลด์ (เหมือนต้นฉบับ) ----------
function orderSlides(manual, news, st, everything) {
  const seq = listKey(st, 'slideSeq'), pin = listKey(st, 'slidePin');
  const key = (x) => str(x.id);
  let L;
  if (str(st.slideSort) === 'manual') L = manual.slice().sort(byOrder).concat(news);
  else {
    const n = manual.length;
    const rank = (x, i) => { const p = seq.indexOf(key(x)); return p > -1 ? p : 1000 + (x.fromNews ? i : n - i); };
    L = manual.map((x, i) => ({ x, r: rank(x, i) })).concat(news.map((x, i) => ({ x, r: rank(x, 500 + i) })))
      .sort((a, b) => a.r - b.r).map((o) => o.x);
  }
  L.forEach((x) => { x.pin = pin.includes(key(x)); });
  L = L.filter((x) => x.pin).sort((a, b) => pin.indexOf(key(a)) - pin.indexOf(key(b))).concat(L.filter((x) => !x.pin));
  const max = Number(st.slideMax), lim = isNaN(max) ? 5 : max;
  if (lim > 0) { let shown = 0; L.forEach((x) => { const live = x.status !== 'draft'; x.over = live && shown >= lim; if (live && !x.over) shown++; }); }
  return everything ? L : L.filter((x) => !x.over);
}
async function slideSeqAdd(db, key) {
  const st = await readSettings(db);
  const L = listKey(st, 'slideSeq').filter((x) => x !== key); L.unshift(key);
  await setKeys(db, { slideSeq: L.slice(0, 200).join(',') });
}

// ---------- ข้อมูลทั้งเว็บ (buildSite_ เดิม) ----------
async function buildSite(env, origin, everything) {
  const db = env.DB;
  await seedIfEmpty(db, origin);
  const pub = (r) => everything || (r.status !== 'draft' && r.status !== 'pending');
  const visible = (x) => everything || !x.status || x.status === 'published';
  const [st, newsAll, rows] = await Promise.all([readSettings(db, origin), readNews(db, everything),
    Promise.all(ROW_SHEETS.map((n) => readRows(db, n)))]);
  const R = Object.fromEntries(ROW_SHEETS.map((n, i) => [n, rows[i]]));
  const news = newsAll.filter(pub).sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || str(b.date).localeCompare(str(a.date)) || Number(b.id) - Number(a.id))
    .map(({ content, ...n }) => n);
  const sn = listKey(st, 'slideNews');
  const nSlides = sn.map((id) => news.find((n) => str(n.id) === id)).filter((n) => n && (everything || n.status === 'published'))
    .map((n) => ({ id: 'news:' + n.id, newsId: n.id, fromNews: true, image: n.image || st.heroImage, title: n.title,
      caption: excerpt(n.summary, 160), link: '/news/' + n.id, btn: 'อ่านข่าว', status: 'published' }));
  news.forEach((n) => { n.slide = sn.includes(str(n.id)); });
  const actions = await actionsData(db, st, everything);
  if (str(st.statAuto) !== '0') {
    const f = (n) => Number(n || 0).toLocaleString('en-US');
    if (actions.stats.students) st.statStudents = f(actions.stats.students);
    if (actions.stats.teachers) st.statStaff = f(actions.stats.teachers);
    if (actions.stats.rooms) st.statRooms = f(actions.stats.rooms);
  }
  const ord = listKey(st, 'pageOrder');
  const pages = R.Pages.filter(pub).map((p) => ({ id: p.id, title: p.title, status: p.status }))
    .sort((a, b) => { const x = ord.indexOf(str(a.id)), y = ord.indexOf(str(b.id)); return (x < 0 ? 999 : x) - (y < 0 ? 999 : y); });
  const t = todayTH();
  return {
    links: R.Links.filter(visible).sort(byOrder),
    awards: R.Awards.filter(visible).sort(byDateDesc),
    newsletters: R.Newsletters.filter(visible).sort(byDateDesc),
    actions, settings: st, news,
    teachers: R.Teachers.filter(pub).sort(byOrder),
    activities: R.Activities.filter(pub).sort(byDateDesc),
    programs: R.Programs.filter(pub).sort(byOrder),
    menu: R.Menu.filter(pub).sort(byOrder),
    pages,
    slides: orderSlides(R.Slides.filter((x) => pub(x) && (everything || ((!x.start || str(x.start) <= t) && (!x.end || str(x.end) >= t)))), nSlides, st, everything),
  };
}

// ---------- ข้อมูลตัวอย่างครั้งแรก (setup + seed_ เดิม · ข้อมูลสมมติทั้งหมด) ----------
async function seedIfEmpty(db, origin) {
  if (await one(db, "SELECT 1 AS x FROM settings WHERE key = 'site._seeded'")) return;
  const has = async (n) => !!(await one(db, 'SELECT 1 AS x FROM site_rows WHERE sheet = ? LIMIT 1', n));
  const img = (n) => origin ? `${origin}/site-img-${n}.svg` : '';
  const add = (name, keys, rows) => rows.map((r) => { const o = { id: newId() }; keys.forEach((k, i) => { o[k] = r[i]; }); return putRow(db, name, o); });
  const jobs = [];
  if (!(await has('Menu'))) jobs.push(...add('Menu', ['label', 'parent', 'page', 'url', 'icon', 'button', 'order', 'status'], [
    ['หน้าแรก', '', '', '/', 'fa-house', false, 1, 'published'],
    ['เกี่ยวกับโรงเรียน', '', '', '/about', 'fa-circle-info', false, 2, 'published'],
    ['ข่าวประชาสัมพันธ์', '', '', '/news', 'fa-bullhorn', false, 3, 'published'],
    ['บุคลากร', '', '', '/teachers', 'fa-chalkboard-user', false, 4, 'published'],
    ['กิจกรรม', '', '', '/activities', 'fa-images', false, 5, 'published'],
    ['ติดต่อโรงเรียน', '', '', '/contact', 'fa-phone', true, 6, 'published']]));
  if (!(await has('Programs'))) jobs.push(...add('Programs', ['badge', 'title', 'description', 'order', 'status'], [
    ['ม.1 - ม.3', 'มัธยมศึกษาตอนต้น', 'ปูพื้นฐานความรู้รอบด้าน เสริมทักษะการคิดวิเคราะห์ (ข้อความตัวอย่าง)', 1, 'published'],
    ['ม.4 - ม.6', 'มัธยมศึกษาตอนปลาย', 'แผนการเรียนหลากหลาย เตรียมความพร้อมสู่อุดมศึกษา (ข้อความตัวอย่าง)', 2, 'published'],
    ['พิเศษ', 'ห้องเรียนพิเศษ', 'ตัวอย่างหลักสูตรพิเศษ แก้ไขหรือลบได้ในโหมดแก้ไข', 3, 'published']]));
  if (!(await has('Links'))) jobs.push(...add('Links', ['title', 'kind', 'url', 'icon', 'image', 'description', 'order', 'status'], [
    ['สำนักงานคณะกรรมการการศึกษาขั้นพื้นฐาน (สพฐ.)', 'service', 'https://www.obec.go.th', 'fa-landmark', '', 'ข่าวและนโยบายจาก สพฐ.', 1, 'published'],
    ['ระบบ DMC', 'service', 'https://portal.bopp-obec.info', 'fa-database', '', 'ระบบจัดเก็บข้อมูลนักเรียนรายบุคคล', 2, 'published'],
    ['ระบบ SGS', 'service', 'https://sgs.bopp-obec.info/sgs', 'fa-square-poll-vertical', '', 'ระบบบริหารจัดการผลการเรียน', 3, 'published'],
    ['กลุ่มบริหารงานวิชาการ', 'work', '', 'fa-book-open', '', 'หลักสูตร การวัดผล งานทะเบียน', 1, 'published'],
    ['กลุ่มบริหารงานงบประมาณ', 'work', '', 'fa-coins', '', 'การเงิน พัสดุ แผนงาน', 2, 'published'],
    ['กลุ่มบริหารงานบุคคล', 'work', '', 'fa-users', '', 'บุคลากร กิจการนักเรียน', 3, 'published'],
    ['กลุ่มบริหารงานทั่วไป', 'work', '', 'fa-building', '', 'อาคารสถานที่ ประชาสัมพันธ์', 4, 'published']]));
  if (!(await has('Activities'))) jobs.push(...add('Activities', ['title', 'date', 'location', 'description', 'image', 'status'], [
    ['กีฬาสีสัมพันธ์ (ตัวอย่าง)', '2026-12-05', 'สนามกีฬาโรงเรียน', 'กิจกรรมตัวอย่างสำหรับทดสอบเว็บไซต์', img(3), 'published'],
    ['ค่ายวิทยาศาสตร์ (ตัวอย่าง)', '2026-11-20', 'ห้องปฏิบัติการวิทยาศาสตร์', 'กิจกรรมตัวอย่างสำหรับทดสอบเว็บไซต์', img(2), 'published']]));
  if (!(await has('Slides'))) jobs.push(...add('Slides', ['image', 'title', 'caption', 'link', 'btn', 'start', 'end', 'order', 'status'], [
    [img(1), 'ยินดีต้อนรับสู่เว็บไซต์ทดสอบ', 'สไลด์ตัวอย่าง แก้ไขได้ด้วยปุ่มดินสอ', '/about', 'เกี่ยวกับโรงเรียน', '', '', 1, 'published'],
    [img(3), 'เปิดรับสมัครนักเรียน (ตัวอย่าง)', 'ข้อความตัวอย่างบนสไลด์', '/contact', 'ติดต่อสอบถาม', '', '', 2, 'published']]));
  if (!(await has('Awards'))) jobs.push(...add('Awards', ['title', 'who', 'level', 'date', 'image', 'description', 'status'], [
    ['รางวัลโครงงานวิทยาศาสตร์ (ตัวอย่าง)', 'ทีมนักเรียน ม.5 (ตัวอย่าง)', 'ระดับจังหวัด / เขตพื้นที่', '2026-11-28', img(2), 'ข้อมูลตัวอย่างสำหรับทดสอบ', 'published'],
    ['รางวัลสถานศึกษาปลอดภัย (ตัวอย่าง)', 'โรงเรียน', 'ระดับภาค', '2026-10-15', img(3), 'ข้อมูลตัวอย่างสำหรับทดสอบ', 'published']]));
  if (!(await has('Newsletters'))) jobs.push(...add('Newsletters', ['title', 'date', 'image', 'pages', 'file', 'status'], [
    ['จดหมายข่าว ฉบับที่ 1 (ตัวอย่าง)', '2026-12-01', img(1), '', '', 'published']]));
  if (!(await has('Pages'))) jobs.push(...add('Pages', ['title', 'content', 'image', 'embed', 'status'], [
    ['ประวัติโรงเรียน', 'หน้านี้เป็นหน้าตัวอย่างที่สร้างจากเมนู "หน้าใหม่"\nแก้ไขเนื้อหาได้ในโหมดแก้ไข เพิ่มบล็อกรูป ตาราง ไฟล์ดาวน์โหลด หรือแบบฟอร์มได้', '', '', 'published']]));
  await Promise.all(jobs);
  await setKeys(db, { _seeded: new Date().toISOString() });
}

// ---------- ไฟล์ (R2) ----------
const bucket = (env) => env.FILES || env.BACKUP;
const B64 = (b64) => { const bin = atob(String(b64 || '').replace(/^data:[^,]*,/, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
async function putFile(env, user, origin, b64, mime, fname, max) {
  const b = bucket(env); if (!b) throw E('ยังไม่ได้ผูกที่เก็บไฟล์ (R2) กับระบบ', 503);
  const bytes = B64(b64);
  if (bytes.length > max) throw E(`ไฟล์ใหญ่เกิน ${Math.round(max / 1048576)} MB`);
  const ext = (str(fname).match(/\.([A-Za-z0-9]{1,5})$/) || [, mime.split('/')[1] || 'bin'])[1].toLowerCase().replace(/[^a-z0-9]/g, '');
  const key = `site/${Date.now().toString(36)}-${randomToken(9).replace(/[^A-Za-z0-9]/g, '')}.${ext}`;
  await b.put(key, bytes, { httpMetadata: { contentType: mime } });
  await run(env.DB, "INSERT INTO files (r2_key, filename, mime, size, entity, entity_id, uploaded_by) VALUES (?, ?, ?, ?, 'site', 'web', ?)",
    key, str(fname).replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || 'file', mime, bytes.length, user.id);
  return `${origin}/api/site/file/${key}`;
}
export async function serveFile(env, key) {
  if (!/^site\/[a-z0-9]+-[A-Za-z0-9]+\.[a-z0-9]{1,5}$/.test(key)) throw E('ไม่พบไฟล์', 404);
  const f = await one(env.DB, "SELECT filename, mime FROM files WHERE r2_key = ? AND entity = 'site'", key);
  const b = bucket(env);
  const obj = f && b ? await b.get(key) : null;
  if (!obj) throw E('ไม่พบไฟล์', 404);
  const mime = f.mime || 'application/octet-stream';
  const inline = /^image\/(jpeg|png|webp|gif)$|^application\/pdf$/.test(mime);
  return new Response(obj.body, { headers: {
    'content-type': mime, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
  } });
}

// ---------- แบบฟอร์มในหน้าเว็บ ----------
async function pageForm(db, pageId, key) {
  const pg = (await readRows(db, 'Pages')).find((x) => str(x.id) === str(pageId));
  if (!pg || str(pg.content).indexOf('[[blocks]]') !== 0) return null;
  let blocks = []; try { blocks = JSON.parse(str(pg.content).slice(10)); } catch { blocks = []; }
  const b = (blocks || []).find((x) => x && x.t === 'form' && str(x.key) === str(key));
  return b ? { page: pg, form: b } : null;
}

// ---------- สถิติผู้เข้าชม ----------
async function visitStats(db) {
  const t = todayTH(), y = todayTH(new Date(Date.now() - 864e5));
  const dow = new Date(Date.parse(t + 'T00:00:00Z')).getUTCDay();
  const wk = todayTH(new Date(Date.parse(t + 'T05:00:00Z') - dow * 864e5));
  const r = await one(db, `SELECT COALESCE(SUM(count),0) AS total,
      COALESCE(SUM(CASE WHEN on_date = ? THEN count END),0) AS today, COALESCE(SUM(CASE WHEN on_date = ? THEN count END),0) AS yesterday,
      COALESCE(SUM(CASE WHEN on_date >= ? AND on_date <= ? THEN count END),0) AS week,
      COALESCE(SUM(CASE WHEN substr(on_date,1,7) = ? THEN count END),0) AS month, COALESCE(SUM(CASE WHEN substr(on_date,1,4) = ? THEN count END),0) AS year
    FROM site_visits`, t, y, wk, t, t.slice(0, 7), t.slice(0, 4));
  return { today: r.today, yesterday: r.yesterday, week: r.week, month: r.month, year: r.year, total: r.total };
}

// ---------- คำสั่งสาธารณะ ----------
const PUBLIC = {
  async webAuth(c) { return (await editor(c.env, c.req)) ? 'session' : ''; },
  getSiteData: (c) => buildSite(c.env, c.origin, false),
  async getNewsItem(c, id) {
    const n = await one(c.env.DB, `SELECT ${NEWS_COLS} FROM news WHERE id = ? AND status = 'published' AND web_title IS NOT NULL AND recipients_only = 0 AND audience IN ('public','both')`, Number(id) || 0);
    if (!n) throw E('ไม่พบข่าวนี้', 404);
    await run(c.env.DB, 'UPDATE news SET web_views = web_views + 1 WHERE id = ?', n.id);
    const o = newsObj({ ...n, web_status: 'approved' }, false); o.views++; return o;
  },
  async getPage(c, id) {
    const pg = (await readRows(c.env.DB, 'Pages')).find((x) => str(x.id) === str(id));
    if (!pg || (pg.status === 'draft' && !(await editor(c.env, c.req)))) throw E('ไม่พบหน้านี้', 404);
    return pg;
  },
  async submitContact(c, d) {
    d = d || {}; if (d.website) return { ok: true };
    const name = str(d.name).trim().slice(0, 100), contact = str(d.email).trim().slice(0, 120), message = str(d.message).trim().slice(0, 2000);
    if (!name || !contact || message.length < 5) throw E('กรุณากรอกข้อมูลให้ครบถ้วน');
    const n = await one(c.env.DB, "SELECT COUNT(*) AS n FROM site_messages WHERE created_at >= datetime('now', '-1 day')");
    if (n.n >= 100) throw E('ระบบรับข้อความหนาแน่น กรุณาลองใหม่ภายหลัง', 429);
    await run(c.env.DB, 'INSERT INTO site_messages (sender_name, sender_contact, body) VALUES (?, ?, ?)', name, contact, message);
    return { ok: true };
  },
  async submitForm(c, pageId, key, d) {
    d = d || {}; if (d.hp) return { ok: true };
    const db = c.env.DB;
    const n = await one(db, "SELECT COUNT(*) AS n FROM site_formdata WHERE page_id = ? AND at >= datetime('now', '-1 minute')", str(pageId));
    if (n.n > 40) throw E('มีการส่งข้อมูลจำนวนมาก กรุณาลองใหม่ในอีกสักครู่', 429);
    const f = await pageForm(db, pageId, key);
    if (!f || f.page.status === 'draft') throw E('ไม่พบแบบฟอร์มนี้', 404);
    const vals = d.values || {}, out = [];
    (f.form.items || []).forEach((q, i) => {
      const lab = str(q.l || 'ข้อ ' + (i + 1)), v = str(vals['q' + i]).trim().slice(0, 3000);
      if (q.req && !v) throw E('กรุณากรอก: ' + lab);
      if (v && q.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw E('อีเมลไม่ถูกต้อง: ' + lab);
      out.push([lab, v]);
    });
    await run(db, 'INSERT INTO site_formdata (page_id, page, form, fkey, data) VALUES (?, ?, ?, ?, ?)', str(pageId), str(f.page.title), str(f.form.h || 'แบบฟอร์ม'), str(key), JSON.stringify(out));
    return { ok: true, msg: str(f.form.done || 'ส่งข้อมูลเรียบร้อย ขอบคุณค่ะ') };
  },
  async visitHit(c) {
    await run(c.env.DB, 'INSERT INTO site_visits (on_date, count) VALUES (?, 1) ON CONFLICT(on_date) DO UPDATE SET count = count + 1', todayTH());
    return visitStats(c.env.DB);
  },
  visitStats: (c) => visitStats(c.env.DB),
  staffPhoto: () => '',   // รูปบุคลากรเป็นลิงก์ https อยู่แล้ว (ต้นฉบับใช้ดึงรูปจาก Drive ที่ไม่ได้แชร์)
  login() { throw E('เข้าสู่ระบบ ActionsTrue26 ด้วยบัญชีเจ้าหน้าที่เว็บไซต์ หรือผู้บริหารก่อน แล้วเปิดหน้านี้อีกครั้ง'); },
  logout: () => true,     // ออกจากโหมดแก้ไขเท่านั้น ไม่ออกจากระบบหลัก
};

// ---------- คำสั่งผู้แก้เว็บ (อาร์กิวเมนต์แรก = token เดิม ไม่ใช้ ตรวจจากคุกกี้เข้าระบบแทน) ----------
const ADMIN = {
  async adminInit(c) {
    const db = c.env.DB;
    const [news, teachers, acts, msgs] = await Promise.all([readNews(db, true), readRows(db, 'Teachers'), readRows(db, 'Activities'),
      one(db, "SELECT COUNT(*) AS n FROM site_messages WHERE status = 'new'")]);
    return { schema: SCHEMA, dyn: await dynLists(db), settingsFields: SETTINGS_FIELDS, settings: await readSettings(db, c.origin),
      stats: { news: news.length, views: news.reduce((s, n) => s + (Number(n.views) || 0), 0), teachers: teachers.length, activities: acts.length, newMessages: msgs.n } };
  },
  adminSiteData: (c) => buildSite(c.env, c.origin, true),
  async adminList(c, name) {
    checkName(name);
    const rows = name === 'News' ? await readNews(c.env.DB, true) : name === 'Messages' ? await readMessages(c.env.DB) : await readRows(c.env.DB, name);
    return SCHEMA[name].sortBy === 'order' ? rows.sort(byOrder) : rows.sort(byDateDesc);
  },
  async adminSave(c, name, rec) {
    checkName(name); rec = rec || {};
    const db = c.env.DB;
    if (name === 'News') return saveNews(c.env, c.user, rec);
    if (name === 'Messages') {
      const st = { new: 'new', read: 'read', done: 'closed' }[rec.status];
      if (!st) throw E('สถานะไม่ถูกต้อง');
      const r = await run(db, 'UPDATE site_messages SET status = ? WHERE id = ?', st, Number(rec.id) || 0);
      if (!r.meta.changes) throw E('ไม่พบข้อความ', 404);
      return (await readMessages(db)).find((m) => m.id === str(rec.id));
    }
    const sc = SCHEMA[name];
    const old = rec.id ? (await readRows(db, name)).find((x) => str(x.id) === str(rec.id)) : null;
    const obj = old ? { ...old } : { id: newId() };
    const oldContent = str(obj.content);
    for (const f of sc.fields) {
      if (!(f.k in rec)) continue;
      let v = rec[f.k];
      if (f.t === 'bool') v = !!v;
      else if (f.t === 'number') v = v === '' || v == null ? '' : Number(v);
      else {
        v = str(v); const lim = name === 'Pages' && f.k === 'content' ? 49000 : 20000;
        if (v.length > lim) { if (lim > 20000) throw E('เนื้อหาหน้านี้ยาวเกินไป (' + v.length + ' ตัวอักษร) — แบ่งเป็นหลายหน้า หรือลดจำนวนบล็อก'); v = v.slice(0, lim); }
      }
      if (f.req && (v === '' || v == null)) throw E('กรุณากรอก: ' + f.l);
      obj[f.k] = v;
    }
    if (!old) for (const f of sc.fields) if (f.req && !obj[f.k]) throw E('กรุณากรอก: ' + f.l);
    if (name === 'Menu') {
      if (obj.parent && str(obj.parent) === str(obj.id)) obj.parent = '';
      if (obj.url && !/^(https?:\/\/|\/)/i.test(str(obj.url))) throw E('ลิงก์ต้องขึ้นต้นด้วย https:// (ภายนอก) หรือ / (หน้าในเว็บ)');
    }
    if (name === 'Pages' && obj.embed && !/^https:\/\//i.test(str(obj.embed))) throw E('ลิงก์ฝังต้องขึ้นต้นด้วย https://');
    if (name === 'Pages' && old && 'content' in rec && oldContent !== str(obj.content)) {
      await run(db, 'INSERT INTO site_revisions (kind, ref, title, content, by_user) VALUES (?, ?, ?, ?, ?)', 'Pages', str(obj.id), str(old.title), oldContent.slice(0, 49000), c.user.id);
      await run(db, 'DELETE FROM site_revisions WHERE ref = ? AND id NOT IN (SELECT id FROM site_revisions WHERE ref = ? ORDER BY id DESC LIMIT 25)', str(obj.id), str(obj.id));
    }
    if (sc.fields.some((f) => f.k === 'date') && !obj.date) obj.date = todayTH();
    if (sc.fields.some((f) => f.k === 'status') && !obj.status) obj.status = 'published';
    await putRow(db, name, obj);
    if (name === 'Slides' && !old) await slideSeqAdd(db, str(obj.id));
    await audit(db, c.user.id, 'site.save', 'site_rows', null, undefined, { sheet: name, id: obj.id });
    return { ...obj, updated: todayTH() };
  },
  async adminDelete(c, name, id) {
    checkName(name); id = str(id);
    const db = c.env.DB;
    if (name === 'News') {
      const n = await one(db, "SELECT id, source FROM news WHERE id = ? AND status <> 'archived'", Number(id) || 0);
      if (!n) return true;
      await run(db, n.source === 'site'
        ? "UPDATE news SET status = 'archived', web_status = NULL, web_title = NULL, web_body = NULL, updated_at = datetime('now') WHERE id = ?"
        : "UPDATE news SET web_status = NULL, web_title = NULL, web_body = NULL, web_note = NULL WHERE id = ?", n.id);
    } else if (name === 'Messages') {
      await run(db, 'DELETE FROM site_messages WHERE id = ?', Number(id) || 0);
    } else {
      if (name === 'Menu') {
        for (const m of (await readRows(db, 'Menu')).filter((m) => str(m.parent) === id)) await putRow(db, 'Menu', { ...m, parent: '' });
      }
      if (name === 'Pages') await db.batch((await readRows(db, 'Menu')).filter((m) => str(m.page) === id).map((m) => db.prepare('DELETE FROM site_rows WHERE id = ?').bind(m.id)).concat([db.prepare('SELECT 1')]));
      await run(db, 'DELETE FROM site_rows WHERE id = ? AND sheet = ?', id, name);
    }
    await audit(db, c.user.id, 'site.delete', 'site_rows', null, undefined, { sheet: name, id });
    return true;
  },
  async adminSaveSettings(c, obj) {
    obj = obj || {};
    const upd = {};
    for (const f of SETTINGS_FIELDS) if (f.k in obj) upd[f.k] = str(obj[f.k]).slice(0, 5000);
    for (const k of ['logo', 'heroImage', 'contactImage', 'dirImage', 'facebook', 'mapUrl', 'calendarUrl', 'actionsUrl']) {
      if (upd[k] && !/^https?:\/\//i.test(upd[k])) throw E('ลิงก์ต้องขึ้นต้นด้วย https://');
    }
    if (Object.keys(upd).length) await setKeys(c.env.DB, upd);
    await audit(c.env.DB, c.user.id, 'site.settings', 'settings', null, undefined, { keys: Object.keys(upd) });
    return readSettings(c.env.DB, c.origin);
  },
  async adminUpload(c, b64, mime, fname) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(str(mime))) throw E('รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WebP, GIF)');
    return putFile(c.env, c.user, c.origin, b64, str(mime), fname || 'image', 6 * 1024 * 1024);
  },
  async adminUploadFile(c, b64, mime, fname) {
    const ok = /^(application\/(pdf|msword|zip|x-zip-compressed|vnd\.openxmlformats-officedocument\.[\w.]+|vnd\.ms-(excel|powerpoint))|image\/(jpeg|png|webp|gif)|text\/plain)$/;
    if (!ok.test(str(mime))) throw E('รองรับ PDF, Word, Excel, PowerPoint, ZIP, รูปภาพ และ TXT');
    return putFile(c.env, c.user, c.origin, b64, str(mime), fname || 'file', 15 * 1024 * 1024);
  },
  async adminReorder(c, name, ids) {
    checkName(name);
    ids = (Array.isArray(ids) ? ids : []).map(String).slice(0, 500);
    const db = c.env.DB;
    if (name === 'Pages') { await setKeys(db, { pageOrder: ids.join(',') }); return true; }
    if (!SCHEMA[name].fields.some((f) => f.k === 'order')) throw E('รายการนี้จัดลำดับไม่ได้');
    for (const r of await readRows(db, name)) { const p = ids.indexOf(str(r.id)); if (p > -1) await putRow(db, name, { ...r, order: p + 1 }); }
    return true;
  },
  async adminSlideNews(c, id, on) {
    id = str(id); if (!id) throw E('ไม่พบข่าว');
    const db = c.env.DB, st = await readSettings(db);
    const ids = listKey(st, 'slideNews').filter((x) => x !== id);
    if (on) ids.unshift(id);
    await setKeys(db, { slideNews: ids.slice(0, 20).join(',') });
    if (on) await slideSeqAdd(db, 'news:' + id);
    return listKey(await readSettings(db), 'slideNews');
  },
  async adminSlidePin(c, key, on) {
    key = str(key).replace(/[^A-Za-z0-9:_-]/g, ''); if (!key) throw E('ไม่พบสไลด์');
    const db = c.env.DB, L = listKey(await readSettings(db), 'slidePin').filter((x) => x !== key);
    if (on) L.unshift(key);
    await setKeys(db, { slidePin: L.join(',') });
    return true;
  },
  async adminStaffHide(c, k, on) {
    k = str(k).replace(/[^A-Za-z0-9_-]/g, ''); if (!k) throw E('ไม่พบรายการ');
    const db = c.env.DB, ids = listKey(await readSettings(db), 'staffHidden').filter((x) => x !== k);
    if (on) ids.push(k);
    await setKeys(db, { staffHidden: ids.join(',') });
    return true;
  },
  async adminRevisions(c, id) {
    return (await all(c.env.DB, 'SELECT id, at, ref, title, length(content) AS len FROM site_revisions WHERE ref = ? ORDER BY id DESC LIMIT 25', str(id)))
      .map((r) => ({ row: r.id, time: new Date(r.at.replace(' ', 'T') + 'Z').toISOString(), id: r.ref, title: r.title || '', len: r.len || 0 }));
  },
  async adminRevisionGet(c, row, id) {
    const r = await one(c.env.DB, 'SELECT ref, content FROM site_revisions WHERE id = ?', Number(row) || 0);
    if (!r || r.ref !== str(id)) throw E('ไม่พบเวอร์ชันนี้');
    return str(r.content);
  },
  async adminFormData(c, pageId, key) {
    return (await all(c.env.DB, 'SELECT at, data FROM site_formdata WHERE page_id = ? AND fkey = ? ORDER BY id DESC LIMIT 2000', str(pageId), str(key)))
      .map((r) => { let a = []; try { a = JSON.parse(r.data); } catch { a = []; } return { time: new Date(r.at.replace(' ', 'T') + 'Z').toISOString(), a }; });
  },
  async adminHomeLayout(c, order, hidden) {
    const clean = (a) => (Array.isArray(a) ? a : []).map((x) => str(x).replace(/[^a-z]/g, '')).filter(Boolean).join(',');
    await setKeys(c.env.DB, { homeOrder: clean(order), homeHidden: clean(hidden) });
    return readSettings(c.env.DB, c.origin);
  },
};

async function dynLists(db) {
  const [menu, pages] = await Promise.all([readRows(db, 'Menu'), readRows(db, 'Pages')]);
  return {
    menuParents: [{ v: '', l: '— เมนูหลัก (ไม่อยู่ภายใต้เมนูใด) —' }].concat(menu.filter((m) => !m.parent).sort(byOrder).map((m) => ({ v: m.id, l: m.label }))),
    pages: [{ v: '', l: '— ไม่เลือก —' }].concat(pages.map((p) => ({ v: p.id, l: p.title }))),
  };
}

// POST /api/site/rpc/<fn>  body: [arg1, arg2, ...]  → { r: ผลลัพธ์ } หรือ { error }
export async function rpc(env, req, url, fn) {
  if (req.headers.get('x-at26') !== '1') throw E('คำขอไม่ถูกต้อง', 403);
  let args = [];
  try { args = await req.json(); } catch { throw E('คำขอไม่ถูกต้อง'); }
  if (!Array.isArray(args)) throw E('คำขอไม่ถูกต้อง');
  const c = { env, req, origin: url.origin };
  if (Object.prototype.hasOwnProperty.call(PUBLIC, fn)) return json({ r: await PUBLIC[fn](c, ...args) }, 200, { 'cache-control': 'no-store' });
  if (Object.prototype.hasOwnProperty.call(ADMIN, fn)) {
    c.user = await editor(env, req);
    if (!c.user) throw SESSION();
    return json({ r: await ADMIN[fn](c, ...args.slice(1)) }, 200, { 'cache-control': 'no-store' });
  }
  throw E('ไม่พบคำสั่งนี้', 404);
}
