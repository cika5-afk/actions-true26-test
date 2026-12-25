// เครื่องมือกลาง: ตอบ JSON, ข้อผิดพลาด, เข้ารหัส, วันที่เวลาไทย

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'ข้อมูลที่ส่งมาไม่ใช่ JSON');
  }
}

export function need(cond, message, status = 400) {
  if (!cond) throw new HttpError(status, message);
}

// ---------- เข้ารหัส ----------
const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const fromB64url = (s) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function safeEqual(a, b) {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

// รหัสผ่าน: PBKDF2 รอบน้อยลงให้ทันเพดาน CPU 10 ms ของแผนฟรี
// แต่ผสมกุญแจลับของระบบ (APP_SECRET ไม่อยู่ในฐานข้อมูล) ก่อนเข้ารหัส: ฐานข้อมูลรั่วอย่างเดียวเดารหัสไม่ได้
export const PBKDF2_ITER = 10000;
export const PBKDF2_ITER_TEMP = 1000; // รหัสเริ่มต้นนักเรียน (บังคับเปลี่ยนตอนเข้าครั้งแรก)
let PEPPER = null, PEPPER_SRC = null;
export function setPepper(secret) {
  if (secret && secret !== PEPPER_SRC) { PEPPER_SRC = secret; PEPPER = crypto.subtle.importKey('raw', enc.encode('at26-pw:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); }
}
async function pwMaterial(password, peppered) {
  if (!peppered) return enc.encode(password);
  if (!PEPPER) throw new Error('ยังไม่ได้ตั้ง APP_SECRET');
  return new Uint8Array(await crypto.subtle.sign('HMAC', await PEPPER, enc.encode(password)));
}
async function derive(password, salt, iter, peppered) {
  const key = await crypto.subtle.importKey('raw', await pwMaterial(password, peppered), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}

export async function hashPassword(password, iter = PBKDF2_ITER) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2p$${iter}$${b64url(salt)}$${b64url(await derive(password, salt, iter, true))}`;
}

// รองรับทั้งแบบเดิม (pbkdf2) และแบบมีกุญแจลับ (pbkdf2p)
export async function verifyPassword(password, stored) {
  if (!stored) return false;
  const [scheme, iter, salt, hash] = stored.split('$');
  if (scheme !== 'pbkdf2' && scheme !== 'pbkdf2p') return false;
  const bits = await derive(password, fromB64url(salt), Number(iter), scheme === 'pbkdf2p');
  return safeEqual(b64url(bits), hash);
}
export const needsRehash = (stored) => !String(stored || '').startsWith(`pbkdf2p$${PBKDF2_ITER}$`);

async function aesKey(secret) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('at26-settings:' + secret));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// ใช้เก็บค่าลับในฐานข้อมูล (เช่น Google Client Secret) โดยใช้ APP_SECRET เป็นกุญแจ
export async function encryptSecret(plain, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(plain));
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}

export async function decryptSecret(boxed, secret) {
  if (!boxed) return null;
  const [, iv, ct] = boxed.split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(secret), fromB64url(ct));
  return dec.decode(pt);
}

// ---------- วันเวลา (เวลาไทย UTC+7) ----------
export function todayTH(now = new Date()) {
  return new Date(now.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
}

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function addDays(dateStr, days) {
  const d = new Date(Date.parse(dateStr) + days * 864e5);
  return d.toISOString().slice(0, 10);
}

export const sqlNow = (ms = 0) => new Date(Date.now() + ms).toISOString().replace('T', ' ').slice(0, 19);

// ตัดข้อมูลที่อาจระบุตัวบุคคลออกจากข้อความผิดพลาด ก่อนเก็บหรือส่งรายงาน
export function scrub(text) {
  return String(text || '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\d{5,}/g, '[num]')
    .slice(0, 300);
}

export function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ทำงานกับรายการพร้อมกันไม่เกิน n งาน แล้วคืนผลตามลำดับเดิม (ใช้กับคำสั่งฐานข้อมูลหลายคำสั่งที่ไม่ขึ้นต่อกัน)
export async function mapLimit(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}
