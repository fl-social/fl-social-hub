import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { geminiConfigured, geminiGenerate } from "@/lib/gemini";

export const maxDuration = 300;

const Body = z.object({
  /** Base64 MP3, a few minutes of the video's sound. */
  audio: z.string().min(10).max(4_200_000),
  mimeType: z.string().default("audio/mpeg"),
  /** Where this piece starts in the full video, in seconds. */
  offset: z.number().min(0),
  duration: z.number().positive().max(900),
});

/** "1:15.5" or "75.5" → 75.5 */
function seconds(v: unknown): number {
  if (typeof v === "number") return v;
  const parts = String(v).trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.reduce((t, n) => t * 60 + n, 0);
}

/** Studio: writes out what's said in one piece of a video, with times, for captions and finding clips. */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!can.createPost(me)) return NextResponse.json({ error: "You don't have permission to use the Studio." }, { status: 403 });
  if (!geminiConfigured()) return NextResponse.json({ error: "The AI isn't switched on yet: an admin needs to add the free AI key." }, { status: 409 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That piece of audio was too big or not readable." }, { status: 400 });
  const { audio, mimeType, offset, duration } = parsed.data;

  const schema = {
    type: "OBJECT",
    properties: {
      lines: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            start: { type: "STRING", description: "When the phrase starts, as M:SS.s from the start of THIS audio" },
            end: { type: "STRING", description: "When the phrase ends, as M:SS.s" },
            text: { type: "STRING" },
          },
          required: ["start", "end", "text"],
        },
      },
    },
    required: ["lines"],
  };

  try {
    const raw = await geminiGenerate({
      system:
        "You transcribe church services and sermons for captions. Write exactly what is said, word for word, with normal punctuation. " +
        "Split speech into short phrases of at most 10 words, each with accurate start and end times measured from the start of this audio. " +
        "Keep scripture references and names as spoken. Leave out music, singing without clear words, and silence. " +
        "If a phrase is in a language other than English (for example Twi), write it as heard. Never invent words.",
      turns: [{ role: "user", text: `Transcribe this ${Math.round(duration)}-second recording.`, files: [{ mimeType, data: audio }] }],
      json: { schema },
      temperature: 0,
      fast: true,
      smart: true,
      timeoutMs: 100_000,
    });
    const data = JSON.parse(raw) as { lines?: { start: unknown; end: unknown; text: string }[] };
    const lines = (data.lines ?? [])
      .map((l) => ({ start: seconds(l.start), end: seconds(l.end), text: String(l.text ?? "").trim() }))
      .filter((l) => l.text && Number.isFinite(l.start) && Number.isFinite(l.end) && l.start <= duration + 2)
      .map((l) => {
        const start = Math.min(Math.max(0, l.start), duration);
        const end = Math.min(Math.max(start + 0.3, l.end), duration);
        return { start: +(offset + start).toFixed(2), end: +(offset + end).toFixed(2), text: l.text };
      })
      .sort((a, b) => a.start - b.start);
    return NextResponse.json({ lines });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
