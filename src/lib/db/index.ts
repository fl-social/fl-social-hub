import "server-only";
import { randomUUID } from "crypto";

export type Collection = "members" | "posts" | "media" | "activity" | "settings" | "campaigns" | "planItems" | "groups" | "events" | "notifications" | "inbox" | "connections" | "metrics" | "channels";

export interface Store {
  get<T>(col: Collection, id: string): Promise<T | null>;
  list<T>(col: Collection): Promise<T[]>;
  put<T extends object>(col: Collection, id: string, data: T): Promise<void>;
  remove(col: Collection, id: string): Promise<void>;
  /** Create only if it doesn't exist yet (atomic). Returns false when it already existed. */
  create<T extends object>(col: Collection, id: string, data: T): Promise<boolean>;
  /** Only the matching / newest documents (reads far fewer than list). Use either `where` or `newest`, not both. */
  query<T>(col: Collection, q: { where?: [string, string]; newest?: { field: string; limit: number } }): Promise<T[]>;
}

let store: Store | null = null;

/**
 * Keeps recent reads in memory for a short while (per server instance) so one page doesn't read the
 * same collection several times, and nearby page loads share the result. Firestore's free tier allows
 * 50,000 document reads a day, so this matters. Any write through this instance clears what it touches.
 */
class CachedStore implements Store {
  private lists = new Map<Collection, { at: number; data: Promise<unknown[]> }>();
  private docs = new Map<string, { at: number; data: Promise<unknown> }>();
  private queries = new Map<string, { at: number; col: Collection; data: Promise<unknown[]> }>();
  constructor(private inner: Store, private ttlMs = 60_000) {}

  private fresh(at: number) { return Date.now() - at < this.ttlMs; }
  private forget(col: Collection, id: string) {
    this.lists.delete(col);
    this.docs.delete(`${col}/${id}`);
    for (const [k, q] of this.queries) if (q.col === col) this.queries.delete(k);
  }

  async list<T>(col: Collection): Promise<T[]> {
    const hit = this.lists.get(col);
    if (hit && this.fresh(hit.at)) return [...((await hit.data) as T[])];
    const data = this.inner.list<T>(col);
    this.lists.set(col, { at: Date.now(), data });
    data.catch(() => this.lists.delete(col));
    return [...(await data)];
  }
  async get<T>(col: Collection, id: string): Promise<T | null> {
    const key = `${col}/${id}`;
    const hit = this.docs.get(key);
    if (hit && this.fresh(hit.at)) return (await hit.data) as T | null;
    const data = this.inner.get<T>(col, id);
    this.docs.set(key, { at: Date.now(), data });
    data.catch(() => this.docs.delete(key));
    return data;
  }
  async put<T extends object>(col: Collection, id: string, data: T) { this.forget(col, id); await this.inner.put(col, id, data); this.forget(col, id); }
  async remove(col: Collection, id: string) { this.forget(col, id); await this.inner.remove(col, id); this.forget(col, id); }
  async create<T extends object>(col: Collection, id: string, data: T) {
    const ok = await this.inner.create(col, id, data);
    if (ok) this.forget(col, id);
    return ok;
  }
  async query<T>(col: Collection, q: { where?: [string, string]; newest?: { field: string; limit: number } }): Promise<T[]> {
    const key = `${col}?${JSON.stringify(q)}`;
    const hit = this.queries.get(key);
    if (hit && this.fresh(hit.at)) return [...((await hit.data) as T[])];
    const data = this.inner.query<T>(col, q);
    this.queries.set(key, { at: Date.now(), col, data });
    data.catch(() => this.queries.delete(key));
    return [...(await data)];
  }
}

export async function db(): Promise<Store> {
  if (store) return store;
  const backend = process.env.DATA_BACKEND ?? (process.env.K_SERVICE ? "firestore" : "local");
  if (backend === "firestore") {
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
