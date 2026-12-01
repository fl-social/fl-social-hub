import "server-only";
import { randomUUID } from "crypto";

export type Collection = "members" | "posts" | "media" | "activity" | "settings" | "campaigns" | "planItems" | "groups" | "events" | "notifications" | "inbox" | "connections" | "metrics";

export interface Store {
  get<T>(col: Collection, id: string): Promise<T | null>;
  list<T>(col: Collection): Promise<T[]>;
  put<T extends object>(col: Collection, id: string, data: T): Promise<void>;
  remove(col: Collection, id: string): Promise<void>;
  /** Create only if it doesn't exist yet (atomic). Returns false when it already existed. */
  create<T extends object>(col: Collection, id: string, data: T): Promise<boolean>;
}

let store: Store | null = null;

export async function db(): Promise<Store> {
  if (store) return store;
  const backend = process.env.DATA_BACKEND ?? (process.env.K_SERVICE ? "firestore" : "local");
  if (backend === "firestore") {
    const { FirestoreStore } = await import("./firestore");
    store = new FirestoreStore();
  } else {
    const { LocalStore } = await import("./local");
    store = new LocalStore();
  }
  return store;
}

export const newId = () => randomUUID().replace(/-/g, "").slice(0, 16);
export const nowIso = () => new Date().toISOString();
