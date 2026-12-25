// รวม wrangler.json ตอนอัปเดตรุ่น: ใช้ของรุ่นใหม่เป็นหลัก แต่เก็บทุกอย่างที่เป็นของโรงเรียนไว้
// (ชื่อ Worker, โดเมน, ID ฐานข้อมูล/KV/R2, ที่เก็บไฟล์ที่โรงเรียนผูกเพิ่มเอง, vars ที่โรงเรียนเพิ่ม)
import { readFileSync, writeFileSync } from 'node:fs';

const [localPath, upstreamPath] = process.argv.slice(2);
const local = JSON.parse(readFileSync(localPath, 'utf8'));
const next = JSON.parse(readFileSync(upstreamPath, 'utf8'));
const PLACEHOLDER = /^[0-]+$/; // ID ในโค้ดกลางเป็นเลขศูนย์ล้วน

next.name = local.name;
for (const k of ['account_id', 'routes', 'route', 'workers_dev', 'preview_urls', 'keep_vars']) if (local[k] !== undefined) next[k] = local[k];

// ค่าที่เป็นของโรงเรียนในแต่ละ binding (ที่เหลือ เช่น migrations_dir ใช้ของรุ่นใหม่)
const OWN = {
  d1_databases: ['database_id', 'database_name', 'preview_database_id'],
  kv_namespaces: ['id', 'preview_id'],
  r2_buckets: ['bucket_name', 'preview_bucket_name', 'jurisdiction'],
};
for (const [kind, keys] of Object.entries(OWN)) {
  const mine = local[kind] || [];
  const out = (next[kind] || []).map((item) => {
    const m = mine.find((x) => x.binding === item.binding);
    const merged = { ...item };
    if (m) for (const k of keys) if (m[k] !== undefined) merged[k] = m[k];
    // binding ที่รุ่นใหม่เพิ่งเพิ่มและโรงเรียนยังไม่มี: เอา ID ศูนย์ออก ให้ wrangler สร้างให้ตอน deploy
    if (!m) for (const k of keys) if (PLACEHOLDER.test(String(merged[k] ?? 'x'))) delete merged[k];
    return merged;
  });
  // binding ที่โรงเรียนผูกเพิ่มเอง (เช่น BACKUP) ต้องไม่หาย
  for (const m of mine) if (!out.some((x) => x.binding === m.binding)) out.push(m);
  if (out.length) next[kind] = out;
}

// vars: ของรุ่นใหม่เป็นหลัก (รวมเลขรุ่น) เก็บเฉพาะชื่อที่โรงเรียนเพิ่มเอง
next.vars = { ...(local.vars || {}), ...(next.vars || {}) };
writeFileSync(upstreamPath, JSON.stringify(next, null, 2) + '\n');
console.log(`รวม wrangler.json แล้ว: ${next.name} รุ่น ${next.vars?.APP_VERSION}`);
