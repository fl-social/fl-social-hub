import { NextResponse, type NextRequest } from "next/server";
import { publishDue } from "@/lib/publisher";

export const maxDuration = 60;

/** Publishes approved posts whose time has come. For an outside scheduler (e.g. a free cron service). */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? `Bearer ${req.nextUrl.searchParams.get("key") ?? ""}`;
  if (!secret || given !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ ok: true, published: await publishDue() });
}
