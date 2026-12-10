import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { deepgramConfigured, deepgramToken } from "@/lib/deepgram";
import { gladiaConfigured, gladiaResting } from "@/lib/gladia";
import { driveSettings, startResumableUpload } from "@/lib/drive";

const Body = z.object({ size: z.number().int().positive().max(2_000_000_000), type: z.string().max(100), skipGladia: z.boolean().default(false) });

/**
 * Picks who tells the speakers apart. Gladia first (free hours every month): the browser uploads the
 * recording to the church Drive and Tables passes it on. Deepgram next (one-off free credit): the
 * browser sends it straight there with a five-minute token. The keys never leave the server.
 */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to record meetings." }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That recording couldn't be read." }, { status: 400 });
  const { size, type, skipGladia } = parsed.data;

  if (!skipGladia && gladiaConfigured() && !(await gladiaResting()) && (await driveSettings()).refreshToken) {
    try {
      const ext = type.includes("mpeg") ? "mp3" : type.includes("mp4") ? "m4a" : "webm";
      const { uploadUrl } = await startResumableUpload({ name: `Meeting recording (temporary, deleted after use).${ext}`, mimeType: type, size, origin: req.headers.get("origin") ?? req.nextUrl.origin });
      return NextResponse.json({ provider: "gladia", uploadUrl });
    } catch (e) {
      console.error("[speakers] drive", e);
    }
  }
  if (deepgramConfigured()) {
    try {
      return NextResponse.json({ provider: "deepgram", token: await deepgramToken() });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 502 });
    }
  }
  return NextResponse.json({ error: skipGladia ? "Gladia couldn't do it and Deepgram isn't set up." : "Telling speakers apart isn't switched on." }, { status: 409 });
}
