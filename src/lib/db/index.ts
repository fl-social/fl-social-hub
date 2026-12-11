import "server-only";
import { randomUUID } from "crypto";

export type Collection = "members" | "posts" | "media" | "activity" | "settings" | "campaigns" | "planItems" | "groups" | "events" | "notifications" | "inbox" | "connections" | "metrics" | "channels" | "meetings";

export interface Store {
  get<T>(col: Collection, id: string): Promise<T | null>;
  list<T>(col: Collection): Promise<T[]>;
  put<T extends object>(col: Collection, id: string, data: T): Promise<void>;
  remove(col: Collection, id: string): Promise<void>;
  /** Create only if it doesn't exist yet (atomic). Returns false when it already existed. */
  create<T extends object>(col: Collection, id: string, data: T): Promise<boolean>;
  /** Adds to numeric fields atomically (creates the document if needed). */
  increment(col: Collection, id: string, fields: Record<string, number>): Promise<void>;
  /**
   * Only the matching / newest documents (reads far fewer than list). `where`, `range` and `newest` can be
   * combined (equality, then a from/to window, then newest first with a limit). `omit` leaves heavy fields out.
   */
  query<T>(col: Collection, q: Query): Promise<T[]>;
  /**
   * Saves only if the stored document's `field` still equals `expected` (optimistic locking; `undefined`
   * matches a missing field). Returns false when someone else changed it first, or it no longer exists.
   */
  putIf<T extends object>(col: Collection, id: string, data: T, cond: { field: string; expected: string | undefined }): Promise<boolean>;
  /** Deletes documents whose `field` (an ISO date) is before `before`; optionally only ids starting with `idPrefix`. */
  prune(col: Collection, field: string, before: string, idPrefix?: string): Promise<number>;
}

export type Query = {
  where?: [string, string];
  /** from: inclusive, to: exclusive (ISO strings compare in time order). */
  range?: { field: string; from?: string; to?: string };
  newest?: { field: string; limit: number };
  /** Top-level fields to leave out of the result (e.g. a meeting's transcript). */
  omit?: string[];
};

/** The same query run in memory (local file store, and the Firestore fallback). */
export function applyQuery<T>(docs: T[], q: Query): T[] {
  type D = Record<string, unknown>;
  let all = docs as unknown as D[];
  if (q.where) all = all.filter((x) => x[q.where![0]] === q.where![1]);
  if (q.range) {
    const { field, from, to } = q.range;
    all = all.filter((x) => {
      const v = x[field];
      if (typeof v !== "string") return false;
      return (!from || v >= from) && (!to || v < to);
    });
  }
  if (q.newest) all = [...all].sort((a, b) => String(b[q.newest!.field] ?? "").localeCompare(String(a[q.newest!.field] ?? ""))).slice(0, q.newest.limit);
  if (q.omit?.length) all = all.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !q.omit!.includes(k))));
  return all as unknown as T[];
}

let store: Store | null = null;

/**
 * Keeps recent reads in memory for a short while (per server instance) so one page doesn't read the
 * same collection several times, and nearby page loads share the result. Firestore's free tier allows
 * 50,000 document reads a day, so this matters. Any write through this instance clears what it touches.
 */
export const dataBackend = () => process.env.DATA_BACKEND ?? (process.env.K_SERVICE ? "firestore" : "local");
/** The quota day: Firestore's free allowance resets at midnight Pacific time. */
export const quotaDay = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
/** Usage record key: per day on Firestore (daily allowance), per month on Turso (monthly allowance). */
export const usageKey = (d = new Date()) => (dataBackend() === "turso" ? `usage-${d.toISOString().slice(0, 7)}` : `usage-${quotaDay(d)}`);
/** On Turso, a per-day record too, so the meter can show today against a daily share of the monthly allowance. */
export const usageDayKey = (d = new Date()) => `usage-day-${d.toISOString().slice(0, 10)}`;

class CachedStore implements Store {
  private counts = { reads: 0, writes: 0, deletes: 0 };
  private lastFlush = Date.now();
  /** Count what really reaches Firestore; saved to a usage record about once a minute per server instance. */
  private count(kind: "reads" | "writes" | "deletes", n: number) {
    this.counts[kind] += n;
    if (Date.now() - this.lastFlush > 60_000) void this.flush();
  }
  async flush(minGapMs = 0) {
    const c = this.counts;
    if (!c.reads && !c.writes && !c.deletes) return;
    if (Date.now() - this.lastFlush < minGapMs) return;
    this.counts = { reads: 0, writes: 0, deletes: 0 };
    this.lastFlush = Date.now();
    // The flush itself is one write (two on Turso, which also keeps a per-day record).
    const turso = dataBackend() === "turso";
    const add = { reads: c.reads, writes: c.writes + (turso ? 2 : 1), deletes: c.deletes };
    await Promise.all([
      this.inner.increment("settings", usageKey(), add),
      ...(turso ? [this.inner.increment("settings", usageDayKey(), add)] : []),
    ]).catch((e) => console.warn("[usage] flush failed", e));
  }
  private lists = new Map<Collection, { at: number; data: Promise<unknown[]> }>();
  private docs = new Map<string, { at: number; data: Promise<unknown> }>();
  private queries = new Map<string, { at: number; col: Collection; data: Promise<unknown[]> }>();
  /**
   * How long a read is reused, per collection. Each server instance keeps its own copy, so another
   * instance can show old data for this long after a save. Firestore's small daily allowance needs a
   * minute; Turso's is large, so edits show almost at once and only synced channel stats are kept longer.
   */
  constructor(private inner: Store, private ttlMs: (col: Collection) => number = () => 60_000) {}

  private fresh(at: number, col: Collection) { return Date.now() - at < this.ttlMs(col); }
  private forget(col: Collection, id: string) {
    this.lists.delete(col);
    this.docs.delete(`${col}/${id}`);
    for (const [k, q] of this.queries) if (q.col === col) this.queries.delete(k);
  }

  async list<T>(col: Collection): Promise<T[]> {
    const hit = this.lists.get(col);
    if (hit && this.fresh(hit.at, col)) return [...((await hit.data) as T[])];
    const data = this.inner.list<T>(col);
    data.then((x) => this.count("reads", Math.max(1, x.length)), () => undefined);
    this.lists.set(col, { at: Date.now(), data });
    data.catch(() => this.lists.delete(col));
    return [...(await data)];
  }
  async get<T>(col: Collection, id: string): Promise<T | null> {
    const key = `${col}/${id}`;
    const hit = this.docs.get(key);
    if (hit && this.fresh(hit.at, col)) return (await hit.data) as T | null;
    const data = this.inner.get<T>(col, id);
    this.count("reads", 1);
    this.docs.set(key, { at: Date.now(), data });
    data.catch(() => this.docs.delete(key));
    return data;
  }
  async put<T extends object>(col: Collection, id: string, data: T) { this.forget(col, id); await this.inner.put(col, id, data); this.count("writes", 1); this.forget(col, id); }
  async remove(col: Collection, id: string) { this.forget(col, id); await this.inner.remove(col, id); this.count("deletes", 1); this.forget(col, id); }
  async increment(col: Collection, id: string, fields: Record<string, number>) { await this.inner.increment(col, id, fields); this.count("writes", 1); this.forget(col, id); }
  async create<T extends object>(col: Collection, id: string, data: T) {
    const ok = await this.inner.create(col, id, data);
    this.count("writes", 1);
    if (ok) this.forget(col, id);
    return ok;
  }
  async putIf<T extends object>(col: Collection, id: string, data: T, cond: { field: string; expected: string | undefined }) {
    // Always forget: a failed save means our copy is stale, and the caller will read again.
    this.forget(col, id);
    const ok = await this.inner.putIf(col, id, data, cond);
    this.count("writes", 1);
    this.forget(col, id);
    return ok;
  }
  async prune(col: Collection, field: string, before: string, idPrefix?: string) {
    const n = await this.inner.prune(col, field, before, idPrefix);
    this.count("deletes", Math.max(1, n));
    this.lists.delete(col);
    for (const [k, q] of this.queries) if (q.col === col) this.queries.delete(k);
    for (const k of this.docs.keys()) if (k.startsWith(`${col}/`)) this.docs.delete(k);
    return n;
  }
  async query<T>(col: Collection, q: Query): Promise<T[]> {
    const key = `${col}?${JSON.stringify(q)}`;
    const hit = this.queries.get(key);
    if (hit && this.fresh(hit.at, col)) return [...((await hit.data) as T[])];
    const data = this.inner.query<T>(col, q);
    data.then((x) => this.count("reads", Math.max(1, x.length)), () => undefined);
    this.queries.set(key, { at: Date.now(), col, data });
    data.catch(() => this.queries.delete(key));
    return [...(await data)];
  }
}

export async function db(): Promise<Store> {
  if (store) return store;
  const backend = process.env.DATA_BACKEND ?? (process.env.K_SERVICE ? "firestore" : "local");
  if (backend === "turso") {
    const { TursoStore } = await import("./turso");
    // Meetings are always read fresh: a recording's transcript is rewritten by one request (speakers)
    // and read straight after by another (minutes), possibly on another server instance.
    store = new CachedStore(new TursoStore(), (col) => (col === "channels" ? 60_000 : col === "meetings" ? 0 : 2_000));
  } else if (backend === "firestore") {
    const { FirestoreStore } = await import("./firestore");
    store = new CachedStore(new FirestoreStore());
  } else {
    const { LocalStore } = await import("./local");
    store = new LocalStore();
  }
  return store;
}

export const newId = () => randomUUID().replace(/-/g, "").slice(0, 16);
export const nowIso = () => new Date().toISOString();

/** Saves pending usage counts now (called at the end of requests). */
export async function flushUsage() {
  if (store instanceof CachedStore) await store.flush(20_000);
}
