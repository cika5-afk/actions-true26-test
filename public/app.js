// ActionsTrue26 หน้าเว็บ (PWA) — ไม่ต้อง build ใช้ JavaScript ล้วน
import { install } from './school.js?v=0.6.6';
import { install as installCheck } from './check.js?v=0.6.6';
import { installExport, installTemplates, templateBox, xbar, downloadCSV } from './export.js?v=0.6.6';
import { install as installGood } from './good.js?v=0.6.6';
import { install as installGate } from './gate.js?v=0.6.6';
import { install as installStats } from './stats.js?v=0.6.6';
import { install as installMyclass } from './myclass.js?v=0.6.6';
import { install as installOffice } from './office.js?v=0.6.6';
import { install as installGrades } from './grades.js?v=0.6.6';
import { install as installTtEdit } from './ttedit.js?v=0.6.6';
import { install as installChat } from './chat.js?v=0.6.6';
import { makeAdminBackup } from './backup.js?v=0.6.6';
import { install as installHeart } from './heart.js?v=0.6.6';
import { install as installSlip } from './slip.js?v=0.6.6';
import { install as installMore } from './more.js?v=0.6.6';
import { install as installExtra } from './extra.js?v=0.6.6';
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const state = { me: null, settings: null, status: null };

// ---------- สถานะรอ (ทุกปุ่มที่ส่งข้อมูลหรือรอเซิร์ฟเวอร์) ----------
// จำปุ่ม/ช่องที่ผู้ใช้เพิ่งกด แล้วให้ api() ใส่สถานะ "กำลังทำงาน" ที่ตัวนั้นจนกว่าเซิร์ฟเวอร์ตอบ
// และแถบความคืบหน้าบนสุดของจอสำหรับทุกคำขอที่ช้ากว่า 0.25 วินาที
const ACT = 'button, a.btn, .btn, [role=button], input[type=submit], input[type=button], input[type=checkbox], input[type=radio], select, .chip, .tile';
let trigger = null;
const remember = (ev) => {
  const el = ev.type === 'submit' ? ev.target.querySelector('button[type=submit], button:not([type])') || ev.target : ev.target.closest?.(ACT);
  if (!el) return;
  if (el.classList.contains('is-busy')) { ev.preventDefault(); ev.stopImmediatePropagation(); return; } // กดซ้ำระหว่างรอไม่ได้
  trigger = { el, at: Date.now() };
};
document.addEventListener('click', remember, true);
document.addEventListener('submit', remember, true);
document.addEventListener('change', remember, true);
// งานที่เขียนข้อมูลยอมให้รอยืนยัน (confirm) ได้ 8 วินาที · งานอ่านต้องเกิดทันทีหลังกด
function takeTrigger(write) {
  if (!trigger || !trigger.el.isConnected) return null;
  return Date.now() - trigger.at <= (write ? 8000 : 1200) ? trigger.el : null;
}
function busyOn(el) {
  if (!el) return;
  if (!el._busy) {
    el._busy = 0;
    el._wasDisabled = el.disabled;
    el.classList.add('is-busy');
    el.setAttribute('aria-busy', 'true');
    if ('disabled' in el && el.tagName !== 'A') el.disabled = true;
  }
  el._busy++;
}
function busyOff(el) {
  if (!el || !el._busy) return;
  if (--el._busy) return;
  el.classList.remove('is-busy');
  el.removeAttribute('aria-busy');
  if ('disabled' in el && el.tagName !== 'A') el.disabled = !!el._wasDisabled;
}
let pending = 0, barTimer = null;
function netStart() {
  if (pending++ === 0) barTimer = setTimeout(() => document.body.classList.add('net-busy'), 250);
}
function netEnd() {
  if (--pending > 0) return;
  pending = 0;
  clearTimeout(barTimer);
  document.body.classList.remove('net-busy');
}
// ลิงก์ดาวน์โหลดไฟล์จาก /api (Excel CSV สำรองข้อมูล) ใช้เวลาหลายวินาที: โหลดในหน้าเดิมพร้อมแสดงการรอ
document.addEventListener('click', async (ev) => {
  const a = ev.target.closest?.('a[href^="/api/"]');
  if (!a || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
  const href = a.getAttribute('href');
  if (href.startsWith('/api/auth/')) { busyOn(a); return; } // ไปหน้าเข้าระบบ Google: แสดงการรอจนเปลี่ยนหน้า
  ev.preventDefault();
  if (a.classList.contains('is-busy')) return;
  busyOn(a); netStart();
  try {
    const res = await fetch(href, { credentials: 'same-origin' });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `ดาวน์โหลดไม่สำเร็จ (${res.status})`); }
    const cd = res.headers.get('content-disposition') || '';
    const star = cd.match(/filename\*=UTF-8''([^;]+)/i), plain = cd.match(/filename="?([^";]+)"?/i);
    const name = star ? decodeURIComponent(star[1]) : plain ? plain[1] : href.split('/').pop().split('?')[0];
    const url = URL.createObjectURL(await res.blob());
    const tmp = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(tmp); tmp.click(); tmp.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    toast.err(e.message);
  } finally {
    busyOff(a); netEnd();
  }
});

// ---------- เรียก API ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, path, body) {
  const el = takeTrigger(method !== 'GET');
  busyOn(el); netStart();
  const read = method === 'GET';
  try {
    // คำขออ่านที่หลุดหรือเซิร์ฟเวอร์ตอบ 502/503/504 ลองใหม่ให้เอง 1 ครั้ง คำขอบันทึกไม่ลองซ้ำ กันบันทึกซ้ำ
    for (let attempt = 1; ; attempt++) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), read ? 30000 : 60000);
      let res;
      try {
        res = await fetch(path, {
          method,
          headers: { 'content-type': 'application/json', 'x-at26': '1' },
          body: body === undefined ? undefined : JSON.stringify(body),
          credentials: 'same-origin',
          signal: ctl.signal,
        });
      } catch (e) {
        if (e.name === 'AbortError') {
          e.message = read
            ? 'ระบบตอบช้าเกินไป ลองใหม่อีกครั้ง'
            : 'ระบบตอบช้าเกินไป กรุณาตรวจดูว่าบันทึกแล้วหรือยังก่อนกดซ้ำ';
          e.timeout = true;
          throw e;
        }
        if (read && attempt < 2 && navigator.onLine) { await sleep(700); continue; }
        throw e;
      } finally {
        clearTimeout(timer);
      }
      if (read && attempt < 2 && [502, 503, 504].includes(res.status)) { await sleep(900); continue; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = new Error(data.error || `เกิดข้อผิดพลาด (${res.status})`);
        e.status = res.status;
        throw e;
      }
      return data;
    }
  } catch (e) {
    if (!e.status && !e.timeout) {
      e.message = navigator.onLine ? 'เชื่อมต่อระบบไม่ได้ ลองใหม่อีกครั้ง' : 'ไม่มีอินเทอร์เน็ต ลองใหม่เมื่อต่อเน็ตได้';
    }
    throw e;
  } finally {
    // งานหลายขั้น (เช่น นำเข้าทีละชุด แล้วโหลดข้อมูลใหม่) ใช้ปุ่มเดิมต่อได้ นับเวลาใหม่จากคำขอล่าสุด
    if (el && trigger?.el === el) trigger.at = Date.now();
    busyOff(el); netEnd();
  }
}
const GET = (p) => api('GET', p);

// ข้อความแจ้งสั้น ๆ: ข้อผิดพลาดค้างไว้ 9 วินาที แตะเพื่อปิดได้ (แบบระบบเดิม)
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('err', !!err);
  t.classList.add('show');
  t.onclick = () => { clearTimeout(t._h); t.classList.remove('show'); };
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), err ? 9000 : 3500);
}
toast.err = (msg) => toast(msg, true);

// กล่องถามยืนยันในหน้า แทนกล่องยืนยันของเบราว์เซอร์ (แบบระบบเดิม) คืนค่า true/false
function askBox(msg, okText = 'ยืนยัน', opt = {}) {
  return new Promise((done) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg ask-bg';
    bg.innerHTML = `<div class="sheet ask" role="alertdialog" aria-modal="true"><div class="ask-ic">${opt.icon || (opt.danger ? '⚠️' : '❔')}</div>
      <p class="ask-msg">${esc(msg).replace(/\n/g, '<br>')}</p>${opt.input ? `<input class="ask-in" maxlength="200" placeholder="${esc(opt.input)}">` : ''}
      <div class="actions"><button type="button" class="ghost" data-no>ยกเลิก</button><button type="button" class="${opt.danger ? 'danger' : ''}" data-ok>${esc(okText)}</button></div></div>`;
    const end = (v) => { bg.remove(); removeEventListener('keydown', key); done(v); };
    const key = (e) => { if (e.key === 'Escape') end(false); };
    // opt.input: คืนข้อความที่พิมพ์ (ว่าง = ไม่ยืนยัน)
    const val = () => (opt.input ? bg.querySelector('.ask-in').value.trim() || false : true);
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-no]')) end(false); else if (e.target.closest('[data-ok]')) end(val()); });
    addEventListener('keydown', key);
    document.body.appendChild(bg);
    (bg.querySelector('.ask-in') || bg.querySelector('[data-ok]')).focus();
  });
}
window.askBox = askBox;

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

// ผูกฟอร์มกับฟังก์ชันส่ง แสดงข้อผิดพลาดใต้ฟอร์ม
function onSubmit(form, fn) {
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    const out = form.querySelector('.out') || form.appendChild(Object.assign(document.createElement('p'), { className: 'out' }));
    out.className = 'out';
    out.textContent = '';
    busyOn(btn);
    try {
      await fn(formData(form), out);
    } catch (e) {
      out.className = 'out err';
      out.textContent = e.message;
    } finally {
      busyOff(btn);
    }
  });
}

const todayTH = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
// เวลาในฐานข้อมูลเป็น UTC แสดงเป็นเวลาไทย
const thaiTime = (s) => (s ? new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(s) ? s : s.replace(' ', 'T') + 'Z').toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const thaiDate = (d) => new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

// ---------- อ่านไฟล์ CSV (Excel → Save As → CSV UTF-8) ----------
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

// แปลงหัวตารางภาษาไทย/อังกฤษ และรูปแบบชั้นจาก DMC ให้เป็นรูปแบบเดียว
const STUDENT_COLS = {
  student_code: ['เลขประจำตัว', 'เลขประจำตัวนักเรียน', 'รหัสนักเรียน', 'student_code', 'id'],
  prefix: ['คำนำหน้า', 'คำนำหน้าชื่อ', 'prefix'],
  first_name: ['ชื่อ', 'first_name', 'name'],
  last_name: ['นามสกุล', 'last_name', 'surname'],
  gender: ['เพศ', 'gender', 'sex'],
  class: ['ชั้น/ห้อง', 'ห้องเรียน', 'class'],
  grade: ['ชั้น', 'ระดับชั้น', 'grade'],
  room: ['ห้อง', 'room'],
  number: ['เลขที่', 'number', 'no'],
};
const STAFF_COLS = {
  display_name: ['ชื่อ-สกุล', 'ชื่อ', 'display_name', 'name'],
  email: ['อีเมล', 'email'],
  homeroom: ['ครูประจำชั้น', 'ห้องประจำชั้น', 'homeroom'],
  staff_code: ['รหัสครู', 'รหัส', 'staff_code'],
  position: ['ตำแหน่ง', 'position'],
  subject_group: ['กลุ่มสาระ', 'ฝ่าย', 'subject_group'],
  phone: ['โทร', 'เบอร์โทร', 'phone'],
  roles: ['บทบาท', 'roles'],
};
// ชื่อบทบาทภาษาไทยในไฟล์ → รหัสบทบาท
const ROLE_WORDS = [[/ผู้บริหาร|ผอ|รอง/, 'director'], [/ทะเบียน/, 'registrar'], [/ตารางสอน/, 'timetable'], [/กิจการ|ปกครอง|วินัย/, 'discipline'], [/ประตู|สาย|กักแถว/, 'gate'], [/อนุมัติ/, 'goodness_approver'], [/วัดผล/, 'measurement'], [/เว็บไซต์/, 'web'], [/หัวหน้า(กลุ่ม)?สาระ/, 'subject_head'], [/การเงิน/, 'finance']];
const parseRoles = (t) => ['teacher', ...ROLE_WORDS.filter(([re]) => re.test(String(t || ''))).map(([, k]) => k)];

function mapRows(rows, cols) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const idx = {};
  for (const [key, names] of Object.entries(cols)) {
    const i = head.findIndex((h) => names.some((n) => n.toLowerCase() === h));
    if (i >= 0) idx[key] = i;
  }
  return rows.slice(1).map((r) => Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, (r[i] || '').trim()])));
}

function normGrade(g) {
  g = String(g || '').replace(/\s/g, '');
  let m;
  if ((m = g.match(/^มัธยมศึกษาปีที่(\d)$/))) return `ม.${m[1]}`;
  if ((m = g.match(/^ประถมศึกษาปีที่(\d)$/))) return `ป.${m[1]}`;
  if ((m = g.match(/^อนุบาล(?:ปีที่)?(\d)$/))) return `อ.${m[1]}`;
  if ((m = g.match(/^([มปอ])\.?(\d)$/))) return `${m[1]}.${m[2]}`;
  return g;
}

function studentRows(text) {
  return mapRows(parseCSV(text), STUDENT_COLS).map((r) => ({
    ...r,
    class: r.class ? normGrade(r.class.split('/')[0]) + (r.class.includes('/') ? '/' + r.class.split('/')[1].trim() : '') : `${normGrade(r.grade)}/${r.room}`,
  }));
}

// ---------- คิวเช็กชื่อออฟไลน์ ----------
const QKEY = 'at26_queue';
const loadQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
const saveQ = (q) => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch {} updateNet(); };
const opId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

function updateNet() {
  const n = loadQ().length;
  const el = $('#net');
  el.hidden = navigator.onLine && !n;
  el.textContent = !navigator.onLine ? `ออฟไลน์ · รอส่ง ${n}` : `รอส่ง ${n}`;
  const sy = $('#sync');
  if (sy) {
    sy.className = !navigator.onLine ? 'off' : n ? 'wait' : '';
    sy.textContent = !navigator.onLine ? '● ออฟไลน์ (บันทึกในเครื่องได้)' : n ? `⏳ รอส่ง ${n} รายการ` : '✓ พร้อมใช้งาน';
  }
}

let flushing = false;
async function flushQueue() {
  if (flushing || !navigator.onLine) return;
  const q = loadQ();
  if (!q.length) return updateNet();
  flushing = true;
  try {
    const batch = q.slice(0, 300);
    const { results } = await api('POST', '/api/attendance/ops', { ops: batch });
    const done = new Set(results.filter((r) => r.status !== 'error').map((r) => r.op_id));
    const failed = results.filter((r) => r.status === 'error');
    // รายการที่ผิด (เช่น ไม่มีสิทธิ์) เอาออกจากคิวและแจ้ง ไม่ส่งวนซ้ำ
    for (const f of failed) done.add(f.op_id);
    saveQ(loadQ().filter((o) => !done.has(o.op_id)));
    if (failed.length) toast(`บันทึกไม่ได้ ${failed.length} รายการ: ${failed[0].error}`);
    if (loadQ().length) setTimeout(flushQueue, 500);
  } catch (e) {
    if (e.status === 401) toast('หมดเวลาเข้าระบบ กรุณาเข้าระบบใหม่ ข้อมูลที่รอส่งยังอยู่');
  } finally {
    flushing = false;
    updateNet();
  }
}
addEventListener('online', flushQueue);
addEventListener('offline', updateNet);
setInterval(flushQueue, 30000);

// ---------- หน้า ----------
const pages = {};

pages.claim = async () => {
  app.innerHTML = `
    <h1>ตั้งค่าระบบครั้งแรก</h1>
    <div class="card">
      <p class="muted">กรอกรหัสติดตั้งที่ได้จาก actions.samadio.com แล้วสร้างบัญชีผู้ดูแลหลักของโรงเรียน</p>
      ${state.status.secrets_ok ? '' : `<div class="err"><p>รหัสลับใน Cloudflare (Worker → Settings → Variables and secrets) ยังไม่พร้อม:</p><ul>${Object.entries(state.status.secrets || { SETUP_CODE: 'missing', APP_SECRET: 'missing' }).filter(([, v]) => v !== 'ok').map(([k, v]) => `<li><code>${k}</code> ${v === 'missing' ? 'ยังไม่ได้ตั้ง' : `สั้นเกินไป (ต้องยาวอย่างน้อย ${k === 'APP_SECRET' ? 32 : 8} ตัว)`}</li>`).join('')}</ul><p class="small">แก้แล้วกด Deploy ใน Cloudflare แล้วรีเฟรชหน้านี้</p></div>`}
      <form id="f">
        <label>รหัสติดตั้ง</label><input name="setup_code" required autocomplete="off">
        <label>ชื่อ-สกุลผู้ดูแล</label><input name="display_name" required>
        <label>อีเมล</label><input name="email" type="email" required autocomplete="username">
        <label>รหัสผ่าน (อย่างน้อย 10 ตัว)</label><input name="password" type="password" minlength="10" required autocomplete="new-password">
        <div class="actions"><button type="submit">สร้างบัญชีผู้ดูแล</button></div>
      </form>
    </div>`;
  onSubmit($('#f'), async (d) => {
    await api('POST', '/api/setup/claim', d);
    location.hash = '#/setup';
    await boot();
  });
};

const LOGIN_ERR = {
  google_off: 'โรงเรียนยังไม่ได้เปิดการเข้าระบบด้วย Google',
  google_domain: 'ต้องใช้บัญชี Google ของโรงเรียน',
  no_account: 'ไม่พบบัญชีนี้ในระบบ ติดต่อผู้ดูแลให้เพิ่มอีเมลของท่าน',
  disabled: 'บัญชีนี้ถูกปิดการใช้งาน',
  state: 'การเข้าระบบหมดเวลา ลองใหม่อีกครั้ง',
};

pages.login = async (params) => {
  const err = params.get('err');
  const g = state.settings?.login?.google;
  app.innerHTML = `
    <div class="clock" style="margin-top:24px"><img src="/icon.svg" width="72" height="72" alt=""><h1 style="margin:10px 0 0">${esc(state.settings?.school?.name || 'Actions')}</h1><p class="muted">เข้าระบบ ครู · นักเรียน · ผู้ปกครอง</p></div>
    <div class="card" style="max-width:440px;margin:0 auto">
      ${err ? `<p class="err">${esc(LOGIN_ERR[err] || 'เข้าระบบไม่สำเร็จ')}</p>` : ''}
      ${g ? `<p><a class="btn" style="width:100%" href="/api/auth/google/start">เข้าระบบด้วย Google${state.settings.login.google_hd ? ` (@${esc(state.settings.login.google_hd)})` : ''}</a></p><p class="muted small" style="text-align:center">หรือ</p>` : ''}
      <form id="f">
        <label>รหัสประจำตัว / อีเมล / เบอร์โทรผู้ปกครอง</label><input name="login" required autocomplete="username" autocapitalize="off">
        <p class="tiny muted" style="margin:4px 0 0">ครู: รหัสครูหรืออีเมล · นักเรียน: เลขประจำตัว · ผู้ปกครอง: เบอร์มือถือที่ลงทะเบียนไว้</p>
        <label>รหัสผ่าน</label><input name="password" type="password" required autocomplete="current-password">
        <div class="actions"><button type="submit" style="width:100%" class="${g ? 'ghost' : ''}">เข้าระบบ</button></div>
      </form>
      <p class="tiny muted" style="text-align:center;margin:10px 0 0">ลืมรหัสผ่าน: ครูและนักเรียนขอลิงก์ตั้งรหัสใหม่จากผู้ดูแลหรือครูที่ปรึกษา${state.settings?.login?.recovery ? ' · <a href="#/recover">ผู้ดูแลลืมรหัสผ่าน</a>' : ''}</p>
    </div>`;
  onSubmit($('#f'), async (d) => {
    await api('POST', '/api/auth/login', d);
    location.hash = '#/home';
    await boot();
  });
};

pages.recover = async () => {
  app.innerHTML = `<div class="card" style="max-width:440px;margin:24px auto"><h1 style="margin-top:0">กู้บัญชีผู้ดูแล</h1>
    <p class="muted small">ใช้รหัสกู้บัญชี (RECOVERY_CODE) ที่โรงเรียนตั้งไว้ใน Cloudflare → Workers → Settings → Variables and Secrets</p>
    <form id="f"><label>อีเมลผู้ดูแล</label><input name="email" type="email" required autocomplete="username">
    <label>รหัสกู้บัญชี</label><input name="recovery_code" type="password" required autocomplete="off">
    <div class="actions"><button type="submit" style="width:100%">ขอลิงก์ตั้งรหัสใหม่</button></div></form></div>`;
  onSubmit($('#f'), async (d) => {
    const r = await api('POST', '/api/setup/recover', d);
    location.href = r.invite_url;
  });
};

pages.invite = async (params, token) => {
  const info = await GET(`/api/auth/invite-info?token=${encodeURIComponent(token)}`);
  const guardian = info.kind === 'guardian';
  app.innerHTML = `
    <h1>${guardian ? 'ลงทะเบียนผู้ปกครอง' : 'ตั้งรหัสผ่าน'}</h1>
    <div class="card" style="max-width:480px"><form id="f">
      <p class="muted">${guardian ? `${esc(info.display_name)} · ตั้งเบอร์มือถือและรหัสผ่านไว้ใช้เข้าระบบดูข้อมูลบุตรหลาน (มีบุตรหลานหลายคน ใช้เบอร์และรหัสผ่านเดิมได้)` : 'ยินดีต้อนรับ ตั้งรหัสผ่านเพื่อเข้าระบบครั้งต่อไป (หรือใช้ Google ถ้าโรงเรียนเปิดไว้)'}</p>
      ${guardian ? '<label>เบอร์มือถือ</label><input name="phone" inputmode="tel" required autocomplete="tel" placeholder="08xxxxxxxx">' : ''}
      <label>รหัสผ่าน (อย่างน้อย 10 ตัว)</label><input name="password" type="password" minlength="10" required autocomplete="new-password">
      <div class="actions"><button type="submit">บันทึกและเข้าระบบ</button></div>
    </form></div>`;
  onSubmit($('#f'), async (d) => {
    await api('POST', '/api/auth/accept-invite', { token, password: d.password, phone: d.phone });
    location.hash = '#/home';
    await boot();
  });
};

// ---------- ตั้งค่าครั้งแรก (ตัวช่วยทีละขั้น) ----------
const STEPS = [['school', 'โรงเรียน'], ['calendar', 'ภาคเรียนและเวลา'], ['classes', 'ห้องเรียน'], ['import', 'นำเข้ารายชื่อ'], ['done', 'เสร็จ']];

pages.setup = async () => {
  const st = await GET('/api/setup/status');
  const cur = st.step === 'claim' ? 'school' : st.step;
  const i = STEPS.findIndex((x) => x[0] === cur);
  app.innerHTML = `<h1>ตั้งค่าโรงเรียน</h1>
    <div class="steps">${STEPS.map((x, j) => `<span class="${j === i ? 'on' : j < i ? 'done' : ''}">${j + 1}. ${x[1]}</span>`).join('')}</div>
    <div id="step"></div>`;
  const next = async (step) => {
    await api('POST', '/api/setup/step', { step });
    pages.setup();
  };
  const el = $('#step');
  if (cur === 'school') return stepSchool(el, () => next('calendar'));
  if (cur === 'calendar') return stepCalendar(el, () => next('classes'));
  if (cur === 'classes') return stepClasses(el, () => next('import'));
  if (cur === 'import') return stepImport(el, () => next('done'));
  el.innerHTML = `<div class="card"><p class="ok">ตั้งค่าเสร็จแล้ว</p><p>ครูเข้าระบบได้ด้วยลิงก์เชิญ หรือ Google ถ้าเปิดไว้ แก้ค่าทั้งหมดภายหลังได้ที่เมนูผู้ดูแล</p>
    <div class="actions"><a class="btn" href="#/home">ไปหน้าหลัก</a><button class="ghost" id="back">ย้อนไปขั้นนำเข้า</button></div></div>`;
  $('#back').onclick = () => next('import');
};

async function stepSchool(el, done) {
  const s = await GET('/api/settings');
  const sc = s.school || {};
  el.innerHTML = `<div class="card"><form id="f">
    <label>ชื่อโรงเรียน</label><input name="name" required value="${esc(sc.name)}">
    <div class="row"><div><label>รหัสโรงเรียน 10 หลัก</label><input name="code" inputmode="numeric" value="${esc(sc.code)}"></div>
    <div><label>จังหวัด</label><input name="province" value="${esc(sc.province)}"></div></div>
    <label>ระดับที่เปิดสอน</label>
    ${[['kindergarten', 'อนุบาล'], ['primary', 'ประถมศึกษา'], ['lower_secondary', 'มัธยมศึกษาตอนต้น'], ['upper_secondary', 'มัธยมศึกษาตอนปลาย']]
      .map(([k, t]) => `<label style="font-weight:400"><input type="checkbox" name="stage_${k}" style="width:auto"> ${t}</label>`).join('')}
    <div class="actions"><button type="submit">บันทึกและไปต่อ</button></div></form></div>`;
  const grades = await GET('/api/admin/grades');
  for (const g of grades) { const cb = el.querySelector(`[name=stage_${g.stage}]`); if (cb) cb.checked = true; }
  onSubmit($('#f'), async (d) => {
    const stages = Object.keys(d).filter((k) => k.startsWith('stage_')).map((k) => k.slice(6));
    if (!stages.length) throw new Error('เลือกระดับที่เปิดสอนอย่างน้อย 1 ระดับ');
    await api('PUT', '/api/admin/settings', { school: { name: d.name, code: d.code, province: d.province } });
    await api('PUT', '/api/admin/grades', { stages });
    await done();
  });
}

async function stepCalendar(el, done) {
  const terms = await GET('/api/admin/terms');
  const t = terms.find((x) => x.is_current) || {};
  const grades = await GET('/api/admin/grades');
  const primaryOnly = grades.every((g) => ['kindergarten', 'primary'].includes(g.stage));
  const mixed = !primaryOnly && grades.some((g) => ['kindergarten', 'primary'].includes(g.stage));
  el.innerHTML = `<div class="card"><form id="f">
    <div class="row"><div><label>ปีการศึกษา (พ.ศ.)</label><input name="year_be" type="number" required value="${esc(t.year_be || 2570)}"></div>
    <div><label>ภาคเรียน</label><select name="term_no">${[1, 2].map((n) => `<option ${t.term_no === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
    <div class="row"><div><label>วันเปิดภาค</label><input name="starts_on" type="date" required value="${esc(t.starts_on)}"></div>
    <div><label>วันปิดภาค</label><input name="ends_on" type="date" required value="${esc(t.ends_on)}"></div></div>
    <div class="row"><div><label>เวลาเข้าแถว</label><input name="lineup_time" type="time" value="${esc(t.slots?.[0]?.starts || '07:50')}"></div>
    <div><label>จำนวนคาบต่อวัน</label><input name="periods" type="number" min="1" max="12" value="${t.slots ? t.slots.length - 1 : 8}"></div></div>
    <label>เกณฑ์ความดี/สาย/กักแถว (แม่แบบ)</label>
    <select name="rules_template"><option value="secondary" ${primaryOnly || mixed ? '' : 'selected'}>มัธยม</option><option value="primary" ${primaryOnly ? 'selected' : ''}>ประถม</option><option value="mixed" ${mixed ? 'selected' : ''}>ประถมและมัธยม (แยกเกณฑ์)</option></select>
    <p class="tiny muted" style="margin:4px 0 0">ปรับตัวเลขเกณฑ์ภายหลังได้ที่ ผู้ดูแลระบบ → เกณฑ์</p>
    <label>วันหยุดในภาคนี้ (บรรทัดละวัน: 2027-07-28 วันเฉลิมฯ)</label>
    <textarea name="holidays" rows="4">${esc((t.holidays || []).map((h) => `${h.on_date} ${h.label}`).join('\n'))}</textarea>
    <p class="muted small">เวลาคาบจะสร้างให้อัตโนมัติ (คาบละ 50 นาที พักเที่ยงหลังคาบ 4) ปรับละเอียดได้ในรุ่นถัดไป</p>
    <div class="actions"><button type="submit">บันทึกและไปต่อ</button></div></form></div>`;
  onSubmit($('#f'), async (d) => {
    const holidays = d.holidays.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^(\d{4}-\d{2}-\d{2})\s+(.+)$/);
      if (!m) throw new Error(`วันหยุดอ่านไม่ได้: ${l}`);
      return { on_date: m[1], label: m[2] };
    });
    await api('PUT', '/api/admin/settings', { schedule: { lineup_time: d.lineup_time } });
    await api('PUT', '/api/admin/terms', { year_be: Number(d.year_be), term_no: Number(d.term_no), starts_on: d.starts_on, ends_on: d.ends_on, is_current: true, periods: Number(d.periods), lineup_time: d.lineup_time, rules_template: d.rules_template, holidays });
    await done();
  });
}

async function stepClasses(el, done) {
  const [grades, { term, classrooms }] = await Promise.all([GET('/api/admin/grades'), GET('/api/classrooms')]);
  if (!term) return (el.innerHTML = '<p class="err">ยังไม่มีภาคเรียนปัจจุบัน ย้อนไปขั้นก่อน</p>');
  const count = (code) => classrooms.filter((c) => c.grade_code === code).length;
  el.innerHTML = `<div class="card"><form id="f">
    <p class="muted">จำนวนห้องของแต่ละระดับชั้น ภาคเรียน ${term.term_no}/${term.year_be}</p>
    <div class="grid">${grades.map((g) => `<div><label>${esc(g.label)}</label><input name="${esc(g.code)}" type="number" min="0" max="30" value="${count(g.code) || 1}"></div>`).join('')}</div>
    <p class="muted small">ลดจำนวนห้องที่สร้างแล้วไม่ได้ในรุ่นนี้ (เพิ่มได้)</p>
    <div class="actions"><button type="submit">สร้างห้องและไปต่อ</button></div></form></div>`;
  onSubmit($('#f'), async (d) => {
    await api('PUT', '/api/admin/classrooms', { term_id: term.id, rooms: Object.entries(d).map(([grade_code, n]) => ({ grade_code, count: Number(n) })) });
    await done();
  });
}

async function stepImport(el, done) {
  el.innerHTML = `<div id="imp"></div><div class="actions"><button id="next">ไปต่อ</button></div>`;
  await importPanels($('#imp'));
  $('#next').onclick = done;
}

// แผงนำเข้านักเรียนและครู (ใช้ทั้งในตัวช่วยตั้งค่าและหน้าผู้ดูแล)
async function importPanels(el) {
  const { term } = await GET('/api/classrooms');
  el.innerHTML = `
    <div class="card"><h2 style="margin-top:0">นักเรียน</h2>
      <p class="muted small">ไฟล์ CSV (ใน Excel: บันทึกเป็น → CSV UTF-8) หัวตาราง: <b>เลขประจำตัว, คำนำหน้า, ชื่อ, นามสกุล, เพศ, ชั้น, ห้อง, เลขที่</b> หรือใช้คอลัมน์ <b>ชั้น/ห้อง</b> แบบ ม.4/2 ไฟล์จาก DMC ใช้ได้ถ้ามีหัวตารางเหล่านี้</p>
      ${templateBox('students')}
      <input type="file" id="sf" accept=".csv,text/csv">
      <div id="so"></div></div>
    <div class="card"><h2 style="margin-top:0">ครูและบุคลากร</h2>
      <p class="muted small">หัวตาราง: <b>ชื่อ-สกุล, อีเมล, รหัสครู, ครูประจำชั้น, ตำแหน่ง, กลุ่มสาระ, โทร, บทบาท</b> (เฉพาะ 2 คอลัมน์แรกที่จำเป็น · ครูประจำชั้นเช่น ม.4/2 · บทบาทเช่น "ผู้บริหาร", "ตารางสอน", "ทะเบียน", "กิจการนักเรียน", "เช็คสาย") ระบบจะสร้างลิงก์เชิญให้ส่งต่อครูแต่ละคน ครูเข้าระบบด้วยอีเมลหรือรหัสครูก็ได้</p>
      ${templateBox('staff')}
      <input type="file" id="tf" accept=".csv,text/csv">
      <div id="to"></div></div>`;
  $('#sf').onchange = async (ev) => {
    const out = $('#so');
    const file = ev.target.files[0];
    if (!file || !term) return;
    const rows = studentRows(await file.text());
    out.innerHTML = '<p class="muted">กำลังตรวจ…</p>';
    try {
      const check = await api('POST', '/api/admin/import/students', { term_id: term.id, rows, dry_run: true });
      if (!check.ok) {
        out.innerHTML = `<p class="err">พบปัญหา ${check.errors.length} แถว แก้ในไฟล์แล้วเลือกใหม่</p><pre class="box">${check.errors.map((e) => `แถว ${e.line}: ${esc(e.error)}`).join('\n')}</pre>`;
        return;
      }
      out.innerHTML = `<p>ข้อมูลถูกต้อง ${check.valid} คน</p><button id="sgo">นำเข้า ${check.valid} คน</button>`;
      $('#sgo').onclick = async () => {
        const r = await api('POST', '/api/admin/import/students', { term_id: term.id, rows });
        out.innerHTML = `<p class="ok">นำเข้าแล้ว ${r.imported} คน</p>`;
      };
    } catch (e) {
      out.innerHTML = `<p class="err">${esc(e.message)}</p>`;
    }
  };
  $('#tf').onchange = async (ev) => {
    const out = $('#to');
    const file = ev.target.files[0];
    if (!file) return;
    const rows = mapRows(parseCSV(await file.text()), STAFF_COLS).map((r) => ({ ...r, roles: parseRoles(r.roles), homeroom: r.homeroom ? normGrade(r.homeroom.split('/')[0]) + '/' + (r.homeroom.split('/')[1] || '').trim() : '' }));
    try {
      const r = await api('POST', '/api/admin/import/staff', { rows });
      const links = r.results.filter((x) => x.invite_url);
      out.innerHTML = `<p class="ok">เพิ่มแล้ว ${r.results.filter((x) => x.id).length} คน</p>
        ${r.results.filter((x) => x.error || x.warning).map((x) => `<p class="err small">${esc(x.email)}: ${esc(x.error || x.warning)}</p>`).join('')}
        ${links.length ? `<p class="small">ลิงก์เชิญ (หมดอายุใน 14 วัน) คัดลอกส่งให้ครูทาง LINE/อีเมล:</p><pre class="box">${links.map((x) => `${esc(x.email)}\t${esc(x.invite_url)}`).join('\n')}</pre>` : ''}`;
    } catch (e) {
      out.innerHTML = `<p class="err">${esc(e.message)}</p>`;
    }
  };
}

// ---------- ผู้ดูแล ----------
const adminBackup = (el) => makeAdminBackup({ GET, api, esc, toast, onSubmit, thaiTime })(el);
const ADMIN_TABS = [['school', 'โรงเรียน', (el) => adminSchool(el)], ['users', 'ผู้ใช้', (el) => adminUsers(el)], ['import', 'นำเข้า', (el) => importPanels(el)], ['codes', 'สถานะเช็กชื่อ', (el) => adminCodes(el)], ['rules', 'เกณฑ์', (el) => adminRules(el)], ['health', 'สุขภาพระบบ', (el) => adminHealth(el)], ['backup', 'สำรอง/ส่งออก', (el) => adminBackup(el)]];

pages.admin = async (params) => {
  const tab = params.get('t') || 'health';
  app.innerHTML = `<h1>ผู้ดูแลระบบ</h1>
    <div class="tabs">${ADMIN_TABS.map(([k, t]) => `<a href="#/admin?t=${k}" class="${k === tab ? 'on' : ''}">${t}</a>`).join('')}<a href="#/setup">ตัวช่วยตั้งค่า</a></div>
    <div id="tab"></div>`;
  const el = $('#tab');
  return (ADMIN_TABS.find((t) => t[0] === tab) || ADMIN_TABS.find((t) => t[0] === 'health'))[2](el);
};

async function adminSchool(el) {
  const s = await GET('/api/settings');
  const g = s.auth_google || {};
  el.innerHTML = `<div class="card"><form id="f">
    <h2 style="margin-top:0">ข้อมูลโรงเรียน</h2>
    <label>ชื่อโรงเรียน</label><input name="name" required value="${esc(s.school?.name)}">
    <div class="row"><div><label>รหัสโรงเรียน</label><input name="code" value="${esc(s.school?.code)}"></div><div><label>จังหวัด</label><input name="province" value="${esc(s.school?.province)}"></div></div>
    <label>ลิงก์รูปตราครุฑ (ใช้บนคำสั่ง/หนังสือ A4)</label><input name="garuda_url" value="${esc(s.school?.garuda_url || '')}" placeholder="https://…/garuda.png">
    <h2>เข้าระบบด้วย Google</h2>
    <p class="muted small">Redirect URI ที่ต้องใส่ใน Google Cloud: <code>${esc(location.origin)}/api/auth/google/callback</code></p>
    <label>Client ID</label><input name="client_id" value="${esc(g.client_id)}">
    <label>Client Secret ${g.has_secret ? '<span class="pill good">บันทึกไว้แล้ว</span>' : ''}</label><input name="client_secret" type="password" placeholder="${g.has_secret ? 'เว้นว่าง = ใช้ค่าเดิม' : ''}" autocomplete="off">
    <label>จำกัดโดเมนอีเมล (เช่น school.ac.th)</label><input name="hd" value="${esc(g.hd)}">
    <h2>อัปเดตระบบ</h2>
    <label>GitHub repo ของโรงเรียน (owner/repo)</label><input name="github_repo" value="${esc(s.github_repo || '')}" placeholder="school-name/actions-true26">
    <div class="actions"><button type="submit">บันทึก</button></div></form></div>`;
  onSubmit($('#f'), async (d, out) => {
    await api('PUT', '/api/admin/settings', {
      school: { name: d.name, code: d.code, province: d.province, garuda_url: d.garuda_url },
      auth_google: { client_id: d.client_id, client_secret: d.client_secret || undefined, hd: d.hd },
      github_repo: d.github_repo.trim(),
    });
    out.className = 'out ok';
    out.textContent = 'บันทึกแล้ว';
    await loadSettings();
  });
}

async function adminUsers(el) {
  const users = await GET('/api/admin/users');
  el.innerHTML = `<div class="card" style="overflow:auto"><table>
    <thead><tr><th>ชื่อ</th><th>อีเมล</th><th>บทบาท</th><th>สถานะ</th><th></th></tr></thead>
    <tbody>${users.map((u) => `<tr data-id="${u.id}"><td>${esc(u.display_name)}</td><td class="small">${esc(u.email)}</td>
      <td class="small">${esc(u.roles.join(', '))}</td>
      <td><span class="pill ${u.status === 'active' ? 'good' : u.status === 'disabled' ? 'bad' : ''}">${{ active: 'ใช้งาน', invited: 'รอตอบรับ', disabled: 'ปิด' }[u.status]}</span></td>
      <td><button class="link" data-act="invite">${u.status === 'active' ? 'ลิงก์ตั้งรหัสใหม่' : 'ลิงก์เชิญ'}</button> ${u.id !== state.me.user.id ? `<button class="link" data-act="${u.status === 'disabled' ? 'enable' : 'disable'}">${u.status === 'disabled' ? 'เปิด' : 'ปิด'}</button>` : ''}</td></tr>`).join('')}</tbody>
    </table><div id="uo"></div></div>
    <p class="muted small">เพิ่มครูหลายคนพร้อมกันได้ที่แท็บ "นำเข้า"</p>`;
  el.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button[data-act]');
    if (!b) return;
    const id = b.closest('tr').dataset.id;
    try {
      if (b.dataset.act === 'invite') {
        const r = await api('POST', `/api/admin/users/${id}/invite`);
        $('#uo').innerHTML = `<p class="small">ลิงก์สำหรับ ${esc(b.closest('tr').cells[0].textContent)} (ใช้ได้ครั้งเดียว 14 วัน ส่งให้เจ้าของบัญชีเท่านั้น):</p><pre class="box">${esc(r.invite_url)}</pre>`;
      } else {
        await api('PUT', `/api/admin/users/${id}/status`, { status: b.dataset.act === 'enable' ? 'active' : 'disabled' });
        adminUsers(el);
      }
    } catch (e) { toast.err(e.message); }
  });
}

async function adminRules(el) {
  const r = await GET('/api/admin/rules');
  const NAME = { primary: 'ประถม (อนุบาล–ป.6)', secondary: 'มัธยม (ม.1–ม.6)' };
  const box = (g) => {
    const d = r.rules[g].detention || {}, k = r.rules[g].goodness || {};
    return `<div class="card"><h2 style="margin-top:0">${NAME[g]}</h2>
      <label style="font-weight:400"><input type="checkbox" name="${g}_en" ${d.enabled !== false ? 'checked' : ''} style="width:auto"> เปิดเคสสาย/กักแถวซ้ำให้ฝ่ายวินัยตรวจ</label>
      <div class="row"><div><label>ครบกี่ครั้งต่อเดือน</label><input name="${g}_every" type="number" min="1" max="60" value="${esc(d.repeat_case_every ?? 5)}"></div>
      <div><label>หักคะแนนเมื่ออนุมัติเคส</label><input name="${g}_pts" type="number" min="-200" max="0" value="${esc(d.repeat_case_points ?? -20)}"></div></div>
      <label>คะแนนความดีครั้งละเกินเท่าไรต้องรอผู้บริหารอนุมัติ (0 = ไม่ใช้)</label><input name="${g}_big" type="number" min="0" max="1000" value="${esc(k.big_score_needs_approval_over ?? 0)}"></div>`;
  };
  el.innerHTML = `<form id="f">${r.groups.map(box).join('')}
    <p class="muted small">ใช้กับภาคเรียนปัจจุบัน โรงเรียนที่มีทั้งประถมและมัธยมตั้งเกณฑ์แยกกันได้</p>
    <div class="actions"><button type="submit">บันทึก</button></div></form>`;
  onSubmit($('#f'), async (d, out) => {
    const body = {};
    for (const g of r.groups) body[g] = { detention: { enabled: !!d[`${g}_en`], repeat_case_every: d[`${g}_every`], repeat_case_points: d[`${g}_pts`] }, goodness: { big_score_needs_approval_over: d[`${g}_big`] } };
    await api('PUT', '/api/admin/rules', body);
    out.className = 'out ok';
    out.textContent = 'บันทึกแล้ว';
  });
}

async function adminCodes(el) {
  const codes = await GET('/api/admin/attendance-codes');
  el.innerHTML = `<div class="card"><form id="f">
    <p class="muted">เลือกสถานะที่ใช้ในโรงเรียน (ประถมมักไม่ใช้ "กักแถว")</p>
    ${codes.map((k) => `<div class="row" style="align-items:center"><label style="font-weight:400;flex:0 0 auto"><input type="checkbox" name="en_${k.code}" ${k.enabled ? 'checked' : ''} style="width:auto"> ${k.code}</label>
      <input name="lb_${k.code}" value="${esc(k.label)}"></div>`).join('')}
    <div class="actions"><button type="submit">บันทึก</button></div></form></div>`;
  onSubmit($('#f'), async (d, out) => {
    await api('PUT', '/api/admin/attendance-codes', { codes: codes.map((k) => ({ code: k.code, enabled: !!d[`en_${k.code}`], label: d[`lb_${k.code}`] })) });
    out.className = 'out ok';
    out.textContent = 'บันทึกแล้ว';
  });
}

// ปุ่มติดตั้งของ Cloudflare ไม่คัดลอกโฟลเดอร์ .github มาให้โรงเรียน จึงต้องสร้างไฟล์ตัวอัปเดตเองหนึ่งครั้ง
async function updaterLink(repo) {
  const text = await fetch('/update-workflow.yml').then((r) => { if (!r.ok) throw new Error('updater'); return r.text(); });
  return `https://github.com/${repo}/new/main?filename=.github/workflows/update-from-upstream.yml&value=${encodeURIComponent(text)}`;
}

async function adminHealth(el, refresh = false) {
  const h = await GET(`/api/admin/health${refresh ? '?refresh=1' : ''}`);
  const setup = h.repo ? await updaterLink(h.repo).catch(() => null) : null;
  el.innerHTML = `
    ${h.update_available ? `<div class="card" style="border-color:var(--brand)"><b>มีรุ่นใหม่ ${esc(h.latest.version)}</b> (ตอนนี้ ${esc(h.version)})
      <p class="small">${esc(h.latest.notes || '')}</p>
      ${h.update_url ? `<a class="btn" href="${esc(h.update_url)}" target="_blank" rel="noopener">อัปเดต</a> <span class="muted small">เปิดหน้า GitHub แล้วกด Run workflow → Run workflow รอ 3-5 นาที (ถ้าขึ้น 404 ให้สร้างตัวอัปเดตด้านล่างก่อน)</span>` : ''}</div>` : ''}
    <div class="card"><table>
      <tr><th>รุ่นระบบ</th><td>${esc(h.version)} ${h.update_available ? '' : '<span class="pill good">ล่าสุด</span>'}</td></tr>
      <tr><th>โครงฐานข้อมูล</th><td>${esc(h.schema || '-')}</td></tr>
      <tr><th>ภาคเรียนปัจจุบัน</th><td>${h.term ? `${h.term.term_no}/${h.term.year_be}` : '<span class="err">ยังไม่ตั้ง</span>'}</td></tr>
      <tr><th>นักเรียน / บุคลากร</th><td>${h.counts.students} / ${h.counts.staff}</td></tr>
      <tr><th>บันทึกเช็กชื่อ</th><td>${h.counts.marks}</td></tr>
      <tr><th>ข้อผิดพลาด 7 วัน</th><td>${h.counts.errors_7d ? `<span class="err">${h.counts.errors_7d}</span>` : '0'}</td></tr>
      <tr><th>ค่าลับ</th><td>${h.secrets_ok ? '<span class="pill good">ครบ</span>' : '<span class="pill bad">ไม่ครบ</span>'}</td></tr>
    </table></div>
    ${h.errors.length ? `<div class="card"><h2 style="margin-top:0">ข้อผิดพลาดล่าสุด</h2><pre class="box">${h.errors.map((e) => `${esc(thaiTime(e.at))} ${esc(e.route)} ${esc(e.message)}`).join('\n')}</pre></div>` : ''}
    <div class="card"><h2 style="margin-top:0">ตัวอัปเดต</h2>
      ${setup ? `<p class="small">ทำครั้งเดียวหลังติดตั้ง: กดปุ่มนี้ แล้วกด <b>Commit changes</b> สีเขียวในหน้า GitHub สองครั้ง ถ้า GitHub บอกว่ามีไฟล์นี้แล้ว แปลว่าพร้อมใช้</p>
      <a class="btn" href="${esc(setup)}" target="_blank" rel="noopener">สร้างตัวอัปเดต</a>` : '<p class="muted small">ใส่ชื่อ GitHub repo ในแท็บ "โรงเรียน" ก่อน แล้วกลับมาหน้านี้เพื่อสร้างตัวอัปเดต</p>'}
      <div class="actions"><button type="button" id="recheck">เช็กรุ่นใหม่ตอนนี้</button></div></div>
    <div class="card"><h2 style="margin-top:0">ส่งรายงานปัญหาถึงทีมพัฒนา</h2>
      <p class="muted small">ส่งเฉพาะรุ่นระบบและข้อความผิดพลาดที่ตัดชื่อ อีเมล ตัวเลขยาวออกแล้ว ไม่มีข้อมูลนักเรียน</p>
      <form id="f"><textarea name="note" rows="3" placeholder="เล่าปัญหาสั้น ๆ (อย่าใส่ชื่อนักเรียน)"></textarea>
      <div class="actions"><button type="submit">ส่งรายงาน</button></div></form></div>`;
  $('#recheck').onclick = (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'กำลังเช็ก…'; adminHealth(el, true).catch(() => adminHealth(el)); };
  $('#f') && onSubmit($('#f'), async (d, out) => {
    await api('POST', '/api/admin/report', d);
    out.className = 'out ok';
    out.textContent = 'ส่งแล้ว ขอบคุณครับ';
  });
}

// สำรองทุกคืนลง R2 ของโรงเรียน และส่งออกข้อมูลทั้งโรงเรียนเป็นไฟล์ชีต (ย้ายออกได้ทุกเมื่อ)
// ---------- เริ่มต้นและเปลี่ยนหน้า ----------
async function loadSettings() {
  state.settings = await GET('/api/settings').catch(() => null);
  const name = state.settings?.school?.name;
  $('#school-name').textContent = name || 'Actions';
  document.title = name ? `${name} · Actions` : 'Actions';
}

async function boot() {
  state.status = await GET('/api/setup/status');
  await loadSettings();
  state.me = await GET('/api/me').catch(() => null);
  const nav = $('#nav');
  nav.hidden = !state.me;
  if (state.me) {
    const u = state.me.user;
    const staff = u.kind === 'staff';
    nav.querySelectorAll('[data-role=admin]').forEach((a) => (a.hidden = !staff || !u.roles.includes('admin')));
    nav.querySelectorAll('[data-staff]').forEach((a) => (a.hidden = !staff));
    $('#hdrMe').textContent = String(u.display_name || '?').replace(/^(นาย|นางสาว|นาง|เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.)\s*/, '').slice(0, 1) || '?';
    $('#hdrMeHead').innerHTML = `<b>${esc(u.display_name || '')}</b><small>${esc(staff ? (u.roles.includes('admin') ? 'ผู้ดูแลระบบ' : u.roles.includes('director') ? 'ผู้บริหาร' : 'ครู / บุคลากร') : u.kind === 'student' ? 'นักเรียน' : 'ผู้ปกครอง')}</small>`;
  }
  const menu = $('#hdrMenu');
  $('#hdrMe').onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', (e) => { if (!e.target.closest('.hb-me-wrap')) menu.hidden = true; });
  menu.addEventListener('click', (e) => { if (e.target.closest('a,button')) menu.hidden = true; });
  $('#hdrLogout').onclick = () => logout();
  const refresh = async () => {
    const b = $('#hdrRefresh');
    b.classList.add('spin');
    try { await flushQueue(); await route(); toast('อัปเดตข้อมูลแล้ว'); } finally { b.classList.remove('spin'); }
  };
  $('#hdrRefresh').onclick = refresh;
  $('#sync').onclick = (e) => { e.preventDefault(); refresh(); };
  updateNet();
  flushQueue();
  return route();
}

const FAMILY_PAGES = new Set(['', 'home', 'student', 'timetable', 'account', 'sleave', 'clubs', 'news', 'samathi', 'results', 'chat', 'exit', 'qr', 'thanks', 'photo', 'flag', 'gate', 'clean', 'history', 'visit']);

// ลำดับการเปลี่ยนหน้า: หน้าที่โหลดช้าแล้วผู้ใช้กดไปหน้าอื่นแล้ว จะไม่เขียนทับหน้าปัจจุบัน
let navSeq = 0, navDone = 0;
async function route() {
  const my = ++navSeq;
  document.querySelectorAll('.sheet-bg').forEach((n) => n.remove()); // เปลี่ยนหน้าแล้วปิดหน้าต่างที่ค้างอยู่
  const [path, qs] = (location.hash.slice(2) || '').split('?');
  const params = new URLSearchParams(qs || '');
  const [page, arg] = path.split('/');
  try {
    if (!state.status.claimed) return pages.claim();
    if (page === 'invite' && arg) return pages.invite(params, arg);
    if (page === 'recover' && !state.me) return pages.recover();
    if (!state.me) return pages.login(params);
    const isAdmin = state.me.user.roles.includes('admin');
    if (isAdmin && !state.status.done && page !== 'setup' && page !== 'admin') return (location.hash = '#/setup');
    if ((page === 'setup' || page === 'admin') && !isAdmin) return (location.hash = '#/home');
    if (state.me.user.must_change && page !== 'account') return (location.hash = '#/account');
    if (state.me.user.kind !== 'staff' && !FAMILY_PAGES.has(page)) return (location.hash = '#/home');
    if (state.me.user.kind === 'student' && page === 'chat') return (location.hash = '#/home'); // แชทมีเฉพาะครูกับผู้ปกครอง
    $('#hdrBack').hidden = !page || page === 'home';
    const fn = pages[page] || pages.home;
    await fn(params, arg);
    if (my !== navSeq) { if (navDone === navSeq) route(); return; } // หน้าเก่าโหลดเสร็จทีหลัง วาดหน้าปัจจุบันใหม่
    navDone = my;
    scrollTo(0, 0);
  } catch (e) {
    if (my !== navSeq) { if (navDone === navSeq) route(); return; } // ข้อผิดพลาดของหน้าที่ออกไปแล้ว ไม่ต้องแสดง
    navDone = my;
    if (e.status === 401) { state.me = null; return pages.login(params); }
    // ไม่มีสิทธิ์หรือไม่พบข้อมูล กดลองใหม่ก็ไม่ช่วย ให้ปุ่มกลับหน้าแรกแทน
    const back = e.status === 403 || e.status === 404;
    app.innerHTML = `<div class="card"><p class="err">${esc(e.message)}</p>${back ? '<a class="btn" href="#/home">กลับหน้าแรก</a>' : '<button onclick="location.reload()">ลองใหม่</button>'}</div>`;
  }
}

addEventListener('hashchange', async () => {
  if (location.hash.startsWith('#/setup') || location.hash.startsWith('#/home')) state.status = await GET('/api/setup/status');
  route();
});
async function logout() {
  if (loadQ().length && !(await askBox('ยังมีการเช็กชื่อที่ยังไม่ได้ส่ง ออกจากระบบตอนนี้ข้อมูลจะยังอยู่ในเครื่องนี้ ต้องการออกหรือไม่'))) return;
  await api('POST', '/api/auth/logout').catch(() => {});
  location.hash = '#/login';
  boot();
}

install({ pages, api, GET, $, esc, toast, askBox, onSubmit, state, todayTH, thaiDate, thaiTime, app, parseCSV, mapRows, normGrade, adminTabs: ADMIN_TABS, logout, xbar, templateBox });
installCheck({ pages, GET, $, esc, toast, state, todayTH, thaiTime, app, loadQ, saveQ, opId, flushQueue, xbar, api });
installGood({ pages, api, GET, $, esc, toast, state, todayTH, app, xbar });
installGate({ pages, api, GET, $, esc, toast, state, app, xbar });
installStats({ pages, GET, $, esc, state, app, xbar, todayTH });
installMyclass({ pages, GET, api, $, esc, toast, state, app, xbar, todayTH });
installOffice({ pages, api, GET, $, esc, toast, onSubmit, state, todayTH, thaiDate, thaiTime, app, xbar, downloadCSV });
installGrades({ pages, api, GET, $, esc, toast, onSubmit, state, app, xbar, parseCSV, downloadCSV });
installTtEdit({ pages, api, GET, $, esc, toast, state, app, xbar, downloadCSV });
installChat({ pages, api, GET, esc, toast, state, app, thaiTime });
installHeart({ pages, api, GET, $, esc, toast, onSubmit, state, thaiDate, thaiTime, app, xbar });
installSlip({ pages, api, GET, $, esc, toast, state, app });
installMore({ pages, api, GET, $, esc, toast, onSubmit, state, todayTH, thaiDate, app, xbar, parseCSV, downloadCSV, templateBox });
installExtra({ pages, api, GET, $, esc, toast, onSubmit, state, todayTH, thaiDate, app, xbar });
installExport(toast);
installTemplates();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot().catch((e) => (app.innerHTML = `<div class="card"><p class="err">${esc(e.message)}</p><button onclick="location.reload()">ลองใหม่</button></div>`));
