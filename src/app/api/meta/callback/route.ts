import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { metaAccountsFromCode } from "@/lib/meta";
import { appUrl } from "@/lib/drive";
import { putSetting } from "@/lib/data";

/** Facebook sends people back here; the accounts found are kept briefly so an admin can pick which belong to the group. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const q = req.nextUrl.searchParams;
  let saved: { state?: string; group?: string } = {};
  try { saved = JSON.parse(req.cookies.get("meta_oauth")?.value ?? "{}"); } catch { /* ignore */ }
  const back = (params: string) => {
    const res = NextResponse.redirect(`${appUrl()}/groups?${params}`);
    res.cookies.delete("meta_oauth");
    return res;
  };
  if (q.get("error")) return back(`meta=${encodeURIComponent(q.get("error_description") ?? "Facebook sign-in was cancelled.")}`);
  if (!q.get("code") || !saved.state || q.get("state") !== saved.state || !saved.group) return back("meta=" + encodeURIComponent("The connection request expired. Please try again."));
  try {
    const accounts = await metaAccountsFromCode(q.get("code")!);
    if (!accounts.length) return back("meta=" + encodeURIComponent("Facebook didn't share any Pages. Sign in again and tick the Pages (and Instagram accounts) to share."));
    await putSetting(`meta-pending-${m!.id}`, { group: saved.group, accounts, expires: Date.now() + 30 * 60_000 });
    return back(`pick=meta&group=${saved.group}`);
  } catch (e) {
    return back("meta=" + encodeURIComponent((e as Error).message));
  }
}
