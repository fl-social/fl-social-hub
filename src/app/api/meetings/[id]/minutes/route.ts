import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getMeeting, saveMeeting } from "@/lib/data";
import { nowIso } from "@/lib/db";
import { speechConfigured, writeJson } from "@/lib/speech";
import { emptyMinutes, hms, type Minutes } from "@/lib/meetings/types";

export const maxDuration = 300;

const Body = z.object({ notes: z.string().max(2000).default("") });

/** Writes the minutes from a meeting's transcript and saves them on the meeting. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to edit meetings." }, { status: 403 });
  if (!speechConfigured()) return NextResponse.json({ error: "The AI isn't switched on yet: an admin needs to add the free Groq key." }, { status: 409 });
  const m = await getMeeting((await params).id);
  if (!m) return NextResponse.json({ error: "That meeting no longer exists." }, { status: 404 });
  if (!m.transcript.length) return NextResponse.json({ error: "There's no transcript yet, so there's nothing to write minutes from." }, { status: 400 });
  const { notes } = Body.parse(await req.json().catch(() => ({})));

  // A time mark about once a minute keeps the transcript short (the free models have per-minute limits).
  let mark = -60;
  const transcript = m.transcript.map((l) => {
    const stamp = l.start - mark >= 60 ? `\n[${hms(l.start)}] ` : " ";
    if (stamp !== " ") mark = l.start;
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
    },
    required: ["summary", "attendees", "discussion", "decisions", "actions", "prayer", "nextMeeting"],
  };

  try {
    const got = await writeJson<Partial<Minutes>>({
      system:
        "You are the secretary for meetings at First Love Church (pastors, leaders, ministry and media teams). From a transcript, write clear, accurate minutes in British English. " +
        "Summary: 2-4 sentences on what the meeting was about and what came out of it. " +
        "Attendees: only names of people who are clearly present (they speak, are greeted or are addressed); never guess. " +
        "Discussion: each main topic in the order it came up, with concise notes of what was said and agreed, in past tense. " +
        "Decisions: things that were agreed or settled. Actions: concrete tasks, with the person responsible and any deadline exactly as stated (leave owner or due empty if not said). " +
        "Prayer: prayer points or requests raised, if any. Next meeting: date/time if one was set, else empty. " +
        "Be faithful to the transcript: never invent facts, names, numbers or decisions. The transcript is machine-made, so fix obvious mishearings only when the meaning is certain. Leave out small talk.",
      prompt:
        `Meeting: ${m.title}\nDate: ${new Date(m.date).toDateString()}\nLength: ${hms(m.duration)}` +
        (notes.trim() ? `\nNotes from the person who recorded it: ${notes.trim()}` : "") +
        `\n\nTranscript (time marks are from the start of the meeting):\n${transcript}`,
      schema,
      schemaHint: '{"summary":"...","attendees":["name"],"discussion":[{"topic":"...","notes":"..."}],"decisions":["..."],"actions":[{"task":"...","owner":"name or empty","due":"as said or empty"}],"prayer":["..."],"nextMeeting":"... or empty"}',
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
    await saveMeeting({ ...m, minutes, status: "ready", updatedAt: nowIso() });
    return NextResponse.json({ minutes });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
