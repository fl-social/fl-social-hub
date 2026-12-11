import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { driveSettings, mediaUploadProblem, startResumableUpload } from "@/lib/drive";

const Body = z.object({ name: z.string().min(1).max(300), mimeType: z.string().max(200), size: z.number().int().positive() });

const localUploadsAllowed = () => process.env.NODE_ENV === "development";

export async function POST(req: NextRequest) {
  const m = await currentMember();
  if (!can.uploadMedia(m)) return NextResponse.json({ error: "You don't have permission to upload." }, { status: 403 });
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid upload request" }, { status: 400 });
  const problem = mediaUploadProblem(parsed.data.mimeType, parsed.data.size);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const drive = await driveSettings();
  if (!drive.refreshToken) {
    if (localUploadsAllowed()) return NextResponse.json({ mode: "local" });
    return NextResponse.json({ error: "Google Drive isn't connected yet. Ask an admin to connect it in Settings." }, { status: 409 });
  }
  const origin = req.headers.get("origin") ?? req.nextUrl.origin;
  try {
    const { uploadUrl } = await startResumableUpload({ ...parsed.data, origin });
    return NextResponse.json({ mode: "drive", uploadUrl });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
