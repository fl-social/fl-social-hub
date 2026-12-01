import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { checkMetaConnections, graph } from "@/lib/meta";
import { listConnections } from "@/lib/connections";

/** Admin-only health check of every Meta connection. Reads only; never posts. ?detail=1 adds webhook/inbox diagnostics (no message content). */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const health = await checkMetaConnections();
  if (!req.nextUrl.searchParams.get("detail")) return NextResponse.json(health);
  const detail = [];
  for (const c of (await listConnections()).filter((c) => c.platform === "facebook")) {
    const sub = await graph<{ data: { id: string; name?: string; subscribed_fields?: string[] }[] }>(`${c.externalId}/subscribed_apps`, { access_token: c.token }).catch((e) => ({ error: (e as Error).message }));
    const convos = await graph<{ data: { id: string; updated_time?: string }[] }>(`${c.externalId}/conversations`, { access_token: c.token, platform: "messenger", limit: "3", fields: "updated_time" }).catch((e) => ({ error: (e as Error).message }));
    detail.push({ page: c.name, subscribedApps: sub, newestConversations: "data" in convos ? convos.data.map((x) => x.updated_time) : convos, hooksAt: c.hooksAt, hooksError: c.hooksError });
  }
  for (const c of (await listConnections()).filter((c) => c.platform === "instagram")) {
    const parent = c.parentId
      ? await graph<{ id: string; name?: string; instagram_business_account?: { id: string } }>(c.parentId, { access_token: c.token, fields: "id,name,instagram_business_account" }).catch((e) => ({ error: (e as Error).message }))
      : null;
    const me = await graph<{ id: string; name?: string }>("me", { access_token: c.token, fields: "id,name" }).catch((e) => ({ error: (e as Error).message }));
    const convos = c.via === "instagram" ? "instagram login"
      : c.parentId ? await graph<{ data: unknown[] }>(`${c.parentId}/conversations`, { access_token: c.token, platform: "instagram", limit: "1", fields: "id" }).then((r) => `ok (${r.data.length})`).catch((e) => (e as Error).message) : "no parent page";
    detail.push({ instagram: c.name, via: c.via ?? "facebook", parentId: c.parentId, parent, tokenIs: me, convos, syncError: c.syncError });
  }
  return NextResponse.json({ health, detail });
}
