// ส่งออกหน้าจอเป็น รูปภาพ / PDF / พิมพ์ (แบบระบบเดิม: html2canvas + jsPDF โหลดเมื่อกดใช้ครั้งแรก)
// และไฟล์ตัวอย่างสำหรับนำเข้าข้อมูล (CSV UTF-8 เปิดด้วย Excel / Google Sheets ได้)

const LIBS = {
  h2c: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
};
const loaded = {};
const load = (src) => (loaded[src] ||= new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = src;
  s.onload = res;
  s.onerror = () => { delete loaded[src]; rej(new Error('โหลดตัวช่วยส่งออกไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่')); };
  document.head.appendChild(s);
}));

const stamp = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, '');
const safeName = (n) => String(n || 'actions').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'actions';

function saveBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

async function capture(el) {
  await load(LIBS.h2c);
  document.body.classList.add('exporting');
  try {
    return await window.html2canvas(el, {
      scale: Math.min(2, window.devicePixelRatio || 2),
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      windowWidth: Math.max(el.scrollWidth, 360),
      ignoreElements: (n) => n.classList && (n.classList.contains('noexport') || n.classList.contains('xbar')),
    });
  } finally {
    document.body.classList.remove('exporting');
  }
}

export async function exportImage(el, name) {
  const canvas = await capture(el);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  saveBlob(blob, `${safeName(name)} ${stamp()}.png`);
}

export async function exportPdf(el, name) {
  const canvas = await capture(el);
  await load(LIBS.pdf);
  const { jsPDF } = window.jspdf;
  const landscape = canvas.width > canvas.height * 1.15;
  const doc = new jsPDF({ orientation: landscape ? 'l' : 'p', unit: 'mm', format: 'a4', compress: true });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 8;
  const w = pw - m * 2;
  const pxPerMm = canvas.width / w;
  const pageH = Math.floor((ph - m * 2) * pxPerMm);
  // ยาวเกิน 1 หน้า: ตัดเป็นหลายหน้า
  for (let y = 0, p = 0; y < canvas.height; y += pageH, p++) {
    const h = Math.min(pageH, canvas.height - y);
    const part = document.createElement('canvas');
    part.width = canvas.width;
    part.height = h;
    part.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (p) doc.addPage();
    doc.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', m, m, w, h / pxPerMm);
  }
  doc.save(`${safeName(name)} ${stamp()}.pdf`);
}

// ปุ่มชุดเดียวใช้ทุกหน้า: <div class="xbar" data-xt="#id" data-xname="ชื่อไฟล์">
export const xbar = (target, name, { print = true } = {}) => `
  <div class="xbar noprint" data-xt="${target}" data-xname="${String(name).replace(/"/g, '')}">
    <button type="button" class="ghost" data-x="png">🖼️ รูปภาพ</button>
    <button type="button" class="ghost" data-x="pdf">📄 PDF</button>
    ${print ? '<button type="button" class="ghost" data-x="print">🖨️ พิมพ์</button>' : ''}
  </div>`;

export function installExport(toast) {
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('.xbar [data-x]');
    if (!b) return;
    const bar = b.closest('.xbar');
    const el = document.querySelector(bar.dataset.xt) || document.querySelector('#app');
    const name = bar.dataset.xname || document.title;
    if (b.dataset.x === 'print') return print();
    const label = b.textContent;
    b.disabled = true;
    b.textContent = 'กำลังสร้าง…';
    try {
      if (b.dataset.x === 'png') await exportImage(el, name);
      else await exportPdf(el, name);
    } catch (err) {
      toast.err(err.message || 'ส่งออกไม่สำเร็จ');
    } finally {
      b.disabled = false;
      b.textContent = label;
    }
  });
}

// ---------- ไฟล์ตัวอย่างสำหรับนำเข้า ----------
export const TEMPLATES = {
  students: {
    file: 'ไฟล์ตัวอย่าง นักเรียน',
    head: ['เลขประจำตัว', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'เพศ', 'ชั้น', 'ห้อง', 'เลขที่'],
    rows: [
      ['10001', 'เด็กชาย', 'ตัวอย่าง', 'ใจดี', 'ชาย', 'ม.1', '1', '1'],
      ['10002', 'เด็กหญิง', 'ตัวอย่าง', 'รักเรียน', 'หญิง', 'ม.1', '1', '2'],
      ['10003', 'นาย', 'ตัวอย่าง', 'มีสุข', 'ชาย', 'ม.4', '2', '1'],
      ['10004', 'นางสาว', 'ตัวอย่าง', 'สดใส', 'หญิง', 'ม.4', '2', '2'],
    ],
    help: 'เลขประจำตัว ชื่อ นามสกุล ชั้น ห้อง ต้องมี · ชั้นเขียนได้ทั้ง ม.1 / มัธยมศึกษาปีที่ 1 / ป.3 / อ.2 · ไฟล์จาก DMC ใช้ได้ถ้ามีหัวตารางเหล่านี้',
  },
  staff: {
    file: 'ไฟล์ตัวอย่าง ครูและบุคลากร',
    head: ['ชื่อ-สกุล', 'อีเมล', 'รหัสครู', 'ครูประจำชั้น', 'ตำแหน่ง', 'กลุ่มสาระ', 'โทร', 'บทบาท'],
    rows: [
      ['นายตัวอย่าง ผู้บริหาร', 'director@example.com', 'T900', '', 'ผู้อำนวยการ', '', '', 'ผู้บริหาร'],
      ['นางตัวอย่าง ใจดี', 'teacher1@example.com', 'T001', 'ม.1/1', 'ครู', 'คณิตศาสตร์', '', ''],
      ['นายตัวอย่าง รักสอน', 'teacher2@example.com', 'T002', 'ม.4/2', 'ครูชำนาญการ', 'ภาษาไทย', '', 'ตารางสอน'],
      ['นางสาวตัวอย่าง มีวินัย', 'teacher3@example.com', 'T003', '', 'ครู', 'กิจการนักเรียน', '', 'กิจการนักเรียน, เช็คสาย'],
    ],
    help: 'ชื่อ-สกุล และอีเมล ต้องมี · รหัสครูใช้เข้าระบบและใช้ในตารางสอน · บทบาท: ผู้บริหาร, ตารางสอน, ทะเบียน, กิจการนักเรียน, เช็คสาย, อนุมัติความดี (ใส่ได้หลายอย่าง คั่นด้วยจุลภาค)',
  },
  dmc: {
    file: 'ไฟล์ตัวอย่าง ข้อมูล DMC',
    head: ['เลขประจำตัวนักเรียน', 'เลขประจำตัวประชาชน', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'วันเกิด', 'ศาสนา', 'ที่อยู่ปัจจุบัน', 'ชื่อบิดา', 'ชื่อมารดา', 'ผู้ปกครอง', 'ความด้อยโอกาส'],
    rows: [
      ['10001', '1000000000001', 'เด็กชาย', 'ตัวอย่าง', 'ใจดี', '01/05/2556', 'พุทธ', '1 หมู่ 1 ต.ตัวอย่าง', 'นายตัวอย่าง ใจดี', 'นางตัวอย่าง ใจดี', 'มารดา', ''],
      ['10002', '1000000000002', 'เด็กหญิง', 'ตัวอย่าง', 'รักเรียน', '15/08/2556', 'พุทธ', '2 หมู่ 3 ต.ตัวอย่าง', 'นายตัวอย่าง รักเรียน', 'นางตัวอย่าง รักเรียน', 'บิดา', 'ยากจน'],
    ],
    help: 'ใช้ไฟล์ที่ส่งออกจากระบบ DMC ได้ทันที (คอลัมน์อื่นที่มีมาก็เก็บไว้ทั้งหมด) · ต้องมีเลขประจำตัวนักเรียนที่ตรงกับในระบบ · วันเกิดแบบ วัน/เดือน/ปี พ.ศ.',
  },
  timetable: {
    file: 'ไฟล์ตัวอย่าง ตารางสอน',
    head: ['ภาคเรียน', 'วัน', 'คาบ', 'รหัสครู', 'ชื่อครู', 'รหัสวิชา', 'ชื่อวิชา', 'กลุ่มสาระ', 'ชั้นเรียน', 'ห้องเรียน/สถานที่', 'ประเภทคาบ', 'หมายเหตุ'],
    rows: [
      ['1/2570', 'จันทร์', '1', 'T001', 'นางตัวอย่าง ใจดี', 'ค21101', 'คณิตศาสตร์', 'คณิตศาสตร์', 'ม.1/1', '', 'สอน', ''],
      ['1/2570', 'จันทร์', '2', 'T001', 'นางตัวอย่าง ใจดี', 'ค21101', 'คณิตศาสตร์', 'คณิตศาสตร์', 'ม.1/1', '', 'สอน', ''],
      ['1/2570', 'อังคาร', '3', 'T002', 'นายตัวอย่าง รักสอน', 'ท31101', 'ภาษาไทย', 'ภาษาไทย', 'ม.4/2', 'ห้อง 421', 'สอน', ''],
      ['1/2570', 'พุธ', '5', 'T003', 'นางสาวตัวอย่าง มีวินัย', 'ก21901', 'แนะแนว', 'กิจกรรมพัฒนาผู้เรียน', 'ม.1/1', '', 'กิจกรรม', ''],
    ],
    help: 'แถวละ 1 คาบ · ภาคเรียน เช่น 1/2570 ต้องตรงกับภาคปัจจุบัน (เว้นว่างได้) · วัน = จันทร์–ศุกร์ หรือ 1–5 · รหัสครูหรือชื่อครูต้องตรงกับที่นำเข้าไว้ · ชั้นเรียน เช่น ม.4/2 · ห้องเรียน/สถานที่ เว้นว่างได้ · กลุ่มสาระ ประเภทคาบ หมายเหตุ ใช้ตรวจทาน ระบบไม่ได้นำไปใช้',
  },
};

const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function downloadTemplate(key) {
  const t = TEMPLATES[key];
  const text = [t.head, ...t.rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  // BOM ให้ Excel อ่านภาษาไทยถูก
  saveBlob(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }), `${t.file}.csv`);
}

// ส่งออกตารางเป็น CSV (เปิดด้วย Excel/Google Sheets ภาษาไทยถูก)
export function downloadCSV(name, rows) {
  const text = rows.map((r) => r.map((v) => csvCell(v ?? '')).join(',')).join('\r\n') + '\r\n';
  saveBlob(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }), `${safeName(name)}.csv`);
}

export const templateBox = (key) => {
  const t = TEMPLATES[key];
  return `<div class="tpl">
    <div class="tpl-hd"><b>📥 ไฟล์ตัวอย่าง</b><button type="button" class="soft" data-tpl="${key}">ดาวน์โหลด ${t.file.replace('ไฟล์ตัวอย่าง ', '')} (.csv)</button></div>
    <div class="scroll"><table class="tpl-t"><thead><tr>${t.head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${t.rows.slice(0, 2).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="tiny muted">${t.help}<br>กรอกต่อจากแถวตัวอย่าง (ลบแถวตัวอย่างออก) แล้ว <b>บันทึกเป็น CSV UTF-8</b> · Google Sheets: ไฟล์ → ดาวน์โหลด → CSV</p>
  </div>`;
};

export function installTemplates() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tpl]');
    if (b) downloadTemplate(b.dataset.tpl);
  });
}
