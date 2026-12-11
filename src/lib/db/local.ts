import "server-only";
import fs from "fs";
import path from "path";
import { applyQuery, type Collection, type Query, type Store } from "./index";

/** File-backed store for local development only. Production uses Firestore. */
type Data = Record<string, Record<string, unknown>>;

const DIR = path.join(process.cwd(), ".data");
const FILE = path.join(DIR, "db.json");

function load(): Data {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

function save(data: Data) {
  fs.mkdirSync(DIR, { recursive: true });
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, FILE);
}

export class LocalStore implements Store {
  async get<T>(col: Collection, id: string) {
    return ((load()[col] ?? {})[id] as T) ?? null;
  }
  async list<T>(col: Collection) {
    return Object.values(load()[col] ?? {}) as T[];
  }
  async put<T extends object>(col: Collection, id: string, value: T) {
    const data = load();
    data[col] = { ...(data[col] ?? {}), [id]: value };
    save(data);
  }
  async increment(col: Collection, id: string, fields: Record<string, number>) {
    const data = load();
    const doc = ((data[col] ??= {})[id] ?? {}) as Record<string, number>;
    for (const [k, v] of Object.entries(fields)) doc[k] = (doc[k] ?? 0) + v;
    data[col][id] = doc;
    save(data);
  }
  async query<T>(col: Collection, q: Query) {
    return applyQuery(Object.values(load()[col] ?? {}) as T[], q);
  }
  async putIf<T extends object>(col: Collection, id: string, value: T, cond: { field: string; expected: string | undefined }) {
    const data = load();
    const cur = data[col]?.[id] as Record<string, unknown> | undefined;
    if (!cur || cur[cond.field] !== cond.expected) return false;
    data[col][id] = value;
    save(data);
    return true;
  }
  async prune(col: Collection, field: string, before: string, idPrefix?: string) {
    const data = load();
    let n = 0;
    for (const [id, doc] of Object.entries(data[col] ?? {})) {
      const v = (doc as Record<string, unknown>)[field];
      if ((!idPrefix || id.startsWith(idPrefix)) && typeof v === "string" && v < before) { delete data[col][id]; n++; }
    }
    if (n) save(data);
    return n;
  }
  async create<T extends object>(col: Collection, id: string, value: T) {
    const data = load();
    if (data[col]?.[id]) return false;
    data[col] = { ...(data[col] ?? {}), [id]: value };
    save(data);
    return true;
  }
  async remove(col: Collection, id: string) {
    const data = load();
    if (data[col]) delete data[col][id];
    save(data);
  }
}
