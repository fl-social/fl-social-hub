/**
 * Browser-only: keeps the editor's project on this device (IndexedDB) so a refresh or crash
 * doesn't lose the edit. Videos and photos are kept by reference (name + where they came from),
 * not copied: after a restore, people add the same files again and they slot back in.
 * The music file is small, so it is stored as it is.
 */
import type { Project } from "@/lib/studio/types";

export type SavedAsset = { id: string; key: string; name: string; kind: "video" | "image" };
export type SavedEdit = {
  savedAt: string;
  project: Project;
  assets: SavedAsset[];
  draft?: { title?: string; caption?: string };
};

const DB = "tables-studio";
const STORE = "edits";
const KEY = "current";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("No IndexedDB")); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function loadEdit(): Promise<SavedEdit | null> {
  try {
    const v = (await run<SavedEdit | undefined>("readonly", (s) => s.get(KEY) as IDBRequest<SavedEdit | undefined>)) ?? null;
    // Older or partial records: only trust ones with a project and an asset list.
    return v && v.project && Array.isArray(v.project.clips) && Array.isArray(v.assets) ? v : null;
  } catch {
    return null;
  }
}

export async function saveEdit(edit: SavedEdit) {
  try { await run("readwrite", (s) => s.put(edit, KEY)); } catch { /* private mode or full: nothing to do */ }
}

export async function clearEdit() {
  try { await run("readwrite", (s) => s.delete(KEY)); } catch { /* ignore */ }
}
