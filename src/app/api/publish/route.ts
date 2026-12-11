import { NextResponse, type NextRequest } from "next/server";
import { publishDue } from "@/lib/publisher";
import { safeEqual } from "@/lib/secret-compare";

// Video uploads are slow; publishDue stops starting new sends after ~200 s so it ends inside this.
export const maxDuration = 300;

/**
 * Publishes approved posts whose time has come. For an outside scheduler (e.g. a free cron service),
 * which sends the secret as "Authorization: Bearer <CRON_SECRET>" (never in the address, where it'd be logged).
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization"), `Bearer ${secret}`)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ ok: true, published: await publishDue() });
}
