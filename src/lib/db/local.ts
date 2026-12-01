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
