import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { speechConfigured, transcribeAudio } from "@/lib/speech";
import { checkAiAllowance } from "@/lib/gemini";

export const maxDuration = 300;

/** One piece of a meeting's sound (up to ~4 MB, a few minutes) → what was said, with times. */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to record meetings." }, { status: 403 });
  if (!speechConfigured()) return NextResponse.json({ error: "Speech-to-text isn't switched on yet: an admin needs to add the free Groq key." }, { status: 409 });
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  const offset = Number(form?.get("offset")), duration = Number(form?.get("duration"));
  if (!(audio instanceof Blob) || audio.size < 100 || audio.size > 4_300_000 || !(offset >= 0) || !(duration > 0 && duration <= 900))
    return NextResponse.json({ error: "That piece of audio was too big or not readable." }, { status: 400 });
  const limited = await checkAiAllowance(me!.id);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });
  try {
    const ext = audio.type.includes("mpeg") ? "mp3" : audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
    const lines = await transcribeAudio(audio, { name: `piece.${ext}`, duration, offset, purpose: "church leadership and team meetings for minutes", maxWords: 40 });
    return NextResponse.json({ lines });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
