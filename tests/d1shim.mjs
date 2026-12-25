// D1 จำลองบน node:sqlite สำหรับทดสอบในเครื่อง
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

export const counter = { q: 0 };
class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, args.map((a) => (a === undefined ? null : a))); }
  _p() { return this.db.prepare(this.sql); }
  async all() { counter.q++; return { results: this._p().all(...this.args) }; }
  async first() { counter.q++; return this._p().get(...this.args) ?? null; }
  async run() {
    counter.q++;
    const r = this._p().run(...this.args);
    return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
}

export function makeD1(migrationsDir) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TEXT)');
  for (const f of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync(`${migrationsDir}/${f}`, 'utf8'));
    db.prepare("INSERT INTO d1_migrations (name, applied_at) VALUES (?, datetime('now'))").run(f);
  }
  // D1 จริงรับหลายชุดพร้อมกันได้ ตัวจำลองต่อคิวไว้ทีละชุด (sqlite ซ้อน transaction ไม่ได้)
  let lock = Promise.resolve();
  async function runBatch(stmts) {
    const q0 = counter.q;
    db.exec('BEGIN');
    try {
      const out = [];
      // เหมือน D1 จริง: คำสั่งอ่านคืน results ด้วย
      for (const s of stmts) out.push(/^\s*(SELECT|WITH|PRAGMA)\b/i.test(s.sql) ? { ...(await s.all()), meta: {} } : { results: [], ...(await s.run()) });
      db.exec('COMMIT');
      counter.q = q0 + 1; // D1 นับทั้งชุดเป็นคำขอเดียว
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return {
    raw: db,
    prepare: (sql) => new Stmt(db, sql),
    batch(stmts) {
      const p = lock.then(() => runBatch(stmts));
      lock = p.catch(() => {});
      return p;
    },
  };
}
