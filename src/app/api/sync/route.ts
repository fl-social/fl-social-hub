import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getConnection, listConnections } from "@/lib/connections";
import { syncChannel } from "@/lib/channel-sync";

export const maxDuration = 60;

/** Admin: fetch one account's numbers now (?platform=tiktok or ?conn=<id>) and report how it went. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const q = req.nextUrl.searchParams;
  const conns = (await listConnections()).filter((c) => (q.get("conn") ? c.id === q.get("conn") : c.platform === q.get("platform")));
  const out = [];
  for (const c of conns) {
    const t0 = Date.now();
    await syncChannel(c);
    const after = await getConnection(c.id);
    out.push({ account: c.name, ms: Date.now() - t0, statsAt: after?.statsAt, error: after?.statsError ?? after?.error });
  }
  return NextResponse.json(out);
}
