import "server-only";
import { db, newId, nowIso } from "./db";
import type { Meeting } from "./meetings/types";
import type { ActivityEntry, Campaign, ChurchEvent, MediaItem, Member, PlanItem, Post } from "./types";

const bootstrapAdmins = () =>
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

/**
 * Look up a member. ADMIN_EMAILS only bootstraps the very first admin: once the team has an admin,
 * people are added on the Team page, and someone removed there isn't brought back by the setting.
 */
export async function findMember(email: string): Promise<Member | null> {
  const id = email.trim().toLowerCase();
  const store = await db();
  const existing = await store.get<Member>("members", id);
  if (existing) return existing;
  if (bootstrapAdmins().includes(id) && !(await store.query<Member>("members", { where: ["role", "admin"] })).length) {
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

/**
 * Saves a post only if nobody else saved it since it was read (`expectedUpdatedAt` is the `updatedAt`
 * of the copy that was read). Returns false on a clash: read it again, re-apply the change, retry.
 * Set the new `updatedAt` on `p` before calling.
 */
export async function savePostIfUnchanged(p: Post, expectedUpdatedAt: string | undefined) {
  return (await db()).putIf("posts", p.id, p, { field: "updatedAt", expected: expectedUpdatedAt });
}

/**
 * Reads a post, applies `change` and saves it, retrying when someone else saved in between, so neither
 * save is lost. `change` may return null to skip saving. Returns the saved post (or null).
 */
export async function updatePost(id: string, change: (p: Post) => Post | null, attempts = 5): Promise<Post | null> {
  for (let i = 0; i < attempts; i++) {
    const cur = await getPost(id);
    if (!cur) return null;
    const next = change(cur);
    if (!next) return null;
    const saved = { ...next, updatedAt: nowIso() };
    // Two saves in the same millisecond would share an updatedAt; nudge it so the lock always moves on.
    if (saved.updatedAt === cur.updatedAt) saved.updatedAt = new Date(Date.parse(cur.updatedAt) + 1).toISOString();
    if (await savePostIfUnchanged(saved, cur.updatedAt)) return saved;
    await new Promise((r) => setTimeout(r, 100 + Math.random() * 300));
  }
  throw new Error("Someone else is saving this post right now. Please try again.");
}

/**
 * Posts in a date window, newest first. `field` is scheduledAt (default) or createdAt / updatedAt;
 * `from` is inclusive and `to` exclusive (ISO dates or times). Posts without that field are left out.
 */
export async function listPostsBetween(opts: { from?: string; to?: string; field?: "scheduledAt" | "createdAt" | "updatedAt"; limit?: number } = {}) {
  const field = opts.field ?? "scheduledAt";
  return (await db()).query<Post>("posts", { range: { field, from: opts.from, to: opts.to }, newest: { field, limit: opts.limit ?? 1000 } });
}

/** The most recently created posts (newest first). */
export async function recentPosts(limit = 100) {
  return (await db()).query<Post>("posts", { newest: { field: "createdAt", limit } });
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

/** An activity entry; `groupId` (newer entries) says which profile group it belongs to. */
export type ScopedActivity = ActivityEntry & { groupId?: string };

export async function logActivity(actor: string, action: string, target?: string, detail?: string, groupId?: string) {
  const e: ScopedActivity = { id: `${Date.now()}-${newId().slice(0, 6)}`, at: nowIso(), actor, action, target, detail, ...(groupId ? { groupId } : {}) };
  await (await db()).put("activity", e.id, e);
}

/**
 * The newest activity. With `groups`, only entries from those profile groups; entries with no group
 * (older ones, and team-wide actions) are included only when `includeUngrouped` is set.
 */
export async function recentActivity(limit = 20, opts: { groups?: string[]; includeUngrouped?: boolean } = {}) {
  const filtered = !!opts.groups;
  const list = await (await db()).query<ScopedActivity>("activity", { newest: { field: "at", limit: filtered ? limit * 5 : limit } });
  return list
    .filter((e) => !filtered || (e.groupId ? opts.groups!.includes(e.groupId) : !!opts.includeUngrouped))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

/** Housekeeping (daily cron): notifications and activity older than `days`, and old one-off claim records. */
export async function pruneOldRecords(days = 90) {
  const store = await db();
  const before = new Date(Date.now() - days * 86_400_000).toISOString();
  const out: Record<string, number> = {};
  out.notifications = await store.prune("notifications", "createdAt", before);
  out.activity = await store.prune("activity", "at", before);
  // Publish claims, token-refresh locks and per-person AI counters are only needed for a short while.
  for (const prefix of ["publish-", "refresh-", "ai-member-", "stuck-", "cron-daily-"]) out[prefix] = await store.prune("settings", "at", before, prefix);
  return out;
}

/**
 * A short lock shared by every server instance: true for whoever creates `key` first. Name keys so they
 * change over time (e.g. with the current minute) so a lock left by a crashed instance doesn't last.
 */
export async function takeLock(key: string) {
  return (await db()).create("settings", key, { at: nowIso() });
}

/**
 * Refreshes an account's token under a shared lock, so two server instances never both spend the same
 * refresh token. Whoever doesn't get the lock waits for the other's result: `reread` returns a token
 * once a fresh one has been saved (or null while it hasn't).
 */
export async function refreshUnderLock(connId: string, refresh: () => Promise<string>, reread: () => Promise<string | null>) {
  if (await takeLock(`refresh-${connId}-${Math.floor(Date.now() / 60_000)}`)) {
    // Someone may have finished a refresh just before we got here.
    return (await reread()) ?? (await refresh());
  }
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 2_000));
    const t = await reread();
    if (t) return t;
  }
  return refresh();
}

export async function getSetting<T>(key: string) {
  return (await db()).get<T>("settings", key);
}

export async function putSetting<T extends object>(key: string, value: T) {
  await (await db()).put("settings", key, value);
}

// ---------- Meetings ----------

/** Every meeting without its transcript (light enough for a list page). Open one with getMeeting. */
export async function listMeetingSummaries() {
  const list = await (await db()).query<Omit<Meeting, "transcript">>("meetings", { omit: ["transcript"] });
  return list.sort((a, b) => b.date.localeCompare(a.date));
}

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

/**
 * Reads a meeting, applies `change` and saves it only if nobody else saved it in between (retrying
 * if they did), so a save from one tab or request never wipes another's. `change` may return null to
 * skip saving. Returns the saved meeting (or null).
 */
export async function updateMeeting(id: string, change: (m: Meeting) => Meeting | null, attempts = 5): Promise<Meeting | null> {
  const store = await db();
  for (let i = 0; i < attempts; i++) {
    const cur = await getMeeting(id);
    if (!cur) return null;
    const next = change(cur);
    if (!next) return null;
    const saved = { ...next, updatedAt: nowIso() };
    if (saved.updatedAt === cur.updatedAt) saved.updatedAt = new Date(Date.parse(cur.updatedAt) + 1).toISOString();
    if (await store.putIf("meetings", id, saved, { field: "updatedAt", expected: cur.updatedAt })) return saved;
    await new Promise((r) => setTimeout(r, 100 + Math.random() * 300));
  }
  throw new Error("Someone else is saving this meeting right now. Please try again.");
}

export async function deleteMeeting(id: string) {
  await (await db()).remove("meetings", id);
}
