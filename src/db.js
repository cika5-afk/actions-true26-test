// ตัวช่วยฐานข้อมูล D1 + ค่าตั้ง + บันทึกการแก้ไข

// D1 สะดุดชั่วคราวได้ (เครือข่ายหลุด ฐานถูกย้าย/รีเซ็ต) — คำสั่งอ่านลองใหม่ได้ไม่เกิน 2 ครั้ง
// คำสั่งเขียนไม่ลองซ้ำ เพราะอาจบันทึกไปแล้วแม้ได้ข้อผิดพลาดกลับมา
const TRANSIENT = /Network connection lost|storage caused object to be reset|reset because its code was updated|Cannot resolve D1 DB due to transient issue|D1 DB is overloaded|internal error|Too many requests queued/i;
const READ_ONLY = /^\s*(SELECT|WITH|PRAGMA)\b/i;
export const isTransient = (e) => TRANSIENT.test(String(e && e.message));
export async function retryRead(sql, fn, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries || !READ_ONLY.test(sql) || /RETURNING/i.test(sql) || !isTransient(e)) throw e;
      await new Promise((r) => setTimeout(r, 60 * i * i));
    }
  }
}
export const all = (db, sql, ...args) => retryRead(sql, async () => (await db.prepare(sql).bind(...args).all()).results);
export const one = (db, sql, ...args) => retryRead(sql, () => db.prepare(sql).bind(...args).first());
export const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();

// ข้อมูลการติดตั้ง (ขั้นตั้งค่า รุ่นที่ติดตั้ง แคช) เก็บใน settings คีย์ meta.* (ไม่ลง audit)
export async function getMeta(db, key) {
  const r = await one(db, 'SELECT value FROM settings WHERE key = ?', 'meta.' + key);
  return r ? JSON.parse(r.value) : null;
}

export const setMeta = (db, key, value) =>
  run(db, "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')", 'meta.' + key, JSON.stringify(String(value)));

// กติกาต่อภาคเรียน (ความดี/สาย/กักแถว) คีย์ rules.<term_id>.<ชนิด>
// เกณฑ์แยกช่วงชั้น: rules.<term>.<kind>.primary / .secondary ถ้าไม่มีใช้ rules.<term>.<kind>
export const stageGroup = (stage) => (['kindergarten', 'primary'].includes(stage) ? 'primary' : 'secondary');
export async function getRules(db, termId, kind, stage) {
  const keys = stage ? [`rules.${termId}.${kind}.${stageGroup(stage)}`, `rules.${termId}.${kind}`] : [`rules.${termId}.${kind}`];
  const rows = await all(db, `SELECT key, value FROM settings WHERE key IN (${keys.map(() => '?').join(',')})`, ...keys);
  for (const k of keys) { const r = rows.find((x) => x.key === k); if (r) return JSON.parse(r.value); }
  return {};
}
// เกณฑ์ทั้งสองช่วงชั้นในครั้งเดียว {primary, secondary}
export async function getStageRules(db, termId, kind) {
  const keys = [`rules.${termId}.${kind}`, `rules.${termId}.${kind}.primary`, `rules.${termId}.${kind}.secondary`];
  const rows = await all(db, 'SELECT key, value FROM settings WHERE key IN (?, ?, ?)', ...keys);
  const get = (k) => { const r = rows.find((x) => x.key === k); return r ? JSON.parse(r.value) : null; };
  const base = get(keys[0]) || {};
  return { primary: get(keys[1]) || base, secondary: get(keys[2]) || base };
}
export const rulesStmt = (db, termId, kind, rules, group) =>
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").bind(`rules.${termId}.${kind}${group ? '.' + group : ''}`, JSON.stringify(rules));

export async function getSetting(db, key, fallback = null) {
  const r = await one(db, 'SELECT value FROM settings WHERE key = ?', key);
  return r ? JSON.parse(r.value) : fallback;
}

export async function setSetting(db, key, value, userId) {
  const before = await getSetting(db, key);
  await run(
    db,
    `INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now'), updated_by = excluded.updated_by`,
    key,
    JSON.stringify(value),
    userId ?? null,
  );
  await audit(db, userId, 'settings.update', 'settings', key, redact(before), redact(value));
}

// ไม่เก็บค่าลับลง audit log
function redact(v) {
  if (!v || typeof v !== 'object') return v;
  const out = { ...v };
  for (const k of Object.keys(out)) if (/secret|password|token/i.test(k)) out[k] = out[k] ? '***' : out[k];
  return out;
}

export const audit = (db, userId, action, entity, entityId, before, after) =>
  run(
    db,
    'INSERT INTO audit_log (user_id, action, entity, entity_id, before, after) VALUES (?, ?, ?, ?, ?, ?)',
    userId ?? null,
    action,
    entity ?? null,
    entityId == null ? null : String(entityId),
    before === undefined ? null : JSON.stringify(before),
    after === undefined ? null : JSON.stringify(after),
  );

export const currentTerm = (db) =>
  one(db, 'SELECT * FROM academic_terms WHERE is_current = 1 ORDER BY year_be DESC, term_no DESC LIMIT 1');

export async function schemaVersion(db) {
  try {
    const r = await one(db, 'SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1');
    return r ? r.name : null;
  } catch {
    return null;
  }
}
