#!/usr/bin/env node
// แปลงไฟล์สำรอง actions-backup-YYYY-MM-DD.ndjson.gz เป็นไฟล์ SQL สำหรับกู้คืน
// ใช้กับฐานที่ใส่ migration ครบแล้ว (ฐานใหม่หรือฐานเดิม):
//   node scripts/backup-to-sql.mjs actions-backup-2027-01-05.ndjson.gz > restore.sql
//   npx wrangler d1 execute <ชื่อฐาน> --remote --file restore.sql
// ไฟล์ SQL ล้างข้อมูลเดิมในแต่ละตารางก่อนใส่ข้อมูลจากไฟล์สำรอง (ยกเว้นตาราง d1_migrations)
import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';

const file = process.argv[2];
if (!file) { console.error('ใช้: node scripts/backup-to-sql.mjs <ไฟล์สำรอง.ndjson.gz> > restore.sql'); process.exit(1); }
const lit = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const out = (s) => process.stdout.write(s + '\n');

const rl = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
let table = null, cols = null, batch = [], head = null;
const flush = () => {
  if (!batch.length) return;
  out(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES\n${batch.map((r) => `(${r.map(lit).join(', ')})`).join(',\n')};`);
  batch = [];
};
out('PRAGMA defer_foreign_keys = on;');
for await (const line of rl) {
  if (!line) continue;
  const o = JSON.parse(line);
  if (!head) { if (!o.actions_backup) throw new Error('ไม่ใช่ไฟล์สำรองของ ActionsTrue26'); head = o; out(`-- สำรองเมื่อ ${o.at} รุ่น ${o.version} โครงฐาน ${o.schema}`); continue; }
  if (!Array.isArray(o)) { flush(); table = o.table; cols = o.columns; if (table !== 'd1_migrations') out(`DELETE FROM "${table}";`); continue; }
  if (table === 'd1_migrations') continue;
  batch.push(o);
  if (batch.length >= 200) flush();
}
flush();
