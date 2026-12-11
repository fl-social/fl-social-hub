import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import mammoth from "mammoth";
import { currentMember } from "@/lib/session";
import { checkAiAllowance, geminiConfigured, geminiGenerate, type Turn } from "@/lib/gemini";
import { teamSnapshot, ZAZA_SYSTEM } from "@/lib/zaza";
import { assistantName } from "@/lib/assistant";
import { analyticsBrief, analyticsFor, channelAnalytics } from "@/lib/analytics";

export const maxDuration = 60;

/** Vercel caps request bodies at ~4.5 MB, so attachments are limited to ~3 MB of base64 in total. */
const MAX_B64 = 4_000_000;
const INLINE = /^(image\/(png|jpeg|webp|heic|heif)|application\/pdf|audio\/(wav|x-wav|mp3|mpeg|aac|ogg|flac|mp4|webm))$/;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TEXTISH = /^(text\/(plain|csv|markdown|md)|application\/json)$/;

const Attachment = z.object({ name: z.string().max(200), mimeType: z.string().max(120), data: z.string() });
const Body = z.object({
  messages: z
    .array(z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string().max(8000),
      /** Only the newest message carries file contents; older ones just list names. */
      attachments: z.array(Attachment).max(4).optional(),
      attachmentNames: z.array(z.string().max(200)).max(4).optional(),
    }))
    .min(1)
    .max(30),
  context: z.record(z.string(), z.string().max(40)).optional(),
});

async function toTurn(m: z.infer<typeof Body>["messages"][number], isLast: boolean): Promise<Turn> {
  const role = m.role === "user" ? ("user" as const) : ("model" as const);
  const notes: string[] = [];
  const files: Turn["files"] = [];
  if (isLast && m.attachments?.length) {
    for (const a of m.attachments) {
      const mime = a.mimeType.split(";")[0].trim().toLowerCase();
      if (INLINE.test(mime)) {
        files.push({ mimeType: mime === "audio/x-wav" ? "audio/wav" : mime, data: a.data });
        notes.push(mime.startsWith("audio/") ? `[Voice note attached: ${a.name}]` : `[Attached: ${a.name}]`);
      } else if (mime === DOCX) {
        const { value } = await mammoth.extractRawText({ buffer: Buffer.from(a.data, "base64") });
        notes.push(`[Attached document "${a.name}":]\n${value.slice(0, 40_000)}`);
      } else if (TEXTISH.test(mime)) {
        notes.push(`[Attached file "${a.name}":]\n${Buffer.from(a.data, "base64").toString("utf8").slice(0, 40_000)}`);
      } else {
        throw new Error(`The assistant can't read ${a.name} yet. Try an image, PDF, Word document, text file or voice note.`);
      }
    }
  } else if (m.attachmentNames?.length) {
    notes.push(`[Earlier attachment${m.attachmentNames.length > 1 ? "s" : ""}: ${m.attachmentNames.join(", ")}]`);
  }
  return { role, text: [m.content, ...notes].filter(Boolean).join("\n\n"), files: files.length ? files : undefined };
}

/** Chat with the assistant. It answers from a live, permission-scoped snapshot of the team's work. */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!me) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const name = await assistantName();
  if (!geminiConfigured()) return NextResponse.json({ error: `${name} isn't switched on yet: an admin needs to add the free AI key.` }, { status: 409 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid message." }, { status: 400 });
  const size = parsed.data.messages.flatMap((m) => m.attachments ?? []).reduce((s, a) => s + a.data.length, 0);
  if (size > MAX_B64) return NextResponse.json({ error: `Those files are too big for ${name}. Keep attachments under 3 MB in total.` }, { status: 413 });
  const limited = await checkAiAllowance(me.id);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  try {
    const t0 = Date.now();
    const snapshot = await teamSnapshot(me);
    const tSnap = Date.now() - t0;
    const msgs = parsed.data.messages.slice(-20);
    const turns = await Promise.all(msgs.map((m, i) => toTurn(m, i === msgs.length - 1)));
    if (turns[0].role !== "user") turns.shift();
    let system = ZAZA_SYSTEM(snapshot, name);
    const ctx = parsed.data.context;
    if (ctx?.kind === "analytics") {
      const aq = { from: ctx.from, to: ctx.to, range: ctx.range, platform: ctx.platform, cmp: ctx.cmp, cfrom: ctx.cfrom, cto: ctx.cto, group: ctx.group };
      const a = await analyticsFor(me, aq);
      const ch = await channelAnalytics(me, aq).catch((e) => { console.warn("[zaza] channel analytics failed", e); return null; });
      system += `\n\nThe user is looking at the Analytics page. Answer questions about it from this data (it already matches the date range and platform filter they picked). Give concrete numbers; when comparedWith is present, compare the two periods clearly (what grew, what dropped, by how much), point out patterns and suggest practical next steps. CHANNEL DATA comes from the connected Facebook/Instagram accounts themselves (followers, reach, views, engagement = likes+comments+shares, top posts); a missing number means Meta doesn't share it for that account yet. Platforms with no connected account have no audience numbers.\nANALYTICS DATA:\n${analyticsBrief(a)}${ch ? `\nCHANNEL DATA:\n${JSON.stringify({ accounts: ch.accounts.map((x) => ({ account: x.name, platform: x.platform, now: x.now, was: x.was })), totals: ch.totals, topPosts: ch.topPosts.map((t) => ({ account: t.account, caption: t.caption.slice(0, 100), likes: t.likes, comments: t.comments, shares: t.shares, views: t.views, date: t.date.slice(0, 10) })) })}` : ""}`;
    }
    const t1 = Date.now();
    const reply = await geminiGenerate({ system, turns, fast: true, smart: ctx?.insights === "1" });
    console.log(`[zaza] team data ${tSnap}ms, other data ${t1 - t0 - tSnap}ms, AI ${Date.now() - t1}ms`);
    return NextResponse.json({ reply });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
