import { NextResponse } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import type { Collection } from "@/lib/db";

export const maxDuration = 300;

/** Collections copied to Turso ("metrics" held the old per-day stats and is no longer used). */
const COLLECTIONS: Collection[] = ["members", "posts", "media", "activity", "settings", "campaigns", "planItems", "groups", "events", "notifications", "inbox", "connections", "channels"];

/**
 * Admin, one-off: copies every document from Firestore into Turso (overwriting same ids), then reports
 * counts on both sides. Safe to run again. Firestore is left untouched as a backup.
 */
export async function GET(req: Request) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  if (!process.env.TURSO_DATABASE_URL) return NextResponse.json({ error: "TURSO_DATABASE_URL isn't set" }, { status: 500 });
  // ?test=1: only check that Turso can be reached (reads nothing from Firestore).
  if (new URL(req.url).searchParams.get("test")) {
    const { TursoStore } = await import("@/lib/db/turso");
    try {
      return NextResponse.json({ ok: true, inTurso: await new TursoStore().count() });
    } catch (e) {
      return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
    }
  }
  const { FirestoreStore } = await import("@/lib/db/firestore");
  const { TursoStore } = await import("@/lib/db/turso");
  const from = new FirestoreStore();
  const to = new TursoStore();
  // ?catchup=1: only add records Turso doesn't have yet (never overwrites newer data after the switch).
  const onlyMissing = !!new URL(req.url).searchParams.get("catchup");
  const copied: Record<string, number> = {};
  for (const col of COLLECTIONS) {
    const docs = await from.listWithIds(col);
    await to.putMany(docs.map((d) => ({ col, id: d.id, data: d.data })), onlyMissing);
    copied[col] = docs.length;
  }
  return NextResponse.json({ copied, inTurso: await to.count() });
}
