import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { youtubeAuthUrl, youtubeConfigured } from "@/lib/youtube";
import { getGroup } from "@/lib/groups";

/** Starts "Connect YouTube" for one profile group. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  if (!youtubeConfigured()) return NextResponse.json({ error: "YouTube isn't set up yet." }, { status: 500 });
  const group = req.nextUrl.searchParams.get("group") ?? "";
  if (!(await getGroup(group))) return NextResponse.json({ error: "Unknown profile group" }, { status: 400 });
  const state = randomUUID();
  const res = NextResponse.redirect(youtubeAuthUrl(state));
  res.cookies.set("yt_oauth", JSON.stringify({ state, group }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 900, path: "/" });
  return res;
}
