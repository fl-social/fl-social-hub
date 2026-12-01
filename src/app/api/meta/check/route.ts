import { NextResponse } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listConnections, saveConnection } from "@/lib/connections";

const V = process.env.META_GRAPH_VERSION ?? "v23.0";

/** Admin-only health check of every Meta connection. Reads only; never posts. */
export async function GET() {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const out = [];
  for (const c of (await listConnections()).filter((c) => c.platform === "facebook" || c.platform === "instagram")) {
    const path = c.platform === "facebook"
      ? `${c.externalId}?fields=name,tasks`
      : `${c.externalId}/content_publishing_limit?fields=quota_usage,config`;
    const res = await fetch(`https://graph.facebook.com/${V}/${path}&access_token=${encodeURIComponent(c.token)}`);
    const data = await res.json().catch(() => ({}));
    const error = data.error?.message as string | undefined;
    if ((error ?? undefined) !== c.error) await saveConnection({ ...c, error });
    out.push({ platform: c.platform, name: c.name, ok: !error, error, detail: error ? undefined : c.platform === "facebook" ? { canPost: (data.tasks ?? []).includes("CREATE_CONTENT"), tasks: data.tasks } : data.data?.[0] });
  }
  return NextResponse.json(out);
}
