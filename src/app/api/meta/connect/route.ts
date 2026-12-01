import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { metaAuthUrl, metaConfigured } from "@/lib/meta";
import { getGroup } from "@/lib/groups";

/** Starts "Connect Facebook & Instagram" for one profile group. */
export async function GET(req: NextRequest) {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  if (!metaConfigured()) return NextResponse.json({ error: "The Meta app keys haven't been added yet." }, { status: 500 });
  const group = req.nextUrl.searchParams.get("group") ?? "";
  if (!(await getGroup(group))) return NextResponse.json({ error: "Unknown profile group" }, { status: 400 });
  const state = randomUUID();
  const res = NextResponse.redirect(metaAuthUrl(state));
  res.cookies.set("meta_oauth", JSON.stringify({ state, group }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 900, path: "/" });
  return res;
}
