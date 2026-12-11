import { NextResponse, type NextRequest } from "next/server";
import fs from "fs";
import path from "path";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { logActivity, saveMedia } from "@/lib/data";
import { mediaUploadProblem } from "@/lib/drive";
import { newId, nowIso } from "@/lib/db";
import type { MediaItem } from "@/lib/types";

/** Development-only fallback when Google Drive isn't connected yet. */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV !== "development") return NextResponse.json({ error: "Not available" }, { status: 404 });
  const m = await currentMember();
  if (!can.uploadMedia(m)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const form = await req.formData();
  const file = form.get("file");
  const durationMs = Math.round(Number(form.get("durationMs")));
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  const problem = mediaUploadProblem(file.type, file.size);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const id = newId();
  const dir = path.join(process.cwd(), ".data", "uploads");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, id), Buffer.from(await file.arrayBuffer()));
  const item: MediaItem = {
    id, name: file.name, mimeType: file.type || "application/octet-stream", size: file.size,
    durationMs: file.type.startsWith("video/") && durationMs > 0 ? durationMs : undefined,
    storage: "local", uploadedBy: m!.id, createdAt: nowIso(),
  };
  await saveMedia(item);
  await logActivity(m!.id, "uploaded media", item.name);
  return NextResponse.json(item);
}
