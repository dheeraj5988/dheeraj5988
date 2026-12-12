// node:sqlite-compatible wrapper around sql.js (SQLite compiled to WebAssembly).
// boot.js must set globalThis.__SQLJS (the initialised module) and optionally globalThis.__DEMO_DB_BYTES first.

const norm = (params) => params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

class StatementSync {
  constructor(owner, sql) { this.owner = owner; this.sql = sql; }
  #withStmt(params, fn) {
    const s = this.owner.raw.prepare(this.sql);
    try {
      if (params.length) s.bind(norm(params));
      return fn(s);
    } finally {
      s.free();
    }
  }
  get(...params) { return this.#withStmt(params, (s) => (s.step() ? s.getAsObject() : undefined)); }
  all(...params) {
    return this.#withStmt(params, (s) => {
      const rows = [];
      while (s.step()) rows.push(s.getAsObject());
      return rows;
    });
  }
  run(...params) {
    this.#withStmt(params, (s) => { s.step(); });
    const raw = this.owner.raw;
    return { changes: raw.getRowsModified(), lastInsertRowid: raw.exec('SELECT last_insert_rowid()')[0].values[0][0] };
  }
}

export class DatabaseSync {
  constructor() {
    const SQL = globalThis.__SQLJS;
    if (!SQL) throw new Error('sql.js not initialised');
    const bytes = globalThis.__DEMO_DB_BYTES;
    this.raw = bytes ? new SQL.Database(bytes) : new SQL.Database();
    globalThis.__DEMO_DB = this;
  }
  exec(sql) { this.raw.exec(sql); }
  prepare(sql) { return new StatementSync(this, sql); }
  close() {}
  /** Snapshot for persistence. sql.js reopens the connection on export, so connection pragmas are restored. */
  exportBytes() {
    const b = this.raw.export();
    this.raw.exec('PRAGMA foreign_keys = ON;');
    return b;
  }
}

export default { DatabaseSync };
