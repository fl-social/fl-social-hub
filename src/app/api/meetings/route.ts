import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { logActivity, saveMeeting } from "@/lib/data";
import { newId, nowIso } from "@/lib/db";
import type { Meeting } from "@/lib/meetings/types";
import { fullName } from "@/lib/member-name";
import { groupScope, newItemGroup } from "@/lib/groups";

const Body = z.object({
  title: z.string().trim().min(1).max(200),
  kind: z.enum(["room", "online", "upload"]),
  date: z.string().datetime().optional(),
  groupId: z.string().max(100).optional(),
});

/** Starts a meeting record; the transcript is added piece by piece as it's recorded. */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to record meetings." }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Give the meeting a name." }, { status: 400 });
  // The meeting belongs to the group picked on the page, else the member's current group.
  const scope = await groupScope(me!);
  const wanted = parsed.data.groupId;
  if (wanted && !scope.groups.some((g) => g.id === wanted)) return NextResponse.json({ error: "You don't have access to that profile group." }, { status: 403 });
  const groupId = wanted ?? newItemGroup(scope);
  const now = nowIso();
  const m: Meeting = {
    id: newId(), title: parsed.data.title, kind: parsed.data.kind, date: parsed.data.date ?? now,
    duration: 0, transcript: [], speakers: { you: fullName(me!) }, minutes: null, status: "recording", groupId, createdBy: me!.id, createdAt: now, updatedAt: now,
  };
  await saveMeeting(m);
  await logActivity(me!.id, "started a meeting record", m.title);
  return NextResponse.json({ id: m.id, me: fullName(me!) });
}
