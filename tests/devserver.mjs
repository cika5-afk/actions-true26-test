// เซิร์ฟเวอร์ทดลองในเครื่อง (ไม่ต้องมี wrangler): node tests/devserver.mjs [port] [--seed]
// ใช้ D1 จำลอง (node:sqlite) + ไฟล์ใน public/ · --seed สร้างโรงเรียนตัวอย่าง (ข้อมูลสมมติ) ให้ลองทุกบทบาท
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeD1 } from './d1shim.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const PORT = Number(process.argv.find((a) => /^\d+$/.test(a)) || 8787);
const worker = (await import(pathToFileURL(`${ROOT}/src/index.js`).href)).default;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const ASSETS = {
  async fetch(req) {
    let p = new URL(req.url).pathname;
    if (p === '/') p = '/index.html';
    try {
      const body = await readFile(`${ROOT}/public${p}`);
      return new Response(body, { headers: { 'content-type': TYPES[extname(p)] || 'application/octet-stream' } });
    } catch {
      return new Response(await readFile(`${ROOT}/public/index.html`), { headers: { 'content-type': TYPES['.html'] } });
    }
  },
};
const env = { DB: makeD1(`${ROOT}/migrations`), ASSETS, APP_VERSION: '0.2.0', RELEASES_URL: 'http://localhost/none', HUB_URL: 'http://localhost/none', SETUP_CODE: 'DEV-SETUP', APP_SECRET: 'dev-secret-'.padEnd(40, 'x') };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, i) => (String(u).startsWith('http://localhost/none') ? new Response('{}') : realFetch(u, i));
const ctx = { waitUntil() {} };

createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request(`https://localhost${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), env, ctx);
  const h = {};
  r.headers.forEach((v, k) => (h[k] = v));
  if (h['set-cookie']) h['set-cookie'] = h['set-cookie'].replace(/; Secure/g, ''); // http ในเครื่อง
  res.writeHead(r.status, h);
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log(`ActionsTrue26 dev: http://localhost:${PORT}`));

if (process.argv.includes('--seed')) {
  const { seed } = await import('./seed-demo.mjs');
  await seed(worker, env);
  console.log('สร้างโรงเรียนตัวอย่างแล้ว');
}
