import { NextResponse } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { setupAppWebhooks, subscribeAccounts } from "@/lib/meta-webhooks";

/** Admin: point the Meta app's webhooks here and subscribe every connected account. */
export async function GET() {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  return NextResponse.json({ app: await setupAppWebhooks(), accounts: await subscribeAccounts(true) });
}
