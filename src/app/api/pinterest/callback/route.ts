import { NextResponse, after, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { pinterestAccountFromCode } from "@/lib/pinterest";
import { connectFailedMessage, linkToGroup, oauthDeniedMessage } from "@/lib/connections";
import { appUrl } from "@/lib/drive";
import { logActivity } from "@/lib/data";
import { getGroup } from "@/lib/groups";
import { nowIso } from "@/lib/db";
import { firstSync } from "@/lib/inbox-sync";

/** Pinterest sends people back here; the signed-in account becomes the group's Pinterest account. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const q = req.nextUrl.searchParams;
  let saved: { state?: string; group?: string } = {};
  try { saved = JSON.parse(req.cookies.get("pin_oauth")?.value ?? "{}"); } catch { /* ignore */ }
  const back = (msg: string) => {
    const res = NextResponse.redirect(`${appUrl()}/groups?${msg}`);
    res.cookies.delete("pin_oauth");
    return res;
  };
  if (q.get("error")) return back("pin=" + encodeURIComponent(oauthDeniedMessage("Pinterest", q.get("error"))));
  if (!q.get("code") || !saved.state || q.get("state") !== saved.state || !saved.group) return back("pin=" + encodeURIComponent("The connection request expired. Please try again."));
  try {
    const a = await pinterestAccountFromCode(q.get("code")!);
    await linkToGroup({
      id: `pinterest:${a.externalId}`, platform: "pinterest", externalId: a.externalId, name: a.name, handle: `@${a.username}`,
      url: `https://www.pinterest.com/${a.username}/`, picture: a.picture,
      token: a.token, refreshToken: a.refreshToken, expiresAt: a.expiresAt, connectedBy: m!.id, connectedAt: nowIso(),
    }, saved.group);
    await logActivity(m!.id, "connected Pinterest for", (await getGroup(saved.group))?.name, a.name);
    after(firstSync);
    return back("pin=connected");
  } catch (e) {
    return back("pin=" + encodeURIComponent(connectFailedMessage("Pinterest", e)));
  }
}
