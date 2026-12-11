import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { checkAiAllowance, geminiConfigured, geminiGenerate } from "@/lib/gemini";
import { parseAiJson } from "@/lib/safe-json";
import { PLATFORMS } from "@/lib/platforms";
import { assistantName } from "@/lib/assistant";

export const maxDuration = 60;

const Body = z.object({
  title: z.string().max(200).default(""),
  draft: z.string().max(5000).default(""),
  instructions: z.string().max(1000).default(""),
  platforms: z.array(z.string()).max(10).default([]),
});

/** The assistant writes (or improves) a caption, plus per-platform versions where length or style differ. */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!can.createPost(me)) return NextResponse.json({ error: "You don't have permission to write posts." }, { status: 403 });
  const name = await assistantName();
  if (!geminiConfigured()) return NextResponse.json({ error: `${name} isn't switched on yet: an admin needs to add the free AI key.` }, { status: 409 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { title, draft, instructions, platforms } = parsed.data;
  if (!title.trim() && !draft.trim()) return NextResponse.json({ error: `Give the post a title or a rough caption first, so ${name} knows what it's about.` }, { status: 400 });
  const targets = PLATFORMS.filter((p) => platforms.includes(p.id));
  const limited = await checkAiAllowance(me!.id);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  const schema = {
    type: "OBJECT",
    properties: {
      caption: { type: "STRING", description: "Main caption that works across the chosen platforms" },
      perPlatform: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: { platform: { type: "STRING", enum: PLATFORMS.map((p) => p.id) }, caption: { type: "STRING" } },
          required: ["platform", "caption"],
        },
      },
    },
    required: ["caption"],
  };

  try {
    const text = await geminiGenerate({
      smart: true,
      system: `You are ${name}, the caption writer for First Love Church's media team. Write warm, faith-filled, engaging social captions that stay faithful to the message given. Use a strong first line, a clear call to action where it fits, and a few relevant hashtags. Emojis are welcome but don't overdo them.`,
      turns: [{
        role: "user",
        text: `Post title: ${title || "(none)"}
Rough caption / notes: ${draft || "(none)"}
Extra instructions: ${instructions || "(none)"}
Platforms: ${targets.map((p) => `${p.name} (max ${p.captionLimit} chars)`).join(", ") || "general"}

Write the main caption. Only add a perPlatform entry for a platform when it genuinely needs a different version (e.g. too long, or a very different style such as YouTube descriptions or Pinterest). Every caption must fit within its platform's limit.`,
      }],
      json: { schema },
      temperature: 0.8,
    });
    const out = parseAiJson<{ caption?: string; perPlatform?: { platform: string; caption: string }[] }>(text, `${name}'s reply couldn't be read. Please try again.`);
    if (!out.caption) throw new Error(`${name} didn't write a caption that time. Please try again.`);
    const perPlatform = Object.fromEntries(
      (out.perPlatform ?? [])
        .filter((p) => p && typeof p.caption === "string" && targets.some((t) => t.id === p.platform))
        .map((p) => [p.platform, p.caption.slice(0, PLATFORMS.find((x) => x.id === p.platform)!.captionLimit)]),
    );
    return NextResponse.json({ caption: out.caption, perPlatform });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
