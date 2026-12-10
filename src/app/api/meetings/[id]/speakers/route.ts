import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getMeeting } from "@/lib/data";
import { gladiaResult, noteGladiaFailure } from "@/lib/gladia";
import { saveSplit, speakersConfigured, startSplit } from "@/lib/meetings/split";

export const maxDuration = 300;

async function load(params: Promise<{ id: string }>) {
  const me = await currentMember();
  if (!can.plan(me)) return { error: NextResponse.json({ error: "You don't have permission to edit meetings." }, { status: 403 }) };
  const m = await getMeeting((await params).id);
  if (!m) return { error: NextResponse.json({ error: "That meeting no longer exists." }, { status: 404 }) };
  return { m };
}

/** Starts telling the speakers apart from the saved recording: { job } to check on, or { lines } when done. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { m, error } = await load(params);
  if (error) return error;
  if (!speakersConfigured()) return NextResponse.json({ error: "Telling speakers apart isn't switched on." }, { status: 409 });
  try {
    return NextResponse.json(await startSplit(m!));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

/** Checks on a Gladia job; when it's done the transcript is replaced and { lines } come back. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { m, error } = await load(params);
  if (error) return error;
  const job = req.nextUrl.searchParams.get("job") ?? "";
  if (!/^[\w-]{6,100}$/.test(job)) return NextResponse.json({ error: "Missing job." }, { status: 400 });
  try {
    const r = await gladiaResult(job);
    if (r.status !== "done") return NextResponse.json({ working: true });
    if (r.lines.length) await saveSplit(m!, r.lines);
    return NextResponse.json({ lines: r.lines });
  } catch (e) {
    await noteGladiaFailure(e);
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
