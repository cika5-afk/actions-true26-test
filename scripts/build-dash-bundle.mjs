// รวมโค้ด Worker + ไฟล์หน้าเว็บ เป็น bundle.json ไฟล์เดียว สำหรับอัปโหลดผ่านหน้า dashboard (Worker ทดสอบเท่านั้น)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const root = process.argv[2];
const out = process.argv[3];
const modules = {};
for (const f of readdirSync(root + '/src')) if (f.endsWith('.js')) modules[f] = readFileSync(`${root}/src/${f}`, 'utf8');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };
const assets = {};
for (const f of readdirSync(root + '/public')) {
  const ext = f.split('.').pop();
  if (!TYPES[ext]) throw new Error('ไม่รู้จักชนิดไฟล์ ' + f);
  assets['/' + f] = [TYPES[ext], readFileSync(`${root}/public/${f}`, 'utf8')];
}
modules['_assets.js'] = 'export const ASSETS = ' + JSON.stringify(assets) + ';\n';
modules['_entry.js'] = `import app from './index.js';
import { ASSETS } from './_assets.js';
// แทน static assets ของ wrangler: ตรงชื่อไฟล์ก่อน, /site → site.html, ที่เหลือคืน index.html (single-page app)
const assetFetcher = {
  async fetch(req) {
    const p = new URL(req.url).pathname;
    let hit = ASSETS[p] || ASSETS[p + '.html'] || (p === '/' ? ASSETS['/index.html'] : null);
    const isFile = !!hit;
    if (!hit) hit = ASSETS['/index.html'];
    const [type, body] = hit;
    const h = { 'content-type': type, 'x-content-type-options': 'nosniff' };
    h['cache-control'] = (p === '/sw.js' || type.startsWith('text/html') || !isFile) ? 'no-cache' : 'public, max-age=3600';
    return new Response(req.method === 'HEAD' ? null : body, { status: 200, headers: h });
  },
};
const wrap = (env) => ({ ...env, ASSETS: assetFetcher });
export default {
  ...app,
  fetch: (req, env, ctx) => app.fetch(req, wrap(env), ctx),
  ...(app.scheduled ? { scheduled: (ev, env, ctx) => app.scheduled(ev, wrap(env), ctx) } : {}),
};
`;
writeFileSync(out, JSON.stringify({ main: '_entry.js', modules }));
console.log('modules', Object.keys(modules).length, 'bytes', JSON.stringify(modules).length, 'scheduled?', /scheduled/.test(modules['index.js']));
