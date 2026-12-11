import { NextResponse, after, type NextRequest } from "next/server";
import { firstSync } from "@/lib/inbox-sync";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { igAccountFromCode } from "@/lib/instagram-login";
import { connectFailedMessage, linkToGroup, oauthDeniedMessage } from "@/lib/connections";
import { appUrl } from "@/lib/drive";
import { logActivity } from "@/lib/data";
import { getGroup } from "@/lib/groups";
import { nowIso } from "@/lib/db";

/** Instagram sends people back here; the signed-in account becomes the group's Instagram account. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const q = req.nextUrl.searchParams;
  let saved: { state?: string; group?: string } = {};
  try { saved = JSON.parse(req.cookies.get("ig_oauth")?.value ?? "{}"); } catch { /* ignore */ }
  const back = (msg: string) => {
    const res = NextResponse.redirect(`${appUrl()}/groups?${msg}`);
    res.cookies.delete("ig_oauth");
    return res;
  };
  if (q.get("error")) return back("ig=" + encodeURIComponent(oauthDeniedMessage("Instagram", q.get("error"))));
  if (!q.get("code") || !saved.state || q.get("state") !== saved.state || !saved.group) return back("ig=" + encodeURIComponent("The connection request expired. Please try again."));
  try {
    const a = await igAccountFromCode(q.get("code")!);
    await linkToGroup({
      id: `instagram:${a.externalId}`, platform: "instagram", externalId: a.externalId, via: "instagram",
      name: `@${a.username}`, handle: `@${a.username}`, url: `https://instagram.com/${a.username}`, picture: a.picture,
      token: a.token, expiresAt: a.expiresAt, connectedBy: m!.id, connectedAt: nowIso(),
    }, saved.group);
    await logActivity(m!.id, "connected Instagram (no Facebook Page) for", (await getGroup(saved.group))?.name, `@${a.username}`);
    after(firstSync);
    return back("ig=connected");
  } catch (e) {
    return back("ig=" + encodeURIComponent(connectFailedMessage("Instagram", e)));
  }
}
