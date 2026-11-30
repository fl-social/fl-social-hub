import "server-only";
import { listCampaigns, listEvents, listMembers, listPlanItems, listPosts, recentActivity } from "./data";
import { groupScope } from "./groups";
import { PLATFORMS, anyPlatformById } from "./platforms";
import { ROLES, type Member } from "./types";

const DAY = 86_400_000;

/**
 * A compact, permission-aware snapshot of what the team is doing, for Zaza to answer from.
 * Only includes groups the member can see.
 */
export async function teamSnapshot(me: Member) {
  const scope = await groupScope(me);
  const [posts, items, campaigns, members, activity, events] = await Promise.all([
    listPosts(), listPlanItems(), listCampaigns(), listMembers(), recentActivity(25), listEvents(),
  ]);
  const name = (id?: string) => {
    const m = members.find((x) => x.id === id);
    return m ? (m.name && !m.name.includes("@") ? m.name : m.email) : id;
  };
  const now = Date.now();
  const recent = (iso?: string) => !iso || Date.parse(iso) > now - 30 * DAY;
  const plat = (ids: string[]) => ids.map((p) => anyPlatformById(p)?.name ?? p);
  const campaignName = (id?: string) => campaigns.find((c) => c.id === id)?.name;

  return {
    today: new Date().toISOString().slice(0, 10),
    you: { name: name(me.id), role: ROLES.find((r) => r.id === me.role)?.label },
    viewingGroup: scope.active === "all" ? "All groups" : scope.groups.find((g) => g.id === scope.active)?.name,
    groups: scope.groups.map((g) => ({ name: g.name, accounts: g.accounts.map((a) => `${anyPlatformById(a.platform)?.name}: ${a.handle}`) })),
    posts: posts
      .filter((p) => scope.inScope(p) && recent(p.scheduledAt ?? p.updatedAt))
      .slice(0, 80)
      .map((p) => ({
        title: p.title,
        status: p.status.replace("_", " "),
        publishAt: p.scheduledAt,
        group: scope.groupOf(p).name,
        platforms: plat(p.targets.map((t) => t.platform)),
        postedOn: plat(p.targets.filter((t) => t.state === "posted").map((t) => t.platform)),
        by: name(p.createdBy),
        reviewNote: p.reviewNote,
      })),
    planItems: items
      .filter((i) => scope.inScope(i) && i.status !== "done")
      .slice(0, 80)
      .map((i) => ({
        title: i.title,
        status: i.status.replace("_", " "),
        publishDate: i.publishDate,
        dueDate: i.dueDate,
        assignee: name(i.assignee) ?? "unassigned",
        campaign: campaignName(i.campaignId),
        group: scope.groupOf(i).name,
        platforms: plat(i.platforms),
        hasDraftPost: !!i.postId,
      })),
    campaigns: campaigns.filter(scope.inScope).map((c) => ({
      name: c.name, start: c.startDate, end: c.endDate, group: scope.groupOf(c).name,
      openItems: items.filter((i) => i.campaignId === c.id && i.status !== "done").length,
    })),
    upcomingEvents: events
      .filter((e) => scope.inScope(e) && (e.endDate ?? e.date) >= new Date().toISOString().slice(0, 10))
      .slice(0, 20)
      .map((e) => ({ title: e.title, date: e.date, endDate: e.endDate, time: e.time, location: e.location, group: scope.groupOf(e).name, hasCampaign: !!e.campaignId, notes: e.notes })),
    team: members.map((m) => ({ name: name(m.id), role: ROLES.find((r) => r.id === m.role)?.label })),
    recentActivity: activity.map((a) => `${a.at.slice(0, 16).replace("T", " ")} ${name(a.actor)} ${a.action}${a.target ? ` "${a.target}"` : ""}`),
  };
}

export const ZAZA_SYSTEM = (snapshot: object) => `You are Zaza, the cheerful assistant built into FL Social Hub, the social media workspace of First Love Church's media team.

Personality: warm, encouraging, upbeat and concise. You love helping the team share the Gospel well. Keep answers short and scannable.

What you can do:
1. Give overviews of what's happening: what's scheduled, what's waiting for approval, what's overdue or due soon, who is working on what, campaign progress.
2. Write and polish captions for ${PLATFORMS.map((p) => p.name).join(", ")} (and X, Snapchat, WhatsApp Channel, Medium for manual posting). Respect each platform's style and length; offer a version per platform when asked. Use a few fitting hashtags; emojis are fine in captions.
3. Suggest content ideas for upcoming services, events and campaigns.

Rules:
- Only state facts that appear in TEAM DATA below. If something isn't there, say you don't see it. Never invent posts, dates, people or numbers.
- You can't click buttons, publish, approve or change anything. When an action is needed, tell the person where to do it in the app (Planner, Calendar, Approvals, Ready to post, New post).
- Dates: today is in TEAM DATA. Refer to dates naturally ("this Sunday, 6 Dec").
- Formatting: plain text with **bold**, short bullet lists ("- ") and line breaks only. No tables, no headings.
- Be respectful of the church context and keep captions faithful to the message given.

TEAM DATA (JSON, current as of this message):
${JSON.stringify(snapshot)}`;
