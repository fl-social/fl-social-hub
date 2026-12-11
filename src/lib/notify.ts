import "server-only";
import { db, newId, nowIso } from "./db";
import { listMembers } from "./data";
import { sendMail } from "./mailer";
import { atLeast } from "./permissions";
import { NOTIFICATION_TYPES, type AppNotification, type Member, type NotificationType } from "./types";

export function prefFor(member: Member, type: NotificationType) {
  const def = NOTIFICATION_TYPES.find((t) => t.id === type)!.defaults;
  return { ...def, ...(member.notify?.[type] ?? {}) };
}

/** Members who can approve posts in a given profile group. */
export async function approversFor(groupId?: string) {
  return (await listMembers()).filter(
    (m) => atLeast(m, "publisher") && (!m.groups?.length || !groupId || m.groups.includes(groupId)),
  );
}

export async function adminsList() {
  return (await listMembers()).filter((m) => m.role === "admin");
}

/**
 * Notify members (in the app and/or by email, per their settings).
 * The person who caused the event is skipped. Never throws: notifications must not break the action.
 */
export async function notify(
  type: NotificationType,
  recipients: (Member | string)[],
  msg: { title: string; body?: string; link?: string },
  actorId?: string,
) {
  try {
    const members = await listMembers();
    const byId = new Map(members.map((m) => [m.id, m]));
    const seen = new Set<string>();
    const store = await db();
    const jobs: Promise<unknown>[] = [];
    for (const r of recipients) {
      const m = typeof r === "string" ? byId.get(r) : r;
      if (!m || seen.has(m.id) || m.id === actorId) continue;
      seen.add(m.id);
      const pref = prefFor(m, type);
      if (pref.app) {
        const n: AppNotification = { id: `${Date.now()}-${newId().slice(0, 8)}`, memberId: m.id, type, title: msg.title, body: msg.body, link: msg.link, createdAt: nowIso() };
        jobs.push(store.put("notifications", n.id, n));
      }
      if (pref.email) jobs.push(sendMail(m.email, msg.title, msg.body ?? "", msg.link));
    }
    await Promise.allSettled(jobs);
  } catch (e) {
    console.error("[notify] failed", e);
  }
}

/** A member's newest notifications (at most 50 are read; older ones are pruned by the daily cron after 90 days). */
export async function notificationsFor(memberId: string, limit = 30) {
  const n = Math.min(Math.max(1, limit), 50);
  const all = await (await db()).query<AppNotification>("notifications", { where: ["memberId", memberId], newest: { field: "createdAt", limit: n } });
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, n);
}

export async function markNotificationsRead(memberId: string, ids?: string[]) {
  const store = await db();
  const mine = (await notificationsFor(memberId, 50)).filter((n) => !n.read && (!ids || ids.includes(n.id)));
  await Promise.all(mine.map((n) => store.put("notifications", n.id, { ...n, read: true })));
}
