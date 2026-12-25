// ฐานข้อมูลเปล่า: เปิดหน้าตั้งค่าครั้งแรกแล้วระบบสร้างโครงฐานข้อมูลเอง (ติดตั้งผ่านหน้า Cloudflare)
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { makeD1 } from './d1shim.mjs';
const ROOT = resolve(process.argv[2] || '.');
const worker = (await import(pathToFileURL(`${ROOT}/src/index.js`).href)).default;
const DB = makeD1(mkdtempSync(`${tmpdir()}/empty-`));
DB.raw.exec('DROP TABLE d1_migrations');
const env = { DB, ASSETS: { fetch: async () => new Response('x') }, SETUP_CODE: 'BOOT-SETUP-1', APP_SECRET: 'y'.repeat(40), APP_VERSION: 't' };
const get = async (p) => { const r = await worker.fetch(new Request('https://t.example' + p), env, { waitUntil() {} }); return [r.status, await r.json()]; };
let [st, d] = await get('/api/setup/status');
assert.equal(st, 200); assert.equal(d.step, 'claim');
const ref = makeD1(`${ROOT}/migrations`).raw;
const names = (db) => db.prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY 1, 2").all().map((r) => `${r.type}:${r.name}`).join(',');
assert.equal(names(DB.raw), names(ref), 'โครงฐานเหมือน migration');
assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM roles').get().n, ref.prepare('SELECT COUNT(*) n FROM roles').get().n, 'ข้อมูลตั้งต้นครบ');
assert.equal(DB.raw.prepare('SELECT name FROM d1_migrations').get().name, '0001_baseline.sql');
// เรียกซ้ำไม่สร้างซ้ำ
[st] = await get('/api/setup/status'); assert.equal(st, 200);
assert.ok(readFileSync(`${ROOT}/src/schema.js`, 'utf8').includes('CREATE TABLE users'), 'schema.js ตรงกับ migration');
console.log('ติดตั้งฐานข้อมูลเปล่าเอง: ผ่าน', DB.raw.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table'").get().n, 'ตาราง');
