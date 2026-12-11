import "server-only";
import { db, nowIso } from "./db";
import { getMedia, getPost, getSetting, listPostsByStatus, logActivity, putSetting, takeLock, updatePost } from "./data";
import { platformById } from "./platforms";
import { channelFor, publishTelegram, telegramConfigured } from "./telegram";
import { metaConfigured, publishFacebook, publishInstagram, StillProcessing } from "./meta";
import { igLoginConfigured } from "./instagram-login";
import { publishTikTok, tiktokConfigured } from "./tiktok";
import { publishYouTube, youtubeConfigured } from "./youtube";
import { pinterestConfigured, publishPinterest } from "./pinterest";
import { listConnections } from "./connections";
import { listGroups } from "./groups";
import { notify } from "./notify";
import type { PlatformTarget, Post } from "./types";

/** Platforms Tables can publish to by itself. The rest stay on the "Ready to post" checklist. */
const AUTO: Record<string, { ready: () => boolean; send: typeof publishTelegram }> = {
  telegram: { ready: telegramConfigured, send: publishTelegram },
  facebook: { ready: metaConfigured, send: publishFacebook },
  instagram: { ready: () => metaConfigured() || igLoginConfigured(), send: publishInstagram },
  tiktok: { ready: tiktokConfigured, send: publishTikTok },
  youtube: { ready: youtubeConfigured, send: publishYouTube },
  pinterest: { ready: pinterestConfigured, send: publishPinterest },
};

/**
 * Platforms that publish by themselves for a profile group: the app is set up for the platform
 * and the group has an account connected there. Everything else stays on the manual checklist.
 */
export async function autoPlatforms(groupId?: string): Promise<Set<string>> {
  const out = new Set<string>();
  const groups = await listGroups();
  const gid = groupId && groups.some((g) => g.id === groupId) ? groupId : groups.find((g) => g.isDefault)?.id;
  if (telegramConfigured() && (await channelFor({ groupId } as Post))) out.add("telegram");
  for (const c of await listConnections()) if (gid && c.groups.includes(gid) && AUTO[c.platform]?.ready()) out.add(c.platform);
  return out;
}

const isDue = (p: Post, now = Date.now()) =>
  p.status === "approved" && (p.publishMode === "now" || (!!p.scheduledAt && Date.parse(p.scheduledAt) <= now));

/**
 * A platform target with the publisher's bookkeeping (see PlatformTarget: sending/sendingSince,
 * retries, checks, igContainer). All optional, so older records read fine.
 */
export type PublishTarget = PlatformTarget;
const STUCK_MS = 10 * 60_000;
/** Give up on an Instagram video that's still processing after this long. */
const IG_PROCESSING_MAX_MS = 60 * 60_000;
const ageMs = (iso?: string) => (iso ? Date.now() - Date.parse(iso) : Infinity);

const claimKey = (postId: string, t: PublishTarget) =>
  `publish-${postId}-${t.platform}${t.retries ? `-r${t.retries}` : ""}${t.checks ? `-k${t.checks}` : ""}`;

const targetsOf = (p: Post) => p.targets as PublishTarget[];

/**
 * Changes one target on the latest saved copy of the post (never a stale one), with optimistic locking
 * so a save made at the same moment (another platform finishing, someone editing) isn't lost.
 */
async function patchTarget(postId: string, platform: string, patch: Partial<PublishTarget>, onlyIf?: (fresh: Post) => boolean) {
  return updatePost(postId, (fresh) => {
    if (onlyIf && !onlyIf(fresh)) return null;
    const targets = targetsOf(fresh).map((x) => (x.platform === platform ? { ...x, ...patch } : x));
    const allDone = targets.filter((x) => platformById(x.platform)).every((x) => x.state === "posted");
    return { ...fresh, targets: targets as PlatformTarget[], status: allDone ? "published" : fresh.status };
  }, 10);
}

async function tellFailure(post: Post, name: string, error: string, by?: string) {
  await logActivity(by ?? "system", `couldn't publish to ${name}`, post.title, error, post.groupId);
  await notify("post_reviewed", [post.createdBy, ...(post.approvedBy ? [post.approvedBy] : [])], {
    title: `Couldn't publish to ${name}: ${post.title}`,
    body: `${error}\n\nFix it, then press "Try again" on the post.`,
    link: `/posts/${post.id}`,
  });
}

/** Whether a post has a video (video uploads are the slow sends). */
async function hasVideo(post: Post) {
  const media = await Promise.all(post.mediaIds.map((id) => getMedia(id).catch(() => null)));
  return media.some((m) => m?.mimeType.startsWith("video/"));
}

/** Shared across one run: how many video posts may still start, and when to stop starting new sends. */
export type PublishBudget = { videos: number; until: number };

/**
 * Publishes one post to every automatic platform that hasn't had it yet. Each send is claimed first
 * with an atomic create, so two triggers running at once can never post the same thing twice.
 * The target is marked "sending" before the send and its result saved after; a send that never
 * finished (the function was stopped) is reported as failed after 10 minutes so it can be retried.
 */
export async function publishPost(postId: string, opts: { retry?: boolean; by?: string; budget?: PublishBudget } = {}) {
  const post = await getPost(postId);
  if (!post || !isDue(post)) return 0;
  let sent = 0;
  const auto_ = await autoPlatforms(post.groupId);
  let video: boolean | undefined;
  for (const t0 of targetsOf(post)) {
    const auto = AUTO[t0.platform];
    if (!auto?.ready() || !auto_.has(t0.platform) || t0.state === "posted") continue;
    const name = platformById(t0.platform)?.name ?? t0.platform;

    // A send that started but never reported back: the run was cut off. Tell people once, then it can be retried.
    if (t0.state === "sending") {
      if (ageMs(t0.sendingSince) < STUCK_MS) continue; // still going somewhere else
      if (!(await takeLock(`stuck-${post.id}-${t0.platform}-r${t0.retries ?? 0}-k${t0.checks ?? 0}`))) continue;
      const error = `Publishing to ${name} was cut off before ${name} confirmed it. Check ${name}: if the post isn't there, press "Try again".`;
      // Only if it's still that same stuck send (it may have finished just now).
      const still = await patchTarget(post.id, t0.platform, { state: "failed", error, sendingSince: undefined },
        (fresh) => targetsOf(fresh).some((x) => x.platform === t0.platform && x.state === "sending" && x.sendingSince === t0.sendingSince));
      if (still) await tellFailure(post, name, error, opts.by);
      continue;
    }
    if (t0.state === "failed" && !opts.retry) continue;

    // Each attempt has its own claim: the first send, each "Try again" (-rN) and each check on a video
    // that's still processing (-kN). Retries are counted on the stored post, so two presses share one claim.
    const retrying = t0.state === "failed" && !!opts.retry;
    const t: PublishTarget = retrying ? { ...t0, retries: (t0.retries ?? 0) + 1, checks: 0, igContainer: undefined, igContainerAt: undefined } : t0;
    const resuming = !!t.igContainer;

    // Video uploads are slow: one video post per run, and no new sends near the end of the time allowed.
    if (opts.budget) {
      if (Date.now() > opts.budget.until) break;
      if (!resuming) {
        video ??= await hasVideo(post);
        if (video && opts.budget.videos <= 0) break;
      }
    }

    if (!(await (await db()).create("settings", claimKey(post.id, t), { at: nowIso() }))) {
      // Claimed before but never marked "sending": an older run that was cut off. Report it once.
      if (!t.state || t.state === "pending") {
        const claim = await getSetting<{ at?: string }>(claimKey(post.id, t));
        if (ageMs(claim?.at) > STUCK_MS && (await takeLock(`stuck-${post.id}-${t.platform}-r${t.retries ?? 0}-k${t.checks ?? 0}`))) {
          const error = `Publishing to ${name} was cut off before ${name} confirmed it. Check ${name}: if the post isn't there, press "Try again".`;
          const still = await patchTarget(post.id, t.platform, { state: "failed", error },
            (fresh) => targetsOf(fresh).some((x) => x.platform === t.platform && (!x.state || x.state === "pending")));
          if (still) await tellFailure(post, name, error, opts.by);
        }
      }
      continue;
    }
    if (opts.budget && !resuming && video) opts.budget.videos--;

    const since = nowIso();
    // Only if it's still due and not already posted (someone may have unapproved it or marked it by hand).
    const marked = await patchTarget(post.id, t.platform, {
      state: "sending", sendingSince: since, retries: t.retries, checks: t.checks,
      igContainer: t.igContainer, igContainerAt: t.igContainerAt, error: undefined,
    }, (fresh) => isDue(fresh) && targetsOf(fresh).some((x) => x.platform === t.platform && x.state !== "posted"));
    if (!marked) continue;
    const latest = targetsOf(marked).find((x) => x.platform === t.platform) ?? t;

    let update: Partial<PublishTarget>;
    try {
      const r = await auto.send(marked, latest as PlatformTarget);
      update = { state: "posted", auto: true, postedUrl: r.url, postedAt: nowIso(), postedBy: opts.by ?? "Tables", error: undefined, sendingSince: undefined, igContainer: undefined, igContainerAt: undefined };
      sent++;
    } catch (e) {
      if (e instanceof StillProcessing && ageMs(t.igContainerAt ?? since) < IG_PROCESSING_MAX_MS) {
        // Instagram is still working on the video: check the same container on the next run.
        update = { state: "pending", igContainer: e.container, igContainerAt: t.igContainerAt ?? since, checks: (t.checks ?? 0) + 1, sendingSince: undefined, error: undefined };
      } else {
        const msg = e instanceof StillProcessing ? "Instagram took too long to process the video. Press \"Try again\" to upload it again." : (e as Error).message;
        update = { state: "failed", error: msg.slice(0, 500), sendingSince: undefined, igContainer: undefined, igContainerAt: undefined };
      }
    }
    const saved = await patchTarget(post.id, t.platform, update);
    const current = saved ?? post;
    if (update.state === "posted") {
      await logActivity(opts.by ?? "system", `published to ${name}`, current.title, undefined, current.groupId);
    } else if (update.state === "failed") {
      await tellFailure(current, name, update.error!, opts.by);
    }
  }
  return sent;
}

const SWEEP_KEY = "lastPublishSweep";
/** at: the last check by anything; schedulerAt: the last by the outside scheduler (GET /api/publish). */
export type PublishSweep = { at: string; published: number; due: number; via?: "scheduler" | "cron" | "page"; schedulerAt?: string };

/** When the publisher last checked for due posts (any trigger: scheduler, cron or a page visit). */
export async function lastPublishSweep() {
  return getSetting<PublishSweep>(SWEEP_KEY).catch(() => null);
}

/**
 * Sends every approved post whose time has come. Safe to call often. Publishes at most one post with
 * a video per call (uploads are slow) and stops starting new sends after `budgetMs`, so it fits in the
 * function's time limit; whatever is left goes on the next call.
 */
export async function publishDue(opts: { budgetMs?: number; videos?: number; via?: PublishSweep["via"] } = {}) {
  const via = opts.via ?? "scheduler";
  const budget: PublishBudget = { videos: opts.videos ?? 1, until: Date.now() + (opts.budgetMs ?? 200_000) };
  let n = 0;
  let due: Post[] = [];
  if (Object.values(AUTO).some((a) => a.ready())) {
    due = (await listPostsByStatus("approved")).filter(
      (p) => isDue(p) && targetsOf(p).some((t) => AUTO[t.platform]?.ready() && t.state !== "posted" && t.state !== "failed"),
    );
    // Oldest first, so nothing waits behind newer posts.
    due.sort((a, b) => (a.scheduledAt ?? a.approvedAt ?? a.updatedAt).localeCompare(b.scheduledAt ?? b.approvedAt ?? b.updatedAt));
    for (const p of due) {
      if (Date.now() > budget.until) break;
      n += await publishPost(p.id, { budget }).catch((e) => { console.error("[publish]", p.id, e); return 0; });
    }
  }
  const prev = via === "scheduler" ? null : await lastPublishSweep();
  const at = nowIso();
  await putSetting<PublishSweep>(SWEEP_KEY, { at, published: n, due: due.length, via, schedulerAt: via === "scheduler" ? at : prev?.schedulerAt }).catch((e) => console.warn("[publish] sweep record not saved", e));
  return n;
}

let lastSweep = 0;
/** Called on page loads: checks for due posts at most once a minute per server instance. */
export async function publishDueSoon() {
  if (Date.now() - lastSweep < 60_000) return;
  lastSweep = Date.now();
  // Page visits only get a short while after the response. When the 5-minute scheduler is running it
  // does the slow video uploads, so a page visit never starts one that could be cut off.
  const s = await lastPublishSweep();
  const schedulerRunning = !!s?.schedulerAt && ageMs(s.schedulerAt) < 15 * 60_000;
  await publishDue({ budgetMs: 30_000, videos: schedulerRunning ? 0 : 1, via: "page" }).catch((e) => console.error("[publish] sweep failed", e));
}
