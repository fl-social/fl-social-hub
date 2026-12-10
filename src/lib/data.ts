import "server-only";
import { db, newId, nowIso } from "./db";
import type { Meeting } from "./meetings/types";
import type { ActivityEntry, Campaign, ChurchEvent, MediaItem, Member, PlanItem, Post } from "./types";

const bootstrapAdmins = () =>
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

/** Look up a member; first-time bootstrap admins (ADMIN_EMAILS) are created automatically. */
export async function findMember(email: string): Promise<Member | null> {
  const id = email.trim().toLowerCase();
  const store = await db();
  const existing = await store.get<Member>("members", id);
  if (existing) return existing;
  if (bootstrapAdmins().includes(id)) {
    const m: Member = { id, email: id, role: "admin", platforms: [], canReply: true, createdAt: nowIso() };
    await store.put("members", id, m);
    return m;
  }
  return null;
}

export async function listMembers() {
  const list = await (await db()).list<Member>("members");
  return list.sort((a, b) => a.email.localeCompare(b.email));
}

export async function saveMember(m: Member) {
  await (await db()).put("members", m.id, m);
}

export async function removeMember(id: string) {
  await (await db()).remove("members", id);
}

export async function listPosts() {
  const list = await (await db()).list<Post>("posts");
  return list.sort((a, b) => (a.scheduledAt ?? a.createdAt).localeCompare(b.scheduledAt ?? b.createdAt));
}

/** Only posts in these states (e.g. awaiting approval, scheduled): far fewer reads than every post ever made. */
export async function listPostsByStatus(...statuses: Post["status"][]) {
  const store = await db();
  const parts = await Promise.all(statuses.map((s) => store.query<Post>("posts", { where: ["status", s] })));
  return parts.flat();
}

export async function getPost(id: string) {
  return (await db()).get<Post>("posts", id);
}

export async function savePost(p: Post) {
  await (await db()).put("posts", p.id, p);
}

export async function deletePost(id: string) {
  await (await db()).remove("posts", id);
}

export async function listMedia() {
  const list = await (await db()).list<MediaItem>("media");
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getMedia(id: string) {
  return (await db()).get<MediaItem>("media", id);
}

export async function saveMedia(m: MediaItem) {
  await (await db()).put("media", m.id, m);
}

export async function listCampaigns() {
  const list = await (await db()).list<Campaign>("campaigns");
  return list.sort((a, b) => (a.startDate ?? a.createdAt).localeCompare(b.startDate ?? b.createdAt));
}

export async function getCampaign(id: string) {
  return (await db()).get<Campaign>("campaigns", id);
}

export async function saveCampaign(c: Campaign) {
  await (await db()).put("campaigns", c.id, c);
}

export async function deleteCampaign(id: string) {
  await (await db()).remove("campaigns", id);
}

export async function listPlanItems() {
  return (await db()).list<PlanItem>("planItems");
}

export async function getPlanItem(id: string) {
  return (await db()).get<PlanItem>("planItems", id);
}

export async function savePlanItem(p: PlanItem) {
  await (await db()).put("planItems", p.id, p);
}

export async function deletePlanItem(id: string) {
  await (await db()).remove("planItems", id);
}

export async function listEvents() {
  const list = await (await db()).list<ChurchEvent>("events");
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

export async function getEvent(id: string) {
  return (await db()).get<ChurchEvent>("events", id);
}

export async function saveEvent(e: ChurchEvent) {
  await (await db()).put("events", e.id, e);
}

export async function deleteEventRecord(id: string) {
  await (await db()).remove("events", id);
}

export async function logActivity(actor: string, action: string, target?: string, detail?: string) {
  const e: ActivityEntry = { id: `${Date.now()}-${newId().slice(0, 6)}`, at: nowIso(), actor, action, target, detail };
  await (await db()).put("activity", e.id, e);
}

export async function recentActivity(limit = 20) {
  const list = await (await db()).query<ActivityEntry>("activity", { newest: { field: "at", limit } });
  return list.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export async function getSetting<T>(key: string) {
  return (await db()).get<T>("settings", key);
}

export async function putSetting<T extends object>(key: string, value: T) {
  await (await db()).put("settings", key, value);
}

// ---------- Meetings ----------

export async function listMeetings() {
  const list = await (await db()).list<Meeting>("meetings");
  return list.sort((a, b) => b.date.localeCompare(a.date));
}

export async function getMeeting(id: string) {
  return (await db()).get<Meeting>("meetings", id);
}

export async function saveMeeting(m: Meeting) {
  await (await db()).put("meetings", m.id, m);
}

export async function deleteMeeting(id: string) {
  await (await db()).remove("meetings", id);
}
