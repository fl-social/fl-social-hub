import "server-only";
import { db } from "./db";
import { baseFor, graph } from "./meta";
import { getConnection, listConnections, saveConnection, type Connection } from "./connections";

/**
 * Channel analytics from connected Facebook Pages and Instagram accounts:
 * - one "day" doc per account per day (followers snapshot, reach)
 * - one "posts" doc per account with its recent posts and their numbers
 * Each Meta metric is fetched on its own and skipped if Meta doesn't offer it for that account,
 * so one retired or unavailable metric never blocks the rest.
 */
export interface ChannelDay {
  id: string;
  conn: string;
  platform: string;
  date: string; // YYYY-MM-DD
  followers?: number;
  reach?: number;
}
export interface ChannelPost {
  id: string;
  caption: string;
  permalink?: string;
  date: string; // ISO
  likes: number;
  comments: number;
  shares: number;
  views?: number;
  reach?: number;
  /** Picture for previews (Meta's CDN link; refreshed with each sync). */
  image?: string;
  /** All pictures of an album or carousel (first one is `image`). */
  images?: string[];
  /** Embeddable player (TikTok). */
  embed?: string;
  /** Playable video link for video posts and reels (Meta's CDN; refreshed with each sync). */
  video?: string;
  /** e.g. photo, video, reel, carousel */
  type?: string;
}
/** One account's daily numbers, keyed by date (YYYY-MM-DD). */
export interface ChannelSeries { id: string; conn: string; platform: string; days: Record<string, { followers?: number; reach?: number }> }
export interface ChannelPosts { id: string; conn: string; platform: string; posts: ChannelPost[]; updatedAt: string }

const FIRST_DAYS = 60;
/** Platforms whose numbers are fetched. */
export const SYNCED = ["facebook", "instagram", "tiktok", "youtube", "pinterest"];
/** Bump when the stored data gains fields, so every account refetches once (2 = post images, 3 = videos, 4 = albums, 5 = one record per account). */
const STATS_VERSION = 5;
const EVERY_MS = 6 * 3600_000;
const day = (d: Date) => d.toISOString().slice(0, 10);
const quiet = <T,>(p: Promise<T>) => p.catch((e) => { console.warn("[channels] insights unavailable", (e as Error)?.message ?? e); return undefined; });

type Series = { data?: { name: string; values?: { value: number | Record<string, number>; end_time: string }[] }[] };
const num = (v: unknown) => (typeof v === "number" ? v : v && typeof v === "object" ? Object.values(v as Record<string, number>).reduce((a, b) => a + (b || 0), 0) : 0);

/** Daily values for one metric between two dates (Meta allows up to ~30 days per call). */
async function daily(c: Connection, metric: string, sinceDays: number) {
  const out = new Map<string, number>();
  const now = Math.floor(Date.now() / 1000);
  // Meta returns at most 30 days per request, so walk back in 30-day windows.
  for (let back = 0; back < sinceDays; back += 30) {
    const until = now - back * 86400;
    const since = until - Math.min(30, sinceDays - back) * 86400;
    const r = await quiet(graph<Series>(`${c.externalId}/insights`, { access_token: c.token, metric, period: "day", since: String(since), until: String(until) }, "GET", baseFor(c)));
    for (const v of r?.data?.[0]?.values ?? []) out.set(day(new Date(Date.parse(v.end_time) - 86400_000)), num(v.value));
    if (!r) break;
  }
  return out;
}

async function syncFacebook(c: Connection, sinceDays: number) {
  const info = await graph<{ followers_count?: number; fan_count?: number }>(c.externalId, { access_token: c.token, fields: "followers_count,fan_count" });
  const reach = await daily(c, "page_impressions_unique", sinceDays);
  const posts = await graph<{ data: { id: string; message?: string; created_time: string; permalink_url?: string; full_picture?: string; status_type?: string; attachments?: { data?: { media_type?: string; media?: { source?: string; image?: { src?: string } }; subattachments?: { data?: { media?: { image?: { src?: string } } }[] } }[] }; likes?: { summary?: { total_count: number } }; comments?: { summary?: { total_count: number } }; shares?: { count: number } }[] }>(
    `${c.externalId}/published_posts`,
    { access_token: c.token, limit: "50", fields: "id,message,created_time,permalink_url,full_picture,status_type,attachments{media_type,media{source,image{src}},subattachments.limit(20){media{image{src}}}},likes.summary(true).limit(0),comments.summary(true).limit(0),shares" },
  );
  const list: ChannelPost[] = [];
  for (const p of posts.data ?? []) {
    const ins = await quiet(graph<Series>(`${p.id}/insights`, { access_token: c.token, metric: "post_impressions_unique" }));
    list.push({
      id: p.id, caption: (p.message ?? "").slice(0, 280), permalink: p.permalink_url, date: new Date(p.created_time).toISOString(),
      likes: p.likes?.summary?.total_count ?? 0, comments: p.comments?.summary?.total_count ?? 0, shares: p.shares?.count ?? 0,
      reach: ins?.data?.[0]?.values?.[0] ? num(ins.data[0].values[0].value) : undefined,
      image: p.full_picture,
      video: p.attachments?.data?.find((x) => x.media?.source)?.media?.source,
      images: (() => {
        const subs = (p.attachments?.data ?? []).flatMap((x) => x.subattachments?.data ?? []).map((x) => x.media?.image?.src).filter((x): x is string => !!x);
        return subs.length > 1 ? subs : undefined;
      })(),
      type: p.status_type?.includes("video") || p.attachments?.data?.some((x) => x.media_type === "video") ? "video"
        : p.attachments?.data?.some((x) => (x.subattachments?.data?.length ?? 0) > 1) ? "album" : p.full_picture ? "photo" : "text",
    });
  }
  return { followers: info.followers_count ?? info.fan_count, reach, posts: list };
}

async function syncInstagram(c: Connection, sinceDays: number) {
  const B = baseFor(c);
  const info = await graph<{ followers_count?: number }>(c.externalId, { access_token: c.token, fields: "followers_count,media_count" }, "GET", B);
  const reach = await daily(c, "reach", sinceDays);
  const media = await graph<{ data: { id: string; caption?: string; timestamp: string; permalink?: string; like_count?: number; comments_count?: number; media_product_type?: string; media_type?: string; media_url?: string; thumbnail_url?: string; children?: { data?: { media_type?: string; media_url?: string; thumbnail_url?: string }[] } }[] }>(
    `${c.externalId}/media`,
    { access_token: c.token, limit: "50", fields: "id,caption,timestamp,permalink,like_count,comments_count,media_product_type,media_type,media_url,thumbnail_url,children{media_type,media_url,thumbnail_url}" },
    "GET", B,
  );
  const list: ChannelPost[] = [];
  for (const m of media.data ?? []) {
    const ins = await quiet(graph<Series>(`${m.id}/insights`, { access_token: c.token, metric: "views,reach,shares" }, "GET", B));
    const get = (n: string) => { const s = ins?.data?.find((d) => d.name === n); return s?.values?.[0] ? num(s.values[0].value) : undefined; };
    list.push({
      id: m.id, caption: (m.caption ?? "").slice(0, 280), permalink: m.permalink, date: new Date(m.timestamp).toISOString(),
      likes: m.like_count ?? 0, comments: m.comments_count ?? 0, shares: get("shares") ?? 0, views: get("views"), reach: get("reach"),
      image: m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url,
      video: m.media_type === "VIDEO" ? m.media_url : undefined,
      images: m.children?.data?.length ? m.children.data.map((x) => (x.media_type === "VIDEO" ? x.thumbnail_url : x.media_url)).filter((x): x is string => !!x) : undefined,
      type: m.media_product_type === "REELS" ? "reel" : m.media_type === "CAROUSEL_ALBUM" ? "carousel" : m.media_type === "VIDEO" ? "video" : "photo",
    });
  }
  return { followers: info.followers_count, reach, posts: list };
}

async function syncTikTokAccount(c: Connection) {
  const { tiktokUser, tiktokVideos } = await import("./tiktok");
  const user = await tiktokUser(c);
  const videos = await tiktokVideos(c, 40);
  return {
    followers: user.follower_count,
    reach: new Map<string, number>(),
    posts: videos.map((v): ChannelPost => ({
      id: v.id, caption: (v.title || v.video_description || "").slice(0, 280), permalink: v.share_url, date: new Date(v.create_time * 1000).toISOString(),
      likes: v.like_count ?? 0, comments: v.comment_count ?? 0, shares: v.share_count ?? 0, views: v.view_count,
      image: v.cover_image_url, embed: v.embed_link, type: "video",
    })),
  };
}

async function syncYouTubeAccount(c: Connection) {
  const { youtubeChannel, youtubeVideos } = await import("./youtube");
  const ch = await youtubeChannel(c);
  const videos = await youtubeVideos(c, 40);
  return {
    followers: ch?.statistics?.hiddenSubscriberCount ? undefined : Number(ch?.statistics?.subscriberCount ?? 0),
    reach: new Map<string, number>(),
    posts: videos.map((v): ChannelPost => ({
      id: v.id, caption: (v.title + (v.description ? `\n${v.description}` : "")).slice(0, 280), permalink: `https://www.youtube.com/watch?v=${v.id}`,
      date: new Date(v.publishedAt).toISOString(), likes: v.likes ?? 0, comments: v.comments ?? 0, shares: 0, views: v.views,
      image: v.thumb, embed: `https://www.youtube.com/embed/${v.id}`, type: "video",
    })),
  };
}

async function syncPinterestAccount(c: Connection) {
  const { pinterestAccount, pinterestPins } = await import("./pinterest");
  const [me, pins] = await Promise.all([pinterestAccount(c), pinterestPins(c, 40)]);
  return {
    followers: me.follower_count,
    reach: new Map<string, number>(),
    posts: pins.map((p): ChannelPost => {
      const m = p.pin_metrics?.all_time;
      const img = p.media?.images?.["600x"]?.url ?? p.media?.images?.["400x300"]?.url ?? Object.values(p.media?.images ?? {})[0]?.url;
      return {
        id: p.id, caption: [p.title, p.description].filter(Boolean).join("\n").slice(0, 280), permalink: `https://www.pinterest.com/pin/${p.id}/`,
        date: new Date(p.created_at).toISOString(), likes: m?.reaction ?? 0, comments: m?.comment ?? 0, shares: m?.save ?? 0,
        views: m?.impression, image: img, type: "pin",
      };
    }),
  };
}

/** Fetches one account's numbers now. */
export async function syncChannel(c: Connection) {
  const store = await db();
  // Full history until an account has it (also when FIRST_DAYS grows); afterwards just the last few days.
  const sinceDays = c.statsAt && (c.statsDays ?? 0) >= FIRST_DAYS ? 3 : FIRST_DAYS;
  try {
    const r = c.platform === "facebook" ? await syncFacebook(c, sinceDays) : c.platform === "tiktok" ? await syncTikTokAccount(c) : c.platform === "youtube" ? await syncYouTubeAccount(c) : c.platform === "pinterest" ? await syncPinterestAccount(c) : await syncInstagram(c, sinceDays);
    // One record per account holds its whole daily history (cheap to read on the free tier).
    const today = day(new Date());
    const sid = `days_${c.id}`.replace(/[/:]/g, "_");
    const prev = await store.get<ChannelSeries>("channels", sid);
    const days = { ...(prev?.days ?? {}) };
    for (const d of new Set([...r.reach.keys(), today])) {
      days[d] = { ...(days[d] ?? {}), ...(r.reach.has(d) ? { reach: r.reach.get(d) } : {}), ...(d === today && r.followers !== undefined ? { followers: r.followers } : {}) };
    }
    // Keep about 400 days.
    for (const d of Object.keys(days).sort().slice(0, -400)) delete days[d];
    await store.put("channels", sid, { id: sid, conn: c.id, platform: c.platform, days } satisfies ChannelSeries);
    const pid = `posts_${c.id}`.replace(/[/:]/g, "_");
    await store.put("channels", pid, { id: pid, conn: c.id, platform: c.platform, posts: r.posts, updatedAt: new Date().toISOString() } satisfies ChannelPosts);
    await saveConnection({ ...((await getConnection(c.id)) ?? c), statsAt: new Date().toISOString(), statsDays: Math.max(c.statsDays ?? 0, sinceDays), statsVersion: STATS_VERSION, statsError: undefined });
  } catch (e) {
    await saveConnection({ ...((await getConnection(c.id)) ?? c), statsError: (e as Error).message.slice(0, 300) });
  }
}

/**
 * Refreshes accounts whose numbers are older than 6 hours (or never fetched), stalest first.
 * `max` caps how many accounts one call does and `until` (ms since epoch) stops starting new ones,
 * so a busy run fits in its time limit; the rest are picked up next time.
 */
export async function syncChannels(force = false, opts: { max?: number; until?: number } = {}) {
  await (await import("./connections")).repairConnections().catch((e) => console.warn("[channels] repairConnections failed", e));
  const due = (await listConnections())
    .filter((c) => SYNCED.includes(c.platform))
    .filter((c) => force || !(c.statsAt && (c.statsDays ?? 0) >= FIRST_DAYS && (c.statsVersion ?? 1) >= STATS_VERSION && Date.now() - Date.parse(c.statsAt) < EVERY_MS))
    .sort((a, b) => (a.statsAt ?? "").localeCompare(b.statsAt ?? ""));
  let n = 0;
  for (const c of due) {
    if (opts.max !== undefined && n >= opts.max) break;
    if (opts.until && Date.now() > opts.until) break;
    await syncChannel(c);
    n++;
  }
  return n;
}

let last = 0;
export async function syncChannelsSoon() {
  if (Date.now() - last < 30 * 60_000) return;
  last = Date.now();
  await syncChannels().catch((e) => console.error("[channel-sync]", e));
}

export async function listChannelData() {
  const all = await (await db()).list<ChannelSeries | ChannelPosts>("channels");
  return {
    days: all.filter((x): x is ChannelSeries => "days" in x).flatMap((s) =>
      Object.entries(s.days).map(([date, v]): ChannelDay => ({ id: `${s.conn}|${date}`, conn: s.conn, platform: s.platform, date, ...v })),
    ),
    posts: all.filter((x): x is ChannelPosts => "posts" in x),
  };
}

/** Each group's recent posts per platform (time + likes/comments/shares), for "Best times to post". */
export async function postingHistory() {
  const [conns, data] = await Promise.all([listConnections(), listChannelData()]);
  const out: Record<string, Record<string, { at: string; score: number }[]>> = {};
  for (const doc of data.posts) {
    const c = conns.find((x) => x.id === doc.conn);
    if (!c) continue;
    for (const g of c.groups) {
      const byPlatform = (out[g] ??= {});
      byPlatform[c.platform] = [...(byPlatform[c.platform] ?? []), ...doc.posts.map((p) => ({ at: p.date, score: p.likes + p.comments + p.shares }))];
    }
  }
  return out;
}
