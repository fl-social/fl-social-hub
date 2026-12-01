import "server-only";
import { createClient, type Client } from "@libsql/client";
import type { Collection, Store } from "./index";

/**
 * Turso (cloud SQLite) storage. Every document lives in one table as JSON, keyed by collection + id,
 * with a few expression indexes for the lookups the app does often (status, newest first, per member).
 * Needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (a file: URL works for local testing).
 */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS docs (col TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (col, id)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS docs_status ON docs (col, json_extract(data, '$.status'))`,
  `CREATE INDEX IF NOT EXISTS docs_member ON docs (col, json_extract(data, '$.memberId'))`,
  `CREATE INDEX IF NOT EXISTS docs_received ON docs (col, json_extract(data, '$.receivedAt'))`,
  `CREATE INDEX IF NOT EXISTS docs_at ON docs (col, json_extract(data, '$.at'))`,
];
const FIELD = /^[A-Za-z_][A-Za-z0-9_]*$/;

export class TursoStore implements Store {
  private client: Client;
  private ready: Promise<void>;
  constructor(url = process.env.TURSO_DATABASE_URL!, authToken = process.env.TURSO_AUTH_TOKEN) {
    this.client = createClient({ url, authToken });
    this.ready = this.client.batch(SCHEMA, "write").then(() => undefined);
  }

  private rows<T>(rs: { rows: unknown[] }) {
    return rs.rows.map((r) => JSON.parse(String((r as unknown as { data: string }).data)) as T);
  }

  async get<T>(col: Collection, id: string) {
    await this.ready;
    const rs = await this.client.execute({ sql: "SELECT data FROM docs WHERE col = ? AND id = ?", args: [col, id] });
    return rs.rows.length ? this.rows<T>(rs)[0] : null;
  }
  async list<T>(col: Collection) {
    await this.ready;
    return this.rows<T>(await this.client.execute({ sql: "SELECT data FROM docs WHERE col = ?", args: [col] }));
  }
  async put<T extends object>(col: Collection, id: string, data: T) {
    await this.ready;
    await this.client.execute({
      sql: "INSERT INTO docs (col, id, data) VALUES (?, ?, ?) ON CONFLICT (col, id) DO UPDATE SET data = excluded.data",
      args: [col, id, JSON.stringify(data)],
    });
  }
  async remove(col: Collection, id: string) {
    await this.ready;
    await this.client.execute({ sql: "DELETE FROM docs WHERE col = ? AND id = ?", args: [col, id] });
  }
  async create<T extends object>(col: Collection, id: string, data: T) {
    await this.ready;
    const rs = await this.client.execute({ sql: "INSERT OR IGNORE INTO docs (col, id, data) VALUES (?, ?, ?)", args: [col, id, JSON.stringify(data)] });
    return rs.rowsAffected > 0;
  }
  async increment(col: Collection, id: string, fields: Record<string, number>) {
    await this.ready;
    const keys = Object.keys(fields).filter((k) => FIELD.test(k));
    if (!keys.length) return;
    const set = keys.map((k) => `'$.${k}', COALESCE(json_extract(data, '$.${k}'), 0) + ?`).join(", ");
    await this.client.execute({
      sql: `INSERT INTO docs (col, id, data) VALUES (?, ?, ?) ON CONFLICT (col, id) DO UPDATE SET data = json_set(data, ${set})`,
      args: [col, id, JSON.stringify(Object.fromEntries(keys.map((k) => [k, fields[k]]))), ...keys.map((k) => fields[k])],
    });
  }
  async query<T>(col: Collection, q: { where?: [string, string]; newest?: { field: string; limit: number } }) {
    await this.ready;
    if (q.where) {
      if (!FIELD.test(q.where[0])) throw new Error("Bad field name");
      return this.rows<T>(await this.client.execute({ sql: `SELECT data FROM docs WHERE col = ? AND json_extract(data, '$.${q.where[0]}') = ?`, args: [col, q.where[1]] }));
    }
    if (q.newest) {
      if (!FIELD.test(q.newest.field)) throw new Error("Bad field name");
      return this.rows<T>(await this.client.execute({
        sql: `SELECT data FROM docs WHERE col = ? ORDER BY json_extract(data, '$.${q.newest.field}') DESC LIMIT ?`,
        args: [col, Math.max(1, Math.min(5000, q.newest.limit))],
      }));
    }
    return this.list<T>(col);
  }

  /** Writes many documents at once (used when copying data in). */
  async putMany(docs: { col: Collection; id: string; data: object }[], onlyMissing = false) {
    await this.ready;
    for (let i = 0; i < docs.length; i += 200) {
      await this.client.batch(
        docs.slice(i, i + 200).map((d) => ({
          sql: onlyMissing
            ? "INSERT OR IGNORE INTO docs (col, id, data) VALUES (?, ?, ?)"
            : "INSERT INTO docs (col, id, data) VALUES (?, ?, ?) ON CONFLICT (col, id) DO UPDATE SET data = excluded.data",
          args: [d.col, d.id, JSON.stringify(d.data)],
        })),
        "write",
      );
    }
  }
  async count() {
    await this.ready;
    const rs = await this.client.execute("SELECT col, COUNT(*) AS n FROM docs GROUP BY col");
    return Object.fromEntries(rs.rows.map((r) => [String((r as unknown as { col: string }).col), Number((r as unknown as { n: number }).n)]));
  }
}
