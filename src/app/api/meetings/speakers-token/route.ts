import { NextResponse } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { deepgramConfigured, deepgramToken } from "@/lib/deepgram";

/** A five-minute Deepgram token so the browser can send a meeting recording to be split by speaker. */
export async function POST() {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to record meetings." }, { status: 403 });
  if (!deepgramConfigured()) return NextResponse.json({ error: "Telling speakers apart isn't switched on." }, { status: 409 });
  try {
    return NextResponse.json({ token: await deepgramToken() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
