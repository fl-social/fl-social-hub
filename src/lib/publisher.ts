import "server-only";
import { db, nowIso } from "./db";
import { getPost, listPosts, logActivity, savePost } from "./data";
import { platformById } from "./platforms";
import { publishTelegram, telegramConfigured } from "./telegram";
import { notify } from "./notify";
import type { PlatformTarget, Post } from "./types";

/** Platforms FL Social Hub can publish to by itself. The rest stay on the "Ready to post" checklist. */
const AUTO: Record<string, { ready: () => boolean; send: typeof publishTelegram }> = {
  telegram: { ready: telegramConfigured, send: publishTelegram },
};

export const autoPublishes = (platform: string) => !!AUTO[platform]?.ready();

const isDue = (p: Post, now = Date.now()) =>
  p.status === "approved" && (p.publishMode === "now" || (!!p.scheduledAt && Date.parse(p.scheduledAt) <= now));

/**
 * Publishes one post to every automatic platform that hasn't had it yet. Each send is claimed first
 * with an atomic create, so two triggers running at once can never post the same thing twice.
 */
export async function publishPost(postId: string, opts: { retry?: boolean; by?: string } = {}) {
  let post = await getPost(postId);
  if (!post || !isDue(post)) return 0;
  let sent = 0;
  for (const t of post.targets) {
    const auto = AUTO[t.platform];
    if (!auto?.ready() || t.state === "posted" || (t.state === "failed" && !opts.retry)) continue;
    const attempt = opts.retry ? `-r${Date.now()}` : "";
    if (!(await (await db()).create("settings", `publish-${post.id}-${t.platform}${attempt}`, { at: nowIso() }))) continue;
    let update: Partial<PlatformTarget>;
    try {
      const r = await auto.send(post, t);
      update = { state: "posted", auto: true, postedUrl: r.url, postedAt: nowIso(), postedBy: opts.by ?? "FL Social Hub", error: undefined };
      sent++;
    } catch (e) {
      update = { state: "failed", error: (e as Error).message.slice(0, 500) };
    }
    // Re-read so a change made while sending (another platform marked posted) isn't lost.
    const fresh: Post = (await getPost(post.id)) ?? post;
    const targets: PlatformTarget[] = fresh.targets.map((x) => (x.platform === t.platform ? { ...x, ...update } : x));
    const allDone = targets.filter((x) => platformById(x.platform)).every((x) => x.state === "posted");
    post = { ...fresh, targets, status: allDone ? "published" : fresh.status, updatedAt: nowIso() };
    await savePost(post);
    const name = platformById(t.platform)?.name ?? t.platform;
    if (update.state === "posted") {
      await logActivity(opts.by ?? "system", `published to ${name}`, post.title);
    } else {
      await logActivity(opts.by ?? "system", `couldn't publish to ${name}`, post.title, update.error);
      await notify("post_reviewed", [post.createdBy, ...(post.approvedBy ? [post.approvedBy] : [])], {
        title: `Couldn't publish to ${name}: ${post.title}`,
        body: `${update.error}\n\nFix it, then press "Try again" on the post.`,
        link: `/posts/${post.id}`,
      });
    }
  }
  return sent;
}

/** Sends every approved post whose time has come. Safe to call often. */
export async function publishDue() {
  if (!Object.values(AUTO).some((a) => a.ready())) return 0;
  const due = (await listPosts()).filter(
    (p) => isDue(p) && p.targets.some((t) => AUTO[t.platform]?.ready() && t.state !== "posted" && t.state !== "failed"),
  );
  let n = 0;
  for (const p of due) n += await publishPost(p.id).catch((e) => { console.error("[publish]", p.id, e); return 0; });
  return n;
}

let lastSweep = 0;
/** Called on page loads: checks for due posts at most once a minute per server instance. */
export async function publishDueSoon() {
  if (Date.now() - lastSweep < 60_000) return;
  lastSweep = Date.now();
  await publishDue().catch((e) => console.error("[publish] sweep failed", e));
}
