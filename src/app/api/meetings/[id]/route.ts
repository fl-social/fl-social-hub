import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { atLeast, can } from "@/lib/permissions";
import { deleteMeeting, getMeeting, logActivity, updateMeeting } from "@/lib/data";
import { driveDelete } from "@/lib/drive";
import { canEditMeeting, canSeeMeeting } from "@/lib/meetings/access";

const Line = z.object({ start: z.number(), end: z.number(), text: z.string().max(2000), speaker: z.string().max(20).optional() });
const Minutes = z.object({
  summary: z.string().max(10_000),
  attendees: z.array(z.string().max(120)).max(200),
  discussion: z.array(z.object({ topic: z.string().max(300), notes: z.string().max(5000) })).max(100),
  decisions: z.array(z.string().max(1000)).max(100),
  actions: z.array(z.object({ task: z.string().max(1000), owner: z.string().max(200), due: z.string().max(100), done: z.boolean().optional() })).max(200),
  prayer: z.array(z.string().max(1000)).max(100),
  nextMeeting: z.string().max(300),
});
const Patch = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  date: z.string().datetime().optional(),
  duration: z.number().min(0).max(24 * 3600).optional(),
  transcript: z.array(Line).max(40_000).optional(),
  speakers: z.record(z.string().max(20), z.string().trim().max(80)).optional(),
  minutes: Minutes.nullable().optional(),
  status: z.enum(["recording", "ready"]).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to edit meetings." }, { status: 403 });
  const m = await getMeeting((await params).id);
  if (!m || !(await canSeeMeeting(me, m))) return NextResponse.json({ error: "That meeting no longer exists." }, { status: 404 });
  if (!(await canEditMeeting(me, m))) return NextResponse.json({ error: "Only the person who recorded it or a publisher can change it." }, { status: 403 });
  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Those changes couldn't be read." }, { status: 400 });
  const changes = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
  // Applied to the latest saved copy, so a change saved at the same moment (minutes, speakers) isn't lost.
  try {
    const saved = await updateMeeting(m.id, (fresh) => ({ ...fresh, ...changes }));
    if (!saved) return NextResponse.json({ error: "That meeting no longer exists." }, { status: 404 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  const m = await getMeeting((await params).id);
  if (!m) return NextResponse.json({ ok: true });
  if (!(await canSeeMeeting(me, m))) return NextResponse.json({ error: "That meeting no longer exists." }, { status: 404 });
  if (!(atLeast(me, "admin") || (can.plan(me) && m.createdBy === me!.id))) return NextResponse.json({ error: "Only the person who recorded it or an admin can delete it." }, { status: 403 });
  if (m.recording) await driveDelete(m.recording.fileId).catch((e) => console.error("[meetings] couldn't delete recording", m.recording?.fileId, e));
  await deleteMeeting(m.id);
  await logActivity(me!.id, "deleted a meeting record", m.title);
  return NextResponse.json({ ok: true });
}
