import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { driveAuthUrl, driveConfigured } from "@/lib/drive";

export async function GET() {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  if (!driveConfigured()) return NextResponse.json({ error: "Google OAuth client is not configured" }, { status: 500 });
  const state = randomUUID();
  const res = NextResponse.redirect(driveAuthUrl(state));
  res.cookies.set("drive_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" });
  return res;
}
