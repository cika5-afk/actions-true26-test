// สร้าง src/schema.js จาก migrations/0001_baseline.sql (รันทุกครั้งที่แก้ไฟล์ migration)
// ใช้ติดตั้งฐานข้อมูลเปล่าเองตอนเปิดระบบครั้งแรก กรณีติดตั้งผ่านหน้า Cloudflare โดยไม่ได้รัน wrangler
// ใช้: node scripts/gen-schema.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync(new URL('../migrations/0001_baseline.sql', import.meta.url), 'utf8')
  .split('\n').map((l) => l.replace(/--.*$/, '').trimEnd()).join('\n');
const out = []; let cur = '';
for (const part of src.split(/(;)/)) {
  cur += part;
  if (part !== ';') continue;
  if (/CREATE\s+TRIGGER/i.test(cur) && !/\bEND\s*;$/i.test(cur.trim())) continue; // trigger มี ; ข้างใน
  const s = cur.trim().replace(/\n\s*/g, '\n').replace(/;$/, '');
  if (s) out.push(s);
  cur = '';
}
if (cur.trim()) out.push(cur.trim());
writeFileSync(new URL('../src/schema.js', import.meta.url),
  `// สร้างอัตโนมัติจาก migrations/0001_baseline.sql ด้วย scripts/gen-schema.mjs — ห้ามแก้ไฟล์นี้เอง\nexport const BASELINE_NAME = '0001_baseline.sql';\nexport const BASELINE = ${JSON.stringify(out, null, 0).replace(/","/g, '",\n"')};\n`);
console.log('statements:', out.length);
