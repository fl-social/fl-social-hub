import "server-only";
import { appUrl } from "./drive";
import { getMedia } from "./data";
import { connectionFor, type Connection } from "./connections";
import { publicMediaUrl } from "./public-media";
import type { MediaItem, Post, PlatformTarget } from "./types";

/**
 * Facebook Pages + Instagram professional accounts through the Meta Graph API (free).
 * One Facebook sign-in returns every Page the person manages and the Instagram account linked to each.
 * Needs META_APP_ID and META_APP_SECRET (the "First Love Socials Connector" app).
 */
const V = process.env.META_GRAPH_VERSION ?? "v23.0";
const GRAPH = `https://graph.facebook.com/${V}`;
export const GRAPH_BASE = GRAPH;

export const metaConfigured = () => !!(process.env.META_APP_ID && process.env.META_APP_SECRET);
export const metaRedirectUri = () => `${appUrl()}/api/meta/callback`;

const SCOPES = (
  process.env.META_SCOPES ??
  "pages_show_list,pages_read_engagement,pages_manage_posts,business_management,instagram_basic,instagram_content_publish"
).split(",");

export function metaAuthUrl(state: string) {
  const u = new URL(`https://www.facebook.com/${V}/dialog/oauth`);
  u.searchParams.set("client_id", process.env.META_APP_ID!);
  u.searchParams.set("redirect_uri", metaRedirectUri());
  u.searchParams.set("state", state);
  // Business-type apps using "Facebook Login for Business" pass a configuration id instead of scopes.
  if (process.env.META_CONFIG_ID) u.searchParams.set("config_id", process.env.META_CONFIG_ID);
  else u.searchParams.set("scope", SCOPES.join(","));
  u.searchParams.set("response_type", "code");
  return u.toString();
}

export class MetaError extends Error {
  constructor(public code: number | undefined, message: string) { super(message); }
}

/** Instagram accounts connected with Instagram Login (no Facebook Page) use Instagram's own Graph host. */
export const IG_GRAPH = `https://graph.instagram.com/${V}`;
export const baseFor = (c: { via?: string }) => (c.via === "instagram" ? IG_GRAPH : GRAPH);

export async function graph<T>(path: string, params: Record<string, string | undefined> = {}, method: "GET" | "POST" = "GET", base = GRAPH): Promise<T> {
  const body = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]);
  const url = method === "GET" ? `${base}/${path}?${body}` : `${base}/${path}`;
  const res = await fetch(url, { method, ...(method === "POST" ? { body } : {}), signal: AbortSignal.timeout(50_000) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message: string; code?: number; error_user_msg?: string } };
  if (!res.ok || data.error) throw new MetaError(data.error?.code, data.error?.error_user_msg || data.error?.message || `Meta ${res.status}`);
  return data;
}

export interface MetaAccount {
  platform: "facebook" | "instagram";
  externalId: string;
  name: string;
  handle?: string;
  url: string;
  picture?: string;
  token: string;
  parentId?: string;
}

/** Code -> long-lived user token -> every Page (with a never-expiring Page token) and its Instagram account. */
export async function metaAccountsFromCode(code: string): Promise<MetaAccount[]> {
  const short = await graph<{ access_token: string }>("oauth/access_token", {
    client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET, redirect_uri: metaRedirectUri(), code,
  });
  const long = await graph<{ access_token: string }>("oauth/access_token", {
    grant_type: "fb_exchange_token", client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET, fb_exchange_token: short.access_token,
  });
  const pages = await graph<{ data: { id: string; name: string; access_token: string; link?: string; picture?: { data?: { url?: string } }; instagram_business_account?: { id: string; username?: string; profile_picture_url?: string } }[] }>(
    "me/accounts",
    { access_token: long.access_token, limit: "100", fields: "id,name,access_token,link,picture{url},instagram_business_account{id,username,profile_picture_url}" },
  );
  const out: MetaAccount[] = [];
  for (const p of pages.data) {
    out.push({ platform: "facebook", externalId: p.id, name: p.name, url: p.link ?? `https://facebook.com/${p.id}`, picture: p.picture?.data?.url, token: p.access_token });
    const ig = p.instagram_business_account;
    if (ig) out.push({
      platform: "instagram", externalId: ig.id, name: ig.username ? `@${ig.username}` : `${p.name} (Instagram)`, handle: ig.username ? `@${ig.username}` : undefined,
      url: ig.username ? `https://instagram.com/${ig.username}` : "https://instagram.com", picture: ig.profile_picture_url, token: p.access_token, parentId: p.id,
    });
  }
  return out;
}

const kind = (m: MediaItem) => (m.mimeType.startsWith("video/") ? "video" : m.mimeType.startsWith("image/") ? "image" : "other");
const loadMedia = async (post: Post) => (await Promise.all(post.mediaIds.map(getMedia))).filter((m): m is MediaItem => !!m);

async function account(platform: string, post: Post): Promise<Connection> {
  const c = await connectionFor(platform, post.groupId);
  if (!c) throw new Error(`This profile group has no ${platform === "facebook" ? "Facebook Page" : "Instagram account"} connected. Connect one in Profile groups.`);
  return c;
}

/** Facebook Page: text, photo(s) or a video. */
export async function publishFacebook(post: Post, target: PlatformTarget): Promise<{ url?: string }> {
  const page = await account("facebook", post);
  const text = (target.caption ?? post.caption ?? "").trim();
  const media = await loadMedia(post);
  const t = page.token;
  const video = media.find((m) => kind(m) === "video");
  if (target.options?.format === "story") return publishFacebookStory(page, media);
  if (video) {
    if (media.length > 1) throw new Error("Facebook takes one video per post. Remove the other media or post it by hand.");
    const r = await graph<{ id: string }>(`${page.externalId}/videos`, { access_token: t, file_url: publicMediaUrl(video.id), description: text }, "POST");
    return { url: `https://www.facebook.com/${page.externalId}/videos/${r.id}` };
  }
  const photos = media.filter((m) => kind(m) === "image");
  if (photos.length === 1) {
    const r = await graph<{ id: string; post_id?: string }>(`${page.externalId}/photos`, { access_token: t, url: publicMediaUrl(photos[0].id), caption: text }, "POST");
    return { url: `https://www.facebook.com/${r.post_id ?? r.id}` };
  }
  const attached: string[] = [];
  for (const p of photos.slice(0, 30)) {
    const r = await graph<{ id: string }>(`${page.externalId}/photos`, { access_token: t, url: publicMediaUrl(p.id), published: "false" }, "POST");
    attached.push(r.id);
  }
  if (!text && !attached.length) throw new Error("There's nothing to post: add a caption or media.");
  const params: Record<string, string> = { access_token: t, message: text };
  attached.forEach((id, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
  const r = await graph<{ id: string }>(`${page.externalId}/feed`, params, "POST");
  return { url: `https://www.facebook.com/${r.id}` };
}

/** Facebook Page Story: one photo or one video (vertical works best). */
async function publishFacebookStory(page: Connection, media: MediaItem[]): Promise<{ url?: string }> {
  const m = media.find((x) => kind(x) !== "other");
  if (!m) throw new Error("A Facebook Story needs a photo or video.");
  const t = page.token;
  if (kind(m) === "image") {
    const photo = await graph<{ id: string }>(`${page.externalId}/photos`, { access_token: t, url: publicMediaUrl(m.id), published: "false" }, "POST");
    const r = await graph<{ post_id?: string }>(`${page.externalId}/photo_stories`, { access_token: t, photo_id: photo.id }, "POST");
    return { url: r.post_id ? `https://www.facebook.com/${r.post_id}` : undefined };
  }
  const start = await graph<{ video_id: string; upload_url: string }>(`${page.externalId}/video_stories`, { access_token: t, upload_phase: "start" }, "POST");
  const up = await fetch(start.upload_url, { method: "POST", headers: { Authorization: `OAuth ${t}`, file_url: publicMediaUrl(m.id) }, signal: AbortSignal.timeout(50_000) });
  if (!up.ok) throw new Error(`Facebook couldn't fetch the video for the Story (${up.status}).`);
  const r = await graph<{ post_id?: string }>(`${page.externalId}/video_stories`, { access_token: t, upload_phase: "finish", video_id: start.video_id }, "POST");
  return { url: r.post_id ? `https://www.facebook.com/${r.post_id}` : undefined };
}

/**
 * Instagram is still processing a video it accepted. The publisher saves `container` on the target and
 * checks it again on the next run, rather than giving up and uploading the video all over again.
 */
export class StillProcessing extends Error {
  constructor(public container: string) { super("Instagram is still processing the video. Tables will check again shortly."); }
}

/** Waits for Instagram to finish processing a video container. */
async function ready(container: string, token: string, deadline: number, base = GRAPH, resumable = false) {
  for (;;) {
    const s = await graph<{ status_code: string; status?: string }>(container, { access_token: token, fields: "status_code,status" }, "GET", base);
    if (s.status_code === "FINISHED") return;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error(`Instagram couldn't process the media: ${s.status ?? s.status_code}`);
    if (Date.now() > deadline) {
      if (resumable) throw new StillProcessing(container);
      throw new Error("Instagram is still processing the video. Press Try again in a minute.");
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

async function finishInstagram(ig: Connection, container: string, base: string): Promise<{ url?: string }> {
  const published = await graph<{ id: string }>(`${ig.externalId}/media_publish`, { access_token: ig.token, creation_id: container }, "POST", base);
  const info = await graph<{ permalink?: string }>(published.id, { access_token: ig.token, fields: "permalink" }, "GET", base).catch(() => ({ permalink: undefined }));
  return { url: info.permalink };
}

/**
 * Instagram: single photo, Reel, carousel (2–10) or Story. Instagram needs media; JPEG photos only.
 * When a video takes longer than about 45 s to process, this throws StillProcessing with the container
 * id; called again with `igContainer` set on the target, it carries on from that container.
 */
export async function publishInstagram(post: Post, target: PlatformTarget & { igContainer?: string }): Promise<{ url?: string }> {
  const ig = await account("instagram", post);
  const t = ig.token;
  const B = baseFor(ig);
  if (target.igContainer) {
    // Resuming: check the container made last time (it stays valid for 24 hours).
    await ready(target.igContainer, t, Date.now() + 20_000, B, true);
    return finishInstagram(ig, target.igContainer, B);
  }
  const text = (target.caption ?? post.caption ?? "").trim();
  const format = String(target.options?.format ?? "post");
  const media = (await loadMedia(post)).filter((m) => kind(m) !== "other");
  if (!media.length) throw new Error("Instagram needs a photo or video.");
  // Instagram's API only takes JPEG: other image types are converted on the fly (see /api/m).
  for (const m of media) if (kind(m) === "image" && /heic|heif|svg|tiff/i.test(m.mimeType)) throw new Error(`Instagram can't take "${m.name}" (${m.mimeType.split("/")[1].toUpperCase()}). Use a JPG or PNG instead.`);
  const deadline = Date.now() + 45_000;
  const item = (m: MediaItem, extra: Record<string, string | undefined> = {}) =>
    graph<{ id: string }>(`${ig.externalId}/media`, {
      access_token: t,
      ...(kind(m) === "video" ? { media_type: format === "story" ? "STORIES" : extra.is_carousel_item ? "VIDEO" : "REELS", video_url: publicMediaUrl(m.id) } : { image_url: publicMediaUrl(m.id, { jpeg: true }), ...(format === "story" ? { media_type: "STORIES" } : {}) }),
      ...extra,
    }, "POST", B);

  let container: string;
  if (format === "story" || media.length === 1) {
    const m = media[0];
    container = (await item(m, format === "story" ? {} : { caption: text, ...(kind(m) === "video" ? { share_to_feed: target.options?.shareToFeed === false ? "false" : "true" } : {}) })).id;
    if (kind(m) === "video") await ready(container, t, deadline, B, true);
  } else {
    const children: string[] = [];
    for (const m of media.slice(0, 10)) {
      const c = (await item(m, { is_carousel_item: "true" })).id;
      if (kind(m) === "video") await ready(c, t, deadline, B);
      children.push(c);
    }
    container = (await graph<{ id: string }>(`${ig.externalId}/media`, { access_token: t, media_type: "CAROUSEL", children: children.join(","), caption: text }, "POST", B)).id;
    await ready(container, t, deadline, B, true);
  }
  return finishInstagram(ig, container, B);
}

/** Read-only health check of every Meta connection; records (or clears) each account's error. */
export async function checkMetaConnections() {
  const { listConnections, saveConnection } = await import("./connections");
  const out: { id: string; ok: boolean; error?: string }[] = [];
  for (const c of (await listConnections()).filter((c) => c.platform === "facebook" || c.platform === "instagram")) {
    let error: string | undefined;
    try {
      if (c.platform === "facebook") {
        const d = await graph<{ can_post?: boolean }>(c.externalId, { access_token: c.token, fields: "name,can_post" });
        if (d.can_post === false) error = "This Page doesn't allow the app to post.";
      } else {
        await graph(`${c.externalId}/content_publishing_limit`, { access_token: c.token, fields: "quota_usage" }, "GET", baseFor(c));
      }
    } catch (e) {
      error = (e as Error).message;
    }
    if (error !== c.error) await saveConnection({ ...c, error, checkedAt: new Date().toISOString() });
    else await saveConnection({ ...c, checkedAt: new Date().toISOString() });
    out.push({ id: c.id, ok: !error, error });
  }
  return out;
}
