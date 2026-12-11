import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { speechConfigured, writeJson } from "@/lib/speech";
import { checkAiAllowance } from "@/lib/gemini";

export const maxDuration = 300;

const Body = z.object({
  lines: z.array(z.object({ start: z.number(), end: z.number(), text: z.string().max(400) })).min(1).max(6000),
  duration: z.number().positive(),
  count: z.number().int().min(1).max(12).default(6),
  length: z.enum(["short", "medium", "long"]).default("medium"),
  focus: z.string().max(300).default(""),
});

const LENGTHS = { short: [15, 30], medium: [30, 60], long: [60, 90] } as const;

/** Studio: reads a sermon/service transcript and picks the moments most worth sharing as short clips. */
export async function POST(req: NextRequest) {
  const deadline = Date.now() + 270_000;
  const me = await currentMember();
  if (!can.createPost(me)) return NextResponse.json({ error: "You don't have permission to use the Studio." }, { status: 403 });
  if (!speechConfigured()) return NextResponse.json({ error: "The AI isn't switched on yet: an admin needs to add the free AI key." }, { status: 409 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const limited = await checkAiAllowance(me!.id);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });
  const { lines, duration, count, length, focus } = parsed.data;
  const [min, max] = LENGTHS[length];

  const transcript = lines.map((l) => `[${l.start.toFixed(1)}-${l.end.toFixed(1)}] ${l.text}`).join("\n");
  const schema = {
    type: "OBJECT",
    properties: {
      clips: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            start: { type: "NUMBER", description: "Seconds; the start time of the first transcript line in the clip" },
            end: { type: "NUMBER", description: "Seconds; the end time of the last transcript line in the clip" },
            title: { type: "STRING", description: "Short internal name for the clip, max 8 words" },
            hook: { type: "STRING", description: "Punchy on-screen title for the first seconds, max 8 words, taken from or true to what's said" },
            caption: { type: "STRING", description: "Ready-to-post social caption, 1-3 sentences, then 2-4 relevant hashtags" },
            why: { type: "STRING", description: "One sentence on why this moment works as a clip" },
            score: { type: "INTEGER", description: "1-10, how likely it is to do well" },
          },
          required: ["start", "end", "title", "hook", "caption", "why", "score"],
        },
      },
    },
    required: ["clips"],
  };

  try {
    const data = await writeJson<{ clips?: { start: number; end: number; title: string; hook: string; caption: string; why: string; score: number }[] }>({
      system:
        "You are the social media video editor for First Love Church. From a timed transcript of a service or sermon, pick the moments that will work best as short vertical clips (Reels, TikTok, Shorts). " +
        "A good clip stands on its own without context, starts with a strong first sentence (a hook, a bold statement, a question or a striking scripture), carries one clear idea, and ends on a complete thought. " +
        "Prefer powerful teaching points, memorable lines, testimonies, scripture explained simply, humour that lands, and calls to action. Avoid announcements, offering appeals, songs and moments that depend on visuals. " +
        "Clips must not overlap. Start and end exactly on transcript line boundaries, using the times shown in the brackets. " +
        "Hooks and captions must be faithful to what is actually said: never put words in the preacher's mouth. Write in a warm, faith-filled voice.",
      prompt:
          `The video is ${Math.round(duration / 60)} minutes long. Pick up to ${count} clips, each between ${min} and ${max} seconds long, best first.` +
          (focus.trim() ? `\nThe team especially wants: ${focus.trim()}` : "") +
          `\n\nTranscript (times in seconds):\n${transcript}`,
      schema,
      schemaHint: '{"clips":[{"start":number seconds,"end":number seconds,"title":"max 8 words","hook":"on-screen title, max 8 words","caption":"1-3 sentences then 2-4 hashtags","why":"one sentence","score":1-10}]}',
      temperature: 0.4,
      deadline,
    });
    const clips = (data.clips ?? [])
      .filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end - c.start >= 5)
      .map((c) => ({ ...c, start: Math.max(0, c.start), end: Math.min(duration, c.end), score: Math.max(1, Math.min(10, Math.round(c.score || 5))) }))
      .sort((a, b) => b.score - a.score);
    return NextResponse.json({ clips });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
