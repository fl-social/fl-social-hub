import { applyQuery, type Collection, type Query, type Store } from "@/lib/db";

/** An in-memory Store with the same semantics as the local file store (atomic create, putIf). */
export class MemoryStore implements Store {
  data: Record<string, Record<string, unknown>> = {};
  private col(c: Collection) { return (this.data[c] ??= {}); }
  async get<T>(c: Collection, id: string) { return (structuredClone(this.col(c)[id]) as T) ?? null; }
  async list<T>(c: Collection) { return Object.values(structuredClone(this.col(c))) as T[]; }
  async put<T extends object>(c: Collection, id: string, v: T) { this.col(c)[id] = structuredClone(v); }
  async remove(c: Collection, id: string) { delete this.col(c)[id]; }
  async create<T extends object>(c: Collection, id: string, v: T) {
    if (id in this.col(c)) return false;
    this.col(c)[id] = structuredClone(v);
    return true;
  }
  async increment(c: Collection, id: string, fields: Record<string, number>) {
    const doc = (this.col(c)[id] ??= {}) as Record<string, number>;
    for (const [k, n] of Object.entries(fields)) doc[k] = (doc[k] ?? 0) + n;
  }
  async query<T>(c: Collection, q: Query) { return applyQuery(await this.list<T>(c), q); }
  async putIf<T extends object>(c: Collection, id: string, v: T, cond: { field: string; expected: string | undefined }) {
    const cur = this.col(c)[id] as Record<string, unknown> | undefined;
    if (!cur || cur[cond.field] !== cond.expected) return false;
    this.col(c)[id] = structuredClone(v);
    return true;
  }
  async prune() { return 0; }
}
