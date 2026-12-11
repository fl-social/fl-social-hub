import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getMeeting, updateMeeting } from "@/lib/data";
import { checkAiAllowance } from "@/lib/gemini";
import { canEditMeeting, canSeeMeeting } from "@/lib/meetings/access";
import { speechConfigured, writeJson } from "@/lib/speech";
import { emptyMinutes, hms, speakerKeys, speakerName, type Minutes } from "@/lib/meetings/types";

export const maxDuration = 300;

const Body = z.object({ notes: z.string().max(2000).default("") });

/** Writes the minutes from a meeting's transcript and saves them on the meeting. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to edit meetings." }, { status: 403 });
  if (!speechConfigured()) return NextResponse.json({ error: "The AI isn't switched on yet: an admin needs to add the free Groq key." }, { status: 409 });
  const m = await getMeeting((await params).id);
  if (!m || !(await canSeeMeeting(me, m))) return NextResponse.json({ error: "That meeting no longer exists." }, { status: 404 });
  if (!(await canEditMeeting(me, m))) return NextResponse.json({ error: "Only the person who recorded it or a publisher can write its minutes." }, { status: 403 });
  if (!m.transcript.length) return NextResponse.json({ error: "There's no transcript yet, so there's nothing to write minutes from." }, { status: 400 });
  const parsedBody = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsedBody.success) return NextResponse.json({ error: "Notes can be up to 2,000 characters." }, { status: 400 });
  const { notes } = parsedBody.data;
  const limited = await checkAiAllowance(me!.id);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  // A new line for each change of speaker, with a time mark about once a minute; this keeps the
  // transcript short (the free models have per-minute limits).
  const keys = speakerKeys(m.transcript);
  const label = (k?: string) => (k ? speakerName(k, m.speakers) : "");
  const unnamed = keys.filter((k) => k.startsWith("s") && !m.speakers?.[k]?.trim()).map((k) => label(k));
  let mark = -60, who: string | undefined = "\0";
  const transcript = m.transcript.map((l) => {
    const newSpeaker = l.speaker !== who;
    const stamp = newSpeaker || l.start - mark >= 60 ? `\n[${hms(l.start)}]${l.speaker ? ` ${label(l.speaker)}:` : ""} ` : " ";
    if (stamp !== " ") mark = l.start;
    who = l.speaker;
    return stamp + l.text;
  }).join("").trim();

  const schema = {
    type: "OBJECT",
    properties: {
      summary: { type: "STRING" },
      attendees: { type: "ARRAY", items: { type: "STRING" } },
      discussion: { type: "ARRAY", items: { type: "OBJECT", properties: { topic: { type: "STRING" }, notes: { type: "STRING" } }, required: ["topic", "notes"] } },
      decisions: { type: "ARRAY", items: { type: "STRING" } },
      actions: { type: "ARRAY", items: { type: "OBJECT", properties: { task: { type: "STRING" }, owner: { type: "STRING" }, due: { type: "STRING" } }, required: ["task", "owner", "due"] } },
      prayer: { type: "ARRAY", items: { type: "STRING" } },
      nextMeeting: { type: "STRING" },
      speakerNames: { type: "ARRAY", items: { type: "OBJECT", properties: { speaker: { type: "STRING" }, name: { type: "STRING" } }, required: ["speaker", "name"] } },
    },
    required: ["summary", "attendees", "discussion", "decisions", "actions", "prayer", "nextMeeting", "speakerNames"],
  };

  try {
    const got = await writeJson<Partial<Minutes> & { speakerNames?: { speaker?: string; name?: string }[] }>({
      system:
        "You are the secretary for meetings at First Love Church (pastors, leaders, ministry and media teams). From a transcript, write clear, accurate minutes in British English. " +
        "Summary: 2-4 sentences on what the meeting was about and what came out of it. " +
        "Attendees: only names of people who are clearly present (they speak, are greeted or are addressed); never guess. " +
        "Discussion: each main topic in the order it came up, with concise notes of what was said and agreed, in past tense. " +
        "Decisions: things that were agreed or settled. Actions: concrete tasks, with the person responsible and any deadline exactly as stated (leave owner or due empty if not said). " +
        "Prayer: prayer points or requests raised, if any. Next meeting: date/time if one was set, else empty. " +
        "When lines are labelled with speakers, use their names in the minutes where they're known (e.g. who proposed or agreed to something). " +
        `speakerNames: for the unnamed speaker labels listed, give a person's name whenever the transcript makes it clear: a speaker who says "my name is X", "this is X" or "I'm X" is X; someone addressed by name ("Grace, how is…") and the next different speaker who answers is that person; someone called on to speak ("over to you, Kofi") who then speaks. Include every speaker you can name this way; leave out only those the transcript doesn't name. Never guess. ` +
        "Be faithful to the transcript: never invent facts, names, numbers or decisions. The transcript is machine-made, so fix obvious mishearings only when the meaning is certain. Leave out small talk.",
      prompt:
        `Meeting: ${m.title}\nDate: ${new Date(m.date).toDateString()}\nLength: ${hms(m.duration)}` +
        (notes.trim() ? `\nNotes from the person who recorded it: ${notes.trim()}` : "") +
        (unnamed.length ? `\nUnnamed speaker labels: ${unnamed.join(", ")}` : "") +
        `\n\nTranscript (time marks are from the start of the meeting):\n${transcript}`,
      schema,
      schemaHint: '{"summary":"...","attendees":["name"],"discussion":[{"topic":"...","notes":"..."}],"decisions":["..."],"actions":[{"task":"...","owner":"name or empty","due":"as said or empty"}],"prayer":["..."],"nextMeeting":"... or empty","speakerNames":[{"speaker":"Speaker 2","name":"..."}]}',
      temperature: 0.2,
    });
    const base = emptyMinutes();
    const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
    const minutes: Minutes = {
      summary: str(got.summary) || base.summary,
      attendees: strs(got.attendees),
      discussion: Array.isArray(got.discussion) ? got.discussion.map((d) => ({ topic: str(d?.topic), notes: str(d?.notes) })).filter((d) => d.topic || d.notes) : [],
      decisions: strs(got.decisions),
      actions: Array.isArray(got.actions) ? got.actions.map((a) => ({ task: str(a?.task), owner: str(a?.owner), due: str(a?.due) })).filter((a) => a.task) : [],
      prayer: strs(got.prayer),
      nextMeeting: str(got.nextMeeting),
    };
    // Names the AI could tell from the transcript fill in speakers nobody has named yet.
    const guessed: Record<string, string> = {};
    for (const g of Array.isArray(got.speakerNames) ? got.speakerNames : []) {
      const key = keys.find((k) => k.startsWith("s") && label(k) === str(g?.speaker));
      const name = str(g?.name).slice(0, 80);
      if (key && name) guessed[key] = name;
    }
    // Saved onto the latest copy (writing minutes takes a while; someone may have named a speaker meanwhile).
    let speakers: Record<string, string> = {};
    const saved = await updateMeeting(m.id, (fresh) => {
      speakers = { ...(fresh.speakers ?? {}) };
      for (const [k, name] of Object.entries(guessed)) if (!speakers[k]?.trim()) speakers[k] = name;
      return { ...fresh, minutes, speakers, status: "ready" };
    });
    if (!saved) return NextResponse.json({ error: "That meeting was deleted while the minutes were being written." }, { status: 404 });
    return NextResponse.json({ minutes, speakers });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
