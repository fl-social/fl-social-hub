import { NextResponse, type NextRequest } from "next/server";
import { getSetting, listEvents, listMembers, listPlanItems, putSetting } from "@/lib/data";
import { listGroups } from "@/lib/groups";
import { notify } from "@/lib/notify";
import { publishDue } from "@/lib/publisher";
import { refreshInstagramTokens } from "@/lib/instagram-login";
import { syncInbox } from "@/lib/inbox-sync";
import { syncChannels } from "@/lib/channel-sync";
import { clock } from "@/lib/clock";

export const maxDuration = 60;

const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const pretty = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

/**
 * Daily reminders (run by Vercel Cron each morning):
 * - plan items due tomorrow -> their assignee
 * - events three days away -> everyone who can see that group
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const published = await publishDue().catch((e) => { console.error("[cron] publish failed", e); return 0; });
  const renewed = await refreshInstagramTokens().catch((e) => { console.error("[cron] instagram refresh failed", e); return 0; });
  await (await import("@/lib/meta-webhooks")).subscribeAccounts().catch((e) => console.error("[cron] webhook subscribe failed", e));
  await syncInbox().catch((e) => console.error("[cron] inbox sync failed", e));
  await syncChannels(true).catch((e) => console.error("[cron] channel sync failed", e));
  const today = day(0);
  const last = await getSetting<{ date: string }>("cron-daily");
  if (last?.date === today) return NextResponse.json({ published, renewed, skipped: "already ran today" });
  await putSetting("cron-daily", { date: today });

  const [items, events, members, groups] = await Promise.all([listPlanItems(), listEvents(), listMembers(), listGroups()]);
  const defaultGroup = groups.find((g) => g.isDefault)?.id;
  const tomorrow = day(1);
  let due = 0;
  for (const i of items) {
    if (i.dueDate !== tomorrow || !i.assignee || i.status === "done" || i.status === "ready") continue;
    await notify("due_soon", [i.assignee], {
      title: `Due tomorrow: ${i.title}`,
      body: `This plan item needs to be ready by ${pretty(i.dueDate)}.${i.publishDate ? `\nIt publishes on ${pretty(i.publishDate)}.` : ""}`,
      link: "/planner",
    });
    due++;
  }

  const inThree = day(3);
  let ev = 0;
  for (const e of events) {
    if (e.date !== inThree) continue;
    const gid = e.groupId ?? defaultGroup;
    const audience = members.filter((m) => !m.groups?.length || (gid && m.groups.includes(gid)));
    await notify("event_soon", audience, {
      title: `In 3 days: ${e.title}`,
      body: `${pretty(e.date)}${e.time ? ` at ${clock(e.time)}` : ""}${e.location ? `, ${e.location}` : ""}.${e.campaignId ? "" : "\nThere's no campaign for it yet. You can create one from the event."}`,
      link: `/calendar?m=${e.date.slice(0, 7)}&event=${e.id}`,
    });
    ev++;
  }
  return NextResponse.json({ ok: true, published, renewed, dueReminders: due, eventReminders: ev });
}
