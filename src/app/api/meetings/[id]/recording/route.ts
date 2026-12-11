import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getMeeting, saveMeeting } from "@/lib/data";
import { nowIso } from "@/lib/db";
import { driveDelete, driveFileMeta, driveFileStream, driveSettings, meetingRecordingsFolder, protectFileHeaders, recordingUploadProblem, startResumableUpload } from "@/lib/drive";
import { canEditMeeting, canSeeMeeting } from "@/lib/meetings/access";

const Start = z.object({ size: z.number().int().positive().max(2_000_000_000), type: z.string().max(100) });
const Done = z.object({ fileId: z.string().regex(/^[\w-]{10,200}$/) });

/** Plays the recording (with Range, so the player can jump about). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const m = await getMeeting((await params).id);
  if (!m?.recording || !(await canSeeMeeting(me, m))) return NextResponse.json({ error: "No recording." }, { status: 404 });
  try {
    const upstream = await driveFileStream(m.recording.fileId, req.headers.get("range"));
    if (!upstream.ok) return NextResponse.json({ error: "The recording couldn't be read from Drive." }, { status: 404 });
    const headers = new Headers();
    for (const h of ["content-type", "content-length", "content-range", "accept-ranges"]) {
      const v = upstream.headers.get(h);
      if (v) headers.set(h, v);
    }
    headers.set("Content-Type", m.recording.mimeType);
    if (req.nextUrl.searchParams.get("download")) {
      const ext = m.recording.mimeType.includes("mpeg") ? "mp3" : "webm";
      headers.set("Content-Disposition", `attachment; filename="${m.title.replace(/[^\w .-]+/g, "").slice(0, 80) || "meeting"}.${ext}"`);
    }
    headers.set("Cache-Control", "private, max-age=3600");
    protectFileHeaders(headers, m.recording.mimeType, `${m.title}.webm`);
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

/** Starts the upload: the browser sends the recording straight to the church Drive. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const m = await getMeeting((await params).id);
  if (!m || !(await canSeeMeeting(me, m))) return NextResponse.json({ error: "That meeting no longer exists." }, { status: 404 });
  if (!(await canEditMeeting(me, m))) return NextResponse.json({ error: "Only the person who recorded it or a publisher can change its recording." }, { status: 403 });
  const parsed = Start.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That recording couldn't be read." }, { status: 400 });
  const problem = recordingUploadProblem(parsed.data.type, parsed.data.size);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  if (!(await driveSettings()).refreshToken) return NextResponse.json({ error: "Google Drive isn't connected, so recordings can't be kept. An admin can connect it in Settings." }, { status: 409 });
  const ext = parsed.data.type.includes("mpeg") ? "mp3" : "webm";
  const day = new Date(m.date).toISOString().slice(0, 10);
  try {
    const { uploadUrl } = await startResumableUpload({
      name: `${day} ${m.title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 120)} [${m.id}].${ext}`, mimeType: parsed.data.type, size: parsed.data.size,
      origin: req.headers.get("origin") ?? req.nextUrl.origin, folderId: await meetingRecordingsFolder(),
    });
    return NextResponse.json({ uploadUrl });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

/** The upload finished: the file is kept as this meeting's recording. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const m = await getMeeting((await params).id);
  if (!m || !(await canSeeMeeting(me, m))) return NextResponse.json({ error: "That meeting no longer exists." }, { status: 404 });
  if (!(await canEditMeeting(me, m))) return NextResponse.json({ error: "Only the person who recorded it or a publisher can change its recording." }, { status: 403 });
  const parsed = Done.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Missing recording." }, { status: 400 });
  try {
    const meta = await driveFileMeta(parsed.data.fileId);
    if (!String(meta.name).includes(`[${m.id}]`)) return NextResponse.json({ error: "That isn't this meeting's recording." }, { status: 400 });
    const old = m.recording?.fileId;
    await saveMeeting({ ...m, recording: { fileId: meta.id, mimeType: meta.mimeType, size: Number(meta.size) || 0 }, updatedAt: nowIso() });
    if (old && old !== meta.id) await driveDelete(old).catch((e) => console.warn("[meetings] old recording not deleted", old, e));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
