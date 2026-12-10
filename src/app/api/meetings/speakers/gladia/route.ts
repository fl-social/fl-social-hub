import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { driveDelete, driveFileMeta, driveFileStream } from "@/lib/drive";
import { gladiaResult, gladiaStart, noteGladiaFailure } from "@/lib/gladia";

export const maxDuration = 300;

const Start = z.object({ fileId: z.string().regex(/^[\w-]{10,200}$/) });

/** Passes a recording the browser put in Drive on to Gladia, then deletes it from Drive. */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to record meetings." }, { status: 403 });
  const parsed = Start.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Missing recording." }, { status: 400 });
  const { fileId } = parsed.data;
  try {
    const meta = await driveFileMeta(fileId);
    // Only the temporary recordings this feature makes.
    if (!String(meta.name).startsWith("Meeting recording (temporary")) return NextResponse.json({ error: "That isn't a meeting recording." }, { status: 400 });
    const file = await driveFileStream(fileId);
    if (!file.ok) throw new Error(`Drive download failed (${file.status})`);
    const audio = await file.blob();
    const job = await gladiaStart(new Blob([audio], { type: meta.mimeType }), meta.name);
    return NextResponse.json({ job });
  } catch (e) {
    await noteGladiaFailure(e);
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  } finally {
    await driveDelete(fileId).catch((e) => console.error("[speakers] couldn't delete temporary recording", fileId, e));
  }
}

/** The job's progress; when done, the lines by speaker. */
export async function GET(req: NextRequest) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to record meetings." }, { status: 403 });
  const job = req.nextUrl.searchParams.get("job") ?? "";
  if (!/^[\w-]{6,100}$/.test(job)) return NextResponse.json({ error: "Missing job." }, { status: 400 });
  try {
    return NextResponse.json(await gladiaResult(job));
  } catch (e) {
    await noteGladiaFailure(e);
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
