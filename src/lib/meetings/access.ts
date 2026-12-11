import "server-only";
import { atLeast, can } from "@/lib/permissions";
import { groupsFor, listGroups } from "@/lib/groups";
import type { Member } from "@/lib/types";
import type { Meeting } from "./types";

/**
 * Who may see a meeting: older meetings without a group only the person who recorded it and
 * publishers and admins; others anyone who records meetings and works in the meeting's group.
 */
export async function canSeeMeeting(me: Member | null | undefined, m: Pick<Meeting, "createdBy" | "groupId">): Promise<boolean> {
  if (!me || !can.plan(me)) return false;
  if (!m.groupId) return m.createdBy === me.id || atLeast(me, "publisher");
  const all = await listGroups();
  // A deleted group falls back to the church-wide group, as elsewhere.
  const gid = all.some((g) => g.id === m.groupId) ? m.groupId : all.find((g) => g.isDefault)?.id;
  return groupsFor(me, all).some((g) => g.id === gid);
}

/** Changing a meeting's transcript, minutes, speakers or recording: whoever recorded it, or publishers and admins. */
export async function canEditMeeting(me: Member | null | undefined, m: Pick<Meeting, "createdBy" | "groupId">): Promise<boolean> {
  if (!(await canSeeMeeting(me, m))) return false;
  return m.createdBy === me!.id || atLeast(me, "publisher");
}

/** The meetings this member may see. */
export async function visibleMeetings<T extends Pick<Meeting, "createdBy" | "groupId">>(me: Member, meetings: T[]): Promise<T[]> {
  if (!can.plan(me)) return [];
  const all = await listGroups();
  const fallback = all.find((g) => g.isDefault)?.id;
  const mine = new Set(groupsFor(me, all).map((g) => g.id));
  const ids = new Set(all.map((g) => g.id));
  return meetings.filter((m) =>
    !m.groupId ? m.createdBy === me.id || atLeast(me, "publisher") : mine.has(ids.has(m.groupId) ? m.groupId : fallback ?? ""));
}
