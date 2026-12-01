import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { igAuthUrl, igLoginConfigured } from "@/lib/instagram-login";
import { getGroup } from "@/lib/groups";

/** Starts "Connect Instagram only" (Instagram Login, no Facebook Page) for one profile group. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  if (!igLoginConfigured()) return NextResponse.json({ error: "Instagram Login isn't set up yet." }, { status: 500 });
  const group = req.nextUrl.searchParams.get("group") ?? "";
  if (!(await getGroup(group))) return NextResponse.json({ error: "Unknown profile group" }, { status: 400 });
  const state = randomUUID();
  const res = NextResponse.redirect(igAuthUrl(state));
  res.cookies.set("ig_oauth", JSON.stringify({ state, group }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 900, path: "/" });
  return res;
}
