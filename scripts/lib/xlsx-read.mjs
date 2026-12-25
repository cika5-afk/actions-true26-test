// อ่านไฟล์ .xlsx (เช่น ไฟล์ที่ดาวน์โหลดจาก Google Sheets: ไฟล์ > ดาวน์โหลด > Microsoft Excel)
// ไม่ใช้ไลบรารีภายนอก ใช้ zlib ของ Node อย่างเดียว
// คืน Map ชื่อแท็บ -> แถว (array ของ array) ค่าวันที่คืนเป็น 'YYYY-MM-DD' หรือ 'YYYY-MM-DD HH:MM:SS'
import { inflateRawSync } from 'node:zlib';

function unzip(buf) {
  // หา End of Central Directory
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ไม่ใช่ไฟล์ .xlsx (zip)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip เสีย');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    const lnlen = buf.readUInt16LE(local + 26), lelen = buf.readUInt16LE(local + 28);
    const start = local + 30 + lnlen + lelen;
    const raw = buf.subarray(start, start + csize);
    files.set(name, () => (method === 0 ? raw : method === 8 ? inflateRawSync(raw) : (() => { throw new Error(`zip method ${method}`); })()));
    p += 46 + nlen + elen + clen;
  }
  return files;
}

const ent = (s) => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e) =>
  e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'amp' ? '&' : e === 'quot' ? '"' : e === 'apos' ? "'" : String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
const textOf = (xml) => ent([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`)); return m ? ent(m[1]) : null; };
const colNum = (ref) => { let n = 0; for (const ch of ref.match(/^[A-Z]+/)[0]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
function dateStyles(xml) {
  if (!xml) return new Set();
  const custom = new Map();
  for (const m of xml.matchAll(/<numFmt\s[^>]*>/g)) custom.set(Number(attr(m[0], 'numFmtId')), attr(m[0], 'formatCode') || '');
  const isDate = (id) => {
    if (BUILTIN_DATE.has(id)) return true;
    const code = (custom.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    return /[dmyhs]/i.test(code) && !/^[#0.,%]+$/.test(code);
  };
  const xfs = (xml.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [''])[0];
  const out = new Set();
  [...xfs.matchAll(/<xf\s[^>]*?(?:\/>|>)/g)].forEach((m, i) => { if (isDate(Number(attr(m[0], 'numFmtId') || 0))) out.add(i); });
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
export function serialToDate(v) {
  const ms = Math.round((Number(v) - 25569) * 86400000);
  const d = new Date(ms);
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const secs = Math.round((Number(v) % 1) * 86400);
  if (Number(v) < 1) return `${pad(Math.floor(secs / 3600))}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}`;
  return secs ? `${day} ${pad(Math.floor(secs / 3600) % 24)}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}` : day;
}

export function readXlsx(buf) {
  const z = unzip(buf);
  const get = (n) => (z.has(n) ? z.get(n)().toString('utf8') : null);
  const shared = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));
  const dates = dateStyles(get('xl/styles.xml'));
  const rels = new Map();
  for (const m of (get('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\s[^>]*>/g)) rels.set(attr(m[0], 'Id'), attr(m[0], 'Target'));
  const sheets = new Map();
  for (const m of (get('xl/workbook.xml') || '').matchAll(/<sheet\s[^>]*>/g)) {
    const name = attr(m[0], 'name');
    let target = rels.get(attr(m[0], 'r:id'));
    if (!target) continue;
    target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const xml = get(target);
    if (!xml) continue;
    const rows = [];
    for (const rm of xml.matchAll(/<row\s([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const r = Number(attr(' ' + rm[1], 'r')) - 1;
      const cells = [];
      for (const cm of (rm[2] || '').matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = ' ' + cm[1];
        const ref = attr(tag, 'r');
        const t = attr(tag, 't');
        const body = cm[2] || '';
        const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val = null;
        if (t === 's') val = shared[Number(v)] ?? '';
        else if (t === 'inlineStr') val = textOf(body);
        else if (t === 'str' || t === 'e') val = v == null ? '' : ent(v);
        else if (t === 'b') val = v === '1';
        else if (v != null) val = dates.has(Number(attr(tag, 's') || 0)) ? serialToDate(v) : Number(v);
        cells[ref ? colNum(ref) : cells.length] = val;
      }
      rows[r] = Array.from(cells, (x) => (x === undefined ? null : x));
    }
    sheets.set(name, Array.from(rows, (x) => x || []));
  }
  return sheets;
}
