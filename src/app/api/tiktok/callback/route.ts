import { NextResponse, after, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { tiktokAccountFromCode } from "@/lib/tiktok";
import { connectFailedMessage, linkToGroup, oauthDeniedMessage } from "@/lib/connections";
import { appUrl } from "@/lib/drive";
import { logActivity } from "@/lib/data";
import { getGroup } from "@/lib/groups";
import { nowIso } from "@/lib/db";
import { firstSync } from "@/lib/inbox-sync";

/** TikTok sends people back here; the signed-in account becomes the group's TikTok account. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const q = req.nextUrl.searchParams;
  let saved: { state?: string; group?: string } = {};
  try { saved = JSON.parse(req.cookies.get("tt_oauth")?.value ?? "{}"); } catch { /* ignore */ }
  const back = (msg: string) => {
    const res = NextResponse.redirect(`${appUrl()}/groups?${msg}`);
    res.cookies.delete("tt_oauth");
    return res;
  };
  if (q.get("error")) return back("tt=" + encodeURIComponent(oauthDeniedMessage("TikTok", q.get("error"))));
  if (!q.get("code") || !saved.state || q.get("state") !== saved.state || !saved.group) return back("tt=" + encodeURIComponent("The connection request expired. Please try again."));
  try {
    const a = await tiktokAccountFromCode(q.get("code")!);
    const handle = a.username ? `@${a.username}` : undefined;
    await linkToGroup({
      id: `tiktok:${a.externalId}`, platform: "tiktok", externalId: a.externalId,
      name: handle ?? a.name ?? "TikTok account", handle, url: a.username ? `https://www.tiktok.com/@${a.username}` : undefined, picture: a.picture,
      token: a.token, refreshToken: a.refreshToken, expiresAt: a.expiresAt, refreshExpiresAt: a.refreshExpiresAt, connectedBy: m!.id, connectedAt: nowIso(),
    }, saved.group);
    await logActivity(m!.id, "connected TikTok for", (await getGroup(saved.group))?.name, handle);
    after(firstSync);
    return back("tt=connected");
  } catch (e) {
    return back("tt=" + encodeURIComponent(connectFailedMessage("TikTok", e)));
  }
}
