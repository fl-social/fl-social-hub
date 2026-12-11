import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { speechConfigured, transcribeAudio } from "@/lib/speech";
import { checkAiAllowance } from "@/lib/gemini";

export const maxDuration = 300;

const Body = z.object({
  /** Base64 MP3, a few minutes of the video's sound. */
  audio: z.string().min(10).max(4_200_000),
  mimeType: z.string().default("audio/mpeg"),
  /** Where this piece starts in the full video, in seconds. */
  offset: z.number().min(0),
  duration: z.number().positive().max(900),
});

/** Studio: writes out what's said in one piece of a video, with times, for captions and finding clips. */
export async function POST(req: NextRequest) {
  const deadline = Date.now() + 270_000;
  const me = await currentMember();
  if (!can.createPost(me)) return NextResponse.json({ error: "You don't have permission to use the Studio." }, { status: 403 });
  if (!speechConfigured()) return NextResponse.json({ error: "The AI isn't switched on yet: an admin needs to add the free AI key." }, { status: 409 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That piece of audio was too big or not readable." }, { status: 400 });
  const limited = await checkAiAllowance(me!.id);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });
  const { audio, mimeType, offset, duration } = parsed.data;
  try {
    const blob = new Blob([Buffer.from(audio, "base64")], { type: mimeType });
    const lines = await transcribeAudio(blob, { name: "piece.mp3", duration, offset, purpose: "church services and sermons for captions", deadline });
    return NextResponse.json({ lines });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
