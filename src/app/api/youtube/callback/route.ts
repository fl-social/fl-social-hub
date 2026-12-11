import { NextResponse, after, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { youtubeAccountFromCode } from "@/lib/youtube";
import { connectFailedMessage, linkToGroup, oauthDeniedMessage } from "@/lib/connections";
import { appUrl } from "@/lib/drive";
import { logActivity } from "@/lib/data";
import { getGroup } from "@/lib/groups";
import { nowIso } from "@/lib/db";
import { firstSync } from "@/lib/inbox-sync";

/** Google sends people back here; the chosen channel becomes the group's YouTube channel. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const q = req.nextUrl.searchParams;
  let saved: { state?: string; group?: string } = {};
  try { saved = JSON.parse(req.cookies.get("yt_oauth")?.value ?? "{}"); } catch { /* ignore */ }
  const back = (msg: string) => {
    const res = NextResponse.redirect(`${appUrl()}/groups?${msg}`);
    res.cookies.delete("yt_oauth");
    return res;
  };
  if (q.get("error")) return back("yt=" + encodeURIComponent(oauthDeniedMessage("YouTube", q.get("error"))));
  if (!q.get("code") || !saved.state || q.get("state") !== saved.state || !saved.group) return back("yt=" + encodeURIComponent("The connection request expired. Please try again."));
  try {
    const a = await youtubeAccountFromCode(q.get("code")!);
    await linkToGroup({
      id: `youtube:${a.externalId}`, platform: "youtube", externalId: a.externalId, name: a.name, handle: a.handle,
      url: a.handle ? `https://www.youtube.com/${a.handle}` : `https://www.youtube.com/channel/${a.externalId}`, picture: a.picture,
      token: a.token, refreshToken: a.refreshToken, expiresAt: a.expiresAt, connectedBy: m!.id, connectedAt: nowIso(),
    }, saved.group);
    await logActivity(m!.id, "connected YouTube for", (await getGroup(saved.group))?.name, a.name);
    after(firstSync);
    return back("yt=connected");
  } catch (e) {
    return back("yt=" + encodeURIComponent(connectFailedMessage("YouTube", e)));
  }
}
