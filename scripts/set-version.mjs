// เปลี่ยนเลขรุ่นทุกจุดในครั้งเดียว: node scripts/set-version.mjs 0.6.1
import { readFileSync, writeFileSync } from 'node:fs';
const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v || '')) throw new Error('ใส่เลขรุ่นแบบ 0.6.1');
const old = JSON.parse(readFileSync('package.json', 'utf8')).version;
for (const f of ['package.json', 'wrangler.json', 'public/index.html', 'public/app.js', 'public/sw.js']) {
  const s = readFileSync(f, 'utf8');
  const n = s.replaceAll(`"version": "${old}"`, `"version": "${v}"`).replaceAll(`"APP_VERSION": "${old}"`, `"APP_VERSION": "${v}"`).replaceAll(`?v=${old}`, `?v=${v}`).replaceAll(`-v${old}'`, `-v${v}'`);
  if (n === s) throw new Error(`ไม่พบเลขรุ่น ${old} ใน ${f}`);
  writeFileSync(f, n);
}
console.log(`${old} -> ${v}`);
