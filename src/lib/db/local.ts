import "server-only";
import fs from "fs";
import path from "path";
import type { Collection, Store } from "./index";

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
  async query<T>(col: Collection, q: { where?: [string, string]; newest?: { field: string; limit: number } }) {
    let all = Object.values(load()[col] ?? {}) as Record<string, unknown>[];
    if (q.where) all = all.filter((x) => x[q.where![0]] === q.where![1]);
    else if (q.newest) all = all.sort((a, b) => String(b[q.newest!.field]).localeCompare(String(a[q.newest!.field]))).slice(0, q.newest.limit);
    return all as T[];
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
