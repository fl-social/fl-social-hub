import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { appUrl } from "@/lib/drive";
import { connectMailer } from "@/lib/mailer";
import { logActivity } from "@/lib/data";

export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const { searchParams } = req.nextUrl;
  const back = (msg: string) => NextResponse.redirect(`${appUrl()}/settings?mailer=${encodeURIComponent(msg)}`);
  const state = searchParams.get("state");
  const code = searchParams.get("code");
  if (!code || !state || state !== req.cookies.get("mailer_oauth_state")?.value) return back("error: the connection request expired, please try again");
  try {
    const email = await connectMailer(code, m!.id);
    await logActivity(m!.id, "connected notification email", email);
    const res = back("connected");
    res.cookies.delete("mailer_oauth_state");
    return res;
  } catch (e) {
    return back(`error: ${(e as Error).message}`);
  }
}
