// การเข้าระบบ: รหัสผ่าน, Google, เซสชัน, คำเชิญ
import { all, one, run, audit, getSetting } from './db.js';
import {
  HttpError, json, need, readJson, randomToken, sha256, hashPassword, verifyPassword, needsRehash,
  decryptSecret, fromB64url, sqlNow,
} from './util.js';

const COOKIE = 'at26_session';
const SESSION_DAYS = 30;

export function cookieHeader(name, value, maxAge) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function readCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}

export async function createSession(env, request, userId) {
  const token = randomToken();
  await run(
    env.DB,
    'INSERT INTO sessions (token_hash, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)',
    await sha256(token),
    userId,
    sqlNow(SESSION_DAYS * 864e5),
    (request.headers.get('user-agent') || '').slice(0, 200),
  );
  return cookieHeader(COOKIE, token, SESSION_DAYS * 86400);
}

// คืนผู้ใช้ปัจจุบันพร้อมบทบาท หรือ null
export async function currentUser(env, request) {
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  // ถามฐานข้อมูลครั้งเดียว (ผู้ใช้ + บทบาท + ต้องเปลี่ยนรหัสหรือไม่) เพราะทุกคำขอต้องผ่านตรงนี้
  const row = await one(
    env.DB,
    `SELECT u.id, u.kind, u.display_name, u.email, u.status,
            (SELECT group_concat(r.role_key, char(31)) FROM user_roles r WHERE r.user_id = u.id) AS roles_list,
            (SELECT MAX(a.must_change) FROM auth_identities a WHERE a.user_id = u.id AND a.provider = 'password') AS mc
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > datetime('now')`,
    await sha256(token),
  );
  if (!row || row.status !== 'active') return null;
  const { roles_list, mc, ...user } = row;
  return { ...user, roles: roles_list ? roles_list.split(String.fromCharCode(31)) : [], must_change: !!mc };
}

export const hasRole = (user, ...roles) => !!user && (user.roles.includes('admin') || roles.some((r) => user.roles.includes(r)));

export function requireUser(user) {
  if (!user) throw new HttpError(401, 'กรุณาเข้าระบบ');
  return user;
}

export function requireRole(user, ...roles) {
  requireUser(user);
  if (!hasRole(user, ...roles)) throw new HttpError(403, 'ไม่มีสิทธิ์ทำรายการนี้');
  return user;
}

// ---------- รหัสผ่าน ----------
const MAX_FAILS = 10; // ต่อ 15 นาที

async function tooManyAttempts(db, key) {
  const r = await one(db, "SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > datetime('now', '-15 minutes')", key);
  return r.n >= MAX_FAILS;
}

// เข้าระบบด้วย "อีเมล / รหัสครู / เลขประจำตัวนักเรียน / เบอร์โทรผู้ปกครอง" + รหัสผ่าน
async function findPasswordLogin(db, id) {
  const sel = `SELECT u.id, u.status, a.secret, a.must_change FROM auth_identities a JOIN users u ON u.id = a.user_id WHERE a.provider = 'password'`;
  if (id.includes('@')) return one(db, `${sel} AND a.subject = ? COLLATE NOCASE`, id);
  const staff = await one(db, 'SELECT user_id FROM staff_profiles WHERE staff_code = ? COLLATE NOCASE', id);
  if (staff) return one(db, `${sel} AND a.user_id = ? ORDER BY a.id LIMIT 1`, staff.user_id);
  const stu = await one(db, `${sel} AND a.subject = ?`, 'stu:' + id);
  if (stu) return stu;
  const phone = id.replace(/\D/g, '');
  return phone.length >= 9 ? one(db, `${sel} AND a.subject = ?`, 'phone:' + phone) : null;
}

export async function loginPassword(env, request) {
  const body = await readJson(request);
  const id = String(body.login || body.email || '').trim();
  const { password } = body;
  need(id && password, 'กรอกรหัสประจำตัวหรืออีเมล และรหัสผ่าน');
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const keyEmail = 'e:' + id.toLowerCase();
  if ((await tooManyAttempts(env.DB, keyEmail)) || (await tooManyAttempts(env.DB, 'i:' + ip))) {
    throw new HttpError(429, 'ลองผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่');
  }
  const row = await findPasswordLogin(env.DB, id);
  const ok = row && row.status === 'active' && (await verifyPassword(password, row.secret));
  if (!ok) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO login_attempts (key) VALUES (?)').bind(keyEmail),
      env.DB.prepare('INSERT INTO login_attempts (key) VALUES (?)').bind('i:' + ip),
      env.DB.prepare("DELETE FROM login_attempts WHERE at < datetime('now', '-1 day')"),
    ]);
    throw new HttpError(401, 'รหัสประจำตัว/อีเมล หรือรหัสผ่านไม่ถูกต้อง');
  }
  // รหัสแบบเก่า/รอบไม่ตรง: เข้ารหัสใหม่ด้วยกุญแจลับ (ยกเว้นรหัสเริ่มต้นที่ยังต้องเปลี่ยน)
  if (needsRehash(row.secret) && !row.must_change) await env.DB.prepare("UPDATE auth_identities SET secret = ? WHERE user_id = ? AND provider = 'password' AND secret = ?").bind(await hashPassword(password), row.id, row.secret).run();
  const cookie = await createSession(env, request, row.id);
  await audit(env.DB, row.id, 'auth.login', 'users', row.id, undefined, { via: 'password' });
  return json({ ok: true }, 200, { 'set-cookie': cookie });
}

export async function logout(env, request) {
  const token = readCookie(request, COOKIE);
  if (token) await run(env.DB, 'DELETE FROM sessions WHERE token_hash = ?', await sha256(token));
  return json({ ok: true }, 200, { 'set-cookie': cookieHeader(COOKIE, '', 0) });
}

export function checkPasswordStrength(pw) {
  need(typeof pw === 'string' && pw.length >= 10, 'รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร');
}

export async function setPassword(db, userId, email, password) {
  checkPasswordStrength(password);
  const secret = await hashPassword(password);
  await run(
    db,
    `INSERT INTO auth_identities (user_id, provider, subject, secret) VALUES (?, 'password', ?, ?)
     ON CONFLICT(provider, subject) DO UPDATE SET secret = excluded.secret, user_id = excluded.user_id`,
    userId,
    String(email).toLowerCase(),
    secret,
  );
}

// ---------- คำเชิญ ----------
export async function createInvite(db, userId, origin) {
  const token = randomToken(24);
  await run(db, 'INSERT INTO invites (token_hash, user_id, expires_at) VALUES (?, ?, ?)', await sha256(token), userId, sqlNow(14 * 864e5));
  return `${origin}/#/invite/${token}`;
}

// ให้หน้าเชิญรู้ว่าเป็นครู (อีเมล) หรือผู้ปกครอง (ต้องกรอกเบอร์โทร)
export async function inviteInfo(env, url) {
  const token = url.searchParams.get('token') || '';
  const inv = await one(
    env.DB,
    `SELECT u.kind, u.display_name FROM invites i JOIN users u ON u.id = i.user_id
      WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > datetime('now')`,
    await sha256(token),
  );
  need(inv, 'ลิงก์เชิญหมดอายุหรือใช้ไปแล้ว ขอลิงก์ใหม่จากครูหรือผู้ดูแล', 410);
  return json({ kind: inv.kind, display_name: inv.display_name });
}

export async function acceptInvite(env, request) {
  const { token, password, phone } = await readJson(request);
  need(token, 'ลิงก์เชิญไม่ถูกต้อง');
  const inv = await one(
    env.DB,
    `SELECT i.token_hash, u.id, u.email, u.kind FROM invites i JOIN users u ON u.id = i.user_id
      WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > datetime('now')`,
    await sha256(token),
  );
  need(inv, 'ลิงก์เชิญหมดอายุหรือใช้ไปแล้ว ขอลิงก์ใหม่จากครูหรือผู้ดูแล', 410);
  if (inv.email) await setPassword(env.DB, inv.id, inv.email, password);
  else {
    // ผู้ปกครอง: ใช้เบอร์โทรเป็นชื่อเข้าระบบ
    const digits = String(phone || '').replace(/\D/g, '');
    need(/^0\d{8,9}$/.test(digits), 'กรอกเบอร์โทรศัพท์มือถือ 10 หลัก');
    checkPasswordStrength(password);
    const taken = await one(env.DB, "SELECT user_id FROM auth_identities WHERE provider = 'password' AND subject = ?", 'phone:' + digits);
    if (taken && taken.user_id !== inv.id) {
      // ผู้ปกครองคนเดิมมีลูกหลายคน: ผูกลูกคนนี้เข้ากับบัญชีเดิม แต่ต้องใส่รหัสผ่านเดิมให้ถูก
      const old = await one(env.DB, "SELECT secret FROM auth_identities WHERE provider = 'password' AND subject = ?", 'phone:' + digits);
      need(await verifyPassword(password, old.secret), 'เบอร์นี้มีบัญชีแล้ว ใส่รหัสผ่านเดิมของบัญชีนั้นเพื่อเพิ่มบุตรหลานอีกคน', 409);
      await env.DB.batch([
        env.DB.prepare('UPDATE guardians SET user_id = ? WHERE user_id = ?').bind(taken.user_id, inv.id),
        env.DB.prepare("UPDATE invites SET used_at = datetime('now') WHERE token_hash = ?").bind(inv.token_hash),
        env.DB.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").bind(inv.id),
      ]);
      const cookie = await createSession(env, request, taken.user_id);
      return json({ ok: true, merged: true }, 200, { 'set-cookie': cookie });
    }
    await run(
      env.DB,
      `INSERT INTO auth_identities (user_id, provider, subject, secret) VALUES (?, 'password', ?, ?)
       ON CONFLICT(provider, subject) DO UPDATE SET secret = excluded.secret`,
      inv.id, 'phone:' + digits, await hashPassword(password),
    );
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE invites SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL").bind(inv.id),
    env.DB.prepare("UPDATE users SET status = 'active' WHERE id = ?").bind(inv.id),
    // ใช้ลิงก์เป็นการตั้งรหัสใหม่: ออกจากระบบทุกเครื่องเดิม
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(inv.id),
  ]);
  const cookie = await createSession(env, request, inv.id);
  return json({ ok: true }, 200, { 'set-cookie': cookie });
}

// ผู้ใช้เปลี่ยนรหัสผ่านของตัวเอง (นักเรียนควรเปลี่ยนจากรหัสเริ่มต้น)
export async function changePassword(env, request, user) {
  requireUser(user);
  const { current, password } = await readJson(request);
  const id = await one(env.DB, "SELECT id, secret FROM auth_identities WHERE user_id = ? AND provider = 'password' ORDER BY id LIMIT 1", user.id);
  need(id, 'บัญชีนี้เข้าระบบด้วย Google ไม่มีรหัสผ่าน');
  need(await verifyPassword(current || '', id.secret), 'รหัสผ่านเดิมไม่ถูกต้อง', 403);
  if (user.kind === 'student') need(typeof password === 'string' && password.length >= 8, 'รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัว');
  else checkPasswordStrength(password);
  need(password !== current, 'รหัสผ่านใหม่ต้องไม่ซ้ำรหัสเดิม');
  await run(env.DB, "UPDATE auth_identities SET secret = ?, must_change = 0 WHERE user_id = ? AND provider = 'password'", await hashPassword(password), user.id);
  await audit(env.DB, user.id, 'auth.password', 'users', user.id);
  return json({ ok: true });
}

// ---------- Google ----------
async function googleConfig(env) {
  const g = await getSetting(env.DB, 'auth.google');
  if (!g || !g.client_id || !g.client_secret_enc) return null;
  return { ...g, client_secret: await decryptSecret(g.client_secret_enc, env.APP_SECRET) };
}

export async function googleStart(env, request) {
  const g = await googleConfig(env);
  if (!g) return Response.redirect(new URL('/#/login?err=google_off', request.url).toString(), 302);
  const origin = new URL(request.url).origin;
  const state = randomToken(16);
  const p = new URLSearchParams({
    client_id: g.client_id,
    redirect_uri: `${origin}/api/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  if (g.hd) p.set('hd', g.hd);
  return new Response(null, {
    status: 302,
    headers: {
      location: `https://accounts.google.com/o/oauth2/v2/auth?${p}`,
      'set-cookie': cookieHeader('at26_oauth', state, 600),
    },
  });
}

export async function googleCallback(env, request) {
  const url = new URL(request.url);
  const back = (err) => Response.redirect(`${url.origin}/#/login?err=${err}`, 302);
  const state = readCookie(request, 'at26_oauth');
  if (!state || state !== url.searchParams.get('state')) return back('state');
  const g = await googleConfig(env);
  if (!g) return back('google_off');

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: url.searchParams.get('code') || '',
      client_id: g.client_id,
      client_secret: g.client_secret,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) return back('google_token');
  const { id_token } = await tokenRes.json();
  // id_token ได้มาจาก Google โดยตรงผ่าน TLS จึงอ่าน payload ได้โดยไม่ต้องตรวจลายเซ็น
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(id_token.split('.')[1])));
  if (claims.aud !== g.client_id || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) return back('google_claims');
  if (!claims.email_verified) return back('google_email');
  if (g.hd && claims.hd !== g.hd) return back('google_domain');

  let user = await one(
    env.DB,
    "SELECT u.id, u.status FROM auth_identities a JOIN users u ON u.id = a.user_id WHERE a.provider = 'google' AND a.subject = ?",
    claims.sub,
  );
  if (!user) {
    user = await one(env.DB, "SELECT id, status FROM users WHERE email = ? COLLATE NOCASE AND kind = 'staff'", claims.email);
    if (!user) return back('no_account');
    await run(env.DB, "INSERT INTO auth_identities (user_id, provider, subject) VALUES (?, 'google', ?)", user.id, claims.sub);
    if (user.status === 'invited') {
      await run(env.DB, "UPDATE users SET status = 'active' WHERE id = ?", user.id);
      user.status = 'active';
    }
  }
  if (user.status !== 'active') return back('disabled');
  const cookie = await createSession(env, request, user.id);
  await audit(env.DB, user.id, 'auth.login', 'users', user.id, undefined, { via: 'google' });
  const h = new Headers({ location: `${url.origin}/#/home` });
  h.append('set-cookie', cookie);
  h.append('set-cookie', cookieHeader('at26_oauth', '', 0));
  return new Response(null, { status: 302, headers: h });
}
