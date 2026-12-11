import { NextResponse, type NextRequest } from "next/server";
import { listEvents, listMembers, listPlanItems, pruneOldRecords, takeLock } from "@/lib/data";
import { listGroups } from "@/lib/groups";
import { notify } from "@/lib/notify";
import { publishDue } from "@/lib/publisher";
import { generateRecurring } from "@/lib/recurring";
import { refreshInstagramTokens } from "@/lib/instagram-login";
import { syncInbox } from "@/lib/inbox-sync";
import { syncChannels } from "@/lib/channel-sync";
import { clock } from "@/lib/clock";
import { safeEqual } from "@/lib/secret-compare";

export const maxDuration = 300;

const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const pretty = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

/** Runs one step on its own: a failure is logged and the next step still runs. */
async function step<T>(name: string, run: () => Promise<T>): Promise<T | { error: string }> {
  const t0 = Date.now();
  try {
    const r = await run();
    console.log(`[cron] ${name} done in ${Date.now() - t0}ms`);
    return r;
  } catch (e) {
    console.error(`[cron] ${name} failed after ${Date.now() - t0}ms`, e);
    return { error: (e as Error).message?.slice(0, 200) ?? "failed" };
  }
}

/** Plan items due tomorrow -> their assignee; events three days away -> everyone who can see that group. Once a day. */
async function reminders() {
  const today = day(0);
  // Atomic: two runs on the same day can't both send reminders.
  if (!(await takeLock(`cron-daily-${today}`))) return { skipped: "already ran today" };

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
  return { dueReminders: due, eventReminders: ev };
}

/**
 * The daily job (Vercel Cron, once each morning). The most important, quick steps run first, so a slow
 * step later on can't stop reminders or token renewals. Publishing runs last here as a safety net: the
 * 5-minute outside scheduler (GET /api/publish, see DEPLOY.md) is what sends posts on time.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization"), `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  const until = (ms: number) => started + ms;

  const sent = await step("reminders", reminders);
  const renewed = await step("instagram token refresh", refreshInstagramTokens);
  const webhooks = await step("webhook subscribe", async () => { await (await import("@/lib/meta-webhooks")).subscribeAccounts(); return true; });
  const inbox = await step("inbox sync", async () => { await syncInbox(); return true; });
  const channels = await step("channel sync", () => syncChannels(false, { max: 8, until: until(170_000) }));
  const pruned = await step("prune old records", () => pruneOldRecords(90));
  // Repeating posts: add the next two weeks' repeats before publishing, so one due today can go out.
  const recurring = await step("repeating posts", () => generateRecurring(14));
  // Whatever time is left (of 300 s), keeping a margin.
  const published = await step("publish", () => publishDue({ via: "cron", budgetMs: Math.max(10_000, until(250_000) - Date.now()) }));

  return NextResponse.json({ ok: true, reminders: sent, renewed, webhooks, inbox, channels, pruned, recurring, published, ms: Date.now() - started });
}
