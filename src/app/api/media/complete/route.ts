import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { driveFileMeta, mediaUploadProblem, meetingRecordingsFolder } from "@/lib/drive";
import { logActivity, saveMedia } from "@/lib/data";
import { newId, nowIso } from "@/lib/db";
import type { MediaItem } from "@/lib/types";

const Body = z.object({
  driveFileId: z.string().min(5).max(200).regex(/^[\w-]+$/),
  /** Read by the browser from the video itself, since Drive often hasn't worked it out yet. */
  durationMs: z.number().int().positive().max(24 * 3600 * 1000).optional(),
});

export async function POST(req: NextRequest) {
  const m = await currentMember();
  if (!can.uploadMedia(m)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const f = await driveFileMeta(parsed.data.driveFileId);
    // Meeting recordings live in their own folder and aren't media library items.
    if ((f.parents ?? []).includes(await meetingRecordingsFolder())) return NextResponse.json({ error: "That file can't be added to the library." }, { status: 400 });
    const problem = mediaUploadProblem(String(f.mimeType ?? ""), Number(f.size ?? 0));
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    const item: MediaItem = {
      id: newId(),
      name: f.name,
      mimeType: f.mimeType,
      size: Number(f.size ?? 0),
      storage: "drive",
      driveFileId: f.id,
      driveFolderId: f.parents?.[0],
      width: f.videoMediaMetadata?.width ?? f.imageMediaMetadata?.width,
      height: f.videoMediaMetadata?.height ?? f.imageMediaMetadata?.height,
      durationMs: f.videoMediaMetadata?.durationMillis ? Number(f.videoMediaMetadata.durationMillis) : String(f.mimeType).startsWith("video/") ? parsed.data.durationMs : undefined,
      uploadedBy: m!.id,
      createdAt: nowIso(),
    };
    await saveMedia(item);
    await logActivity(m!.id, "uploaded media", item.name);
    return NextResponse.json(item);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
