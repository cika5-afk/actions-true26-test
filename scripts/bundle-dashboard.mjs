// รวมโค้ด Worker + ไฟล์หน้าเว็บเป็นไฟล์เดียว สำหรับขึ้นระบบผ่านหน้า Cloudflare (ไม่ต้องมี wrangler)
// ไฟล์หน้าเว็บฝังอยู่ในโมดูล assets.js และ entry.js ทำหน้าที่แทน binding ASSETS
// ใช้: node scripts/bundle-dashboard.mjs <ไฟล์ปลายทาง.json>
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
const ROOT = new URL('..', import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.png': 'image/png', '.LICENSE': 'text/plain; charset=utf-8' };
const assets = {};
for (const f of walk(join(ROOT, 'public'))) assets['/' + relative(join(ROOT, 'public'), f)] = [TYPES[extname(f)] || 'application/octet-stream', readFileSync(f).toString('base64')];
const modules = {};
for (const f of readdirSync(join(ROOT, 'src')).filter((f) => f.endsWith('.js'))) modules[f] = readFileSync(join(ROOT, 'src', f), 'utf8');
modules['assets.js'] = `export const FILES = ${JSON.stringify(assets)};\n`;
modules['entry.js'] = `import app from './index.js';
import { FILES } from './assets.js';
const bin = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const ASSETS = { async fetch(req) {
  const u = new URL(req.url);
  let p = decodeURIComponent(u.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = FILES[p] || FILES[p + '.html'] || (!/\\.[a-z0-9]+$/i.test(p) ? FILES['/index.html'] : null);
  if (!f) return new Response('Not found', { status: 404 });
  const html = f[0].startsWith('text/html') || p === '/sw.js';
  return new Response(bin(f[1]), { headers: { 'content-type': f[0], 'cache-control': html ? 'no-cache' : u.search ? 'public, max-age=86400' : 'public, max-age=300', 'x-content-type-options': 'nosniff' } });
} };
const withAssets = (env) => ({ ...env, ASSETS });
export default {
  fetch: (req, env, ctx) => app.fetch(req, withAssets(env), ctx),
  scheduled: (ev, env, ctx) => app.scheduled(ev, withAssets(env), ctx),
};
`;
const out = process.argv[2] || 'bundle.json';
writeFileSync(out, JSON.stringify({ version: JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version, main: 'entry.js', modules }));
console.log(out, (statSync(out).size / 1024).toFixed(0) + ' KB', Object.keys(modules).length, 'modules', Object.keys(assets).length, 'assets');
