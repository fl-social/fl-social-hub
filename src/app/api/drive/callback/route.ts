import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { appUrl, driveSettings, exchangeDriveCode, saveDriveSettings } from "@/lib/drive";
import { logActivity } from "@/lib/data";
import { nowIso } from "@/lib/db";

export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const { searchParams } = req.nextUrl;
  const state = searchParams.get("state");
  const code = searchParams.get("code");
  const back = (msg: string) => NextResponse.redirect(`${appUrl()}/settings?drive=${encodeURIComponent(msg)}`);
  if (searchParams.get("error")) return back(/denied/i.test(searchParams.get("error")!) ? "error: Google sign-in was cancelled" : "error: Google sign-in didn't work, please try again");
  if (!code || !state || state !== req.cookies.get("drive_oauth_state")?.value) return back("error: the connection request expired, please try again");
  try {
    const { refreshToken, email } = await exchangeDriveCode(code);
    const prev = await driveSettings();
    // A different account means a different Drive: forget the old root folder.
    const sameAccount = prev.connectedEmail === email;
    await saveDriveSettings({
      refreshToken,
      connectedEmail: email,
      rootFolderId: sameAccount ? prev.rootFolderId : undefined,
      connectedAt: nowIso(),
      connectedBy: m!.id,
    });
    await logActivity(m!.id, "connected Google Drive", email);
    const res = back("connected");
    res.cookies.delete("drive_oauth_state");
    return res;
  } catch (e) {
    console.error("[drive] connect failed", e);
    return back(/refresh token/i.test((e as Error).message)
      ? "error: Google didn't give lasting access. Remove the app at myaccount.google.com/permissions and connect again"
      : "error: Google Drive couldn't be connected. Please try again");
  }
}
