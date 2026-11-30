import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { mailerAuthUrl } from "@/lib/mailer";

export async function GET() {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const state = randomUUID();
  const res = NextResponse.redirect(mailerAuthUrl(state));
  res.cookies.set("mailer_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" });
  return res;
}
