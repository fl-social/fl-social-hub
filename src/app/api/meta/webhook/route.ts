import { NextResponse, type NextRequest } from "next/server";
import { handleWebhook, signatureOk, verifyToken } from "@/lib/meta-webhooks";
import { safeEqual } from "@/lib/secret-compare";

export const maxDuration = 30;

/** Meta checks the address once with a challenge. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (q.get("hub.mode") === "subscribe" && safeEqual(q.get("hub.verify_token"), verifyToken())) return new NextResponse(q.get("hub.challenge") ?? "", { status: 200 });
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

/** New comments and DMs, signed by Meta. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!signatureOk(raw, req.headers.get("x-hub-signature-256"))) {
    console.warn("[meta-webhook] rejected: bad signature");
    return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  }
  try {
    const body = JSON.parse(raw);
    const added = await handleWebhook(body);
    // Delivery summary only (no message text) so problems can be traced in the logs.
    console.log(`[meta-webhook] ${body.object} entries=${body.entry?.length ?? 0} fields=${(body.entry ?? []).flatMap((e: { changes?: { field: string; value?: { item?: string; verb?: string } }[]; messaging?: unknown[] }) => [...(e.changes ?? []).map((c) => `${c.field}${c.value?.item ? `:${c.value.item}/${c.value.verb}` : ""}`), ...(e.messaging?.length ? ["messaging"] : [])]).join(",")} added=${added}`);
    return NextResponse.json({ ok: true, added });
  } catch (e) {
    console.error("[meta-webhook]", e);
    // Still 200 so Meta doesn't disable the webhook over one bad event.
    return NextResponse.json({ ok: false });
  }
}
