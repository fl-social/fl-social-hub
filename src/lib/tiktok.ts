import "server-only";
import { appUrl, driveFileStream } from "./drive";
import { getMedia, refreshUnderLock } from "./data";
import { connectionFor, getConnection, saveConnection, type Connection } from "./connections";
import type { MediaItem, Post, PlatformTarget } from "./types";

/**
 * TikTok (Login Kit + Content Posting API + Display API). Needs TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET.
 * Access tokens last 24 hours and are refreshed automatically with the 1-year refresh token.
 * Until TikTok audits the app, only sandbox test users can connect and posts go up as private ("only me").
 */
export const tiktokConfigured = () => !!(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET);
export const tiktokRedirectUri = () => `${appUrl()}/api/tiktok/callback`;
const API = "https://open.tiktokapis.com/v2";
const SCOPES = process.env.TIKTOK_SCOPES ?? "user.info.basic,user.info.profile,user.info.stats,video.list,video.publish,video.upload";

export function tiktokAuthUrl(state: string) {
  const u = new URL("https://www.tiktok.com/v2/auth/authorize/");
  u.searchParams.set("client_key", process.env.TIKTOK_CLIENT_KEY!);
  u.searchParams.set("scope", SCOPES);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", tiktokRedirectUri());
  u.searchParams.set("state", state);
  return u.toString();
}

type TokenResponse = { access_token: string; expires_in: number; refresh_token: string; refresh_expires_in: number; open_id: string; scope: string; error?: string; error_description?: string };

async function token(params: Record<string, string>) {
  const res = await fetch(`${API}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_KEY!, client_secret: process.env.TIKTOK_CLIENT_SECRET!, ...params }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || data.error || !data.access_token) throw new Error(data.error_description || data.error || `TikTok sign-in failed (${res.status})`);
  return data;
}

/** Calls the TikTok API; throws TikTok's own error message. */
async function api<T>(path: string, accessToken: string, body?: object, method: "GET" | "POST" = body ? "POST" : "GET"): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": "application/json; charset=UTF-8" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(50_000),
  });
  const data = (await res.json().catch(() => ({}))) as { data?: T; error?: { code?: string; message?: string } };
  if (!res.ok || (data.error?.code && data.error.code !== "ok")) throw new Error(data.error?.message || data.error?.code || `TikTok ${res.status}`);
  return data.data as T;
}

type UserInfo = { user: { open_id: string; display_name?: string; username?: string; avatar_url?: string; follower_count?: number; likes_count?: number; video_count?: number; profile_deep_link?: string } };

/** Code -> tokens -> profile. */
export async function tiktokAccountFromCode(code: string) {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: tiktokRedirectUri() });
  const info = await api<UserInfo>("/user/info/?fields=open_id,display_name,username,avatar_url", t.access_token);
  return {
    externalId: t.open_id,
    username: info.user.username,
    name: info.user.display_name,
    picture: info.user.avatar_url,
    token: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    refreshExpiresAt: new Date(Date.now() + t.refresh_expires_in * 1000).toISOString(),
  };
}

const tiktokFresh = (c: Pick<Connection, "expiresAt">) => !!c.expiresAt && Date.parse(c.expiresAt) - Date.now() > 10 * 60_000;

/** A working access token for this account, refreshing it (and saving) when it's about to expire. */
export async function tiktokToken(c: Connection) {
  if (tiktokFresh(c)) return c.token;
  if (!c.refreshToken) throw new Error("This TikTok account needs reconnecting.");
  // One refresh at a time across server instances: TikTok may retire a refresh token once it's used.
  return refreshUnderLock(c.id, () => refreshTikTok(c), async () => {
    const now = await getConnection(c.id);
    return now && tiktokFresh(now) ? now.token : null;
  });
}

async function refreshTikTok(stale: Connection) {
  // Use the newest saved refresh token (another instance may have rotated it).
  const c = (await getConnection(stale.id)) ?? stale;
  if (!c.refreshToken) throw new Error("This TikTok account needs reconnecting.");
  try {
    const t = await token({ grant_type: "refresh_token", refresh_token: c.refreshToken });
    const fresh = (await getConnection(c.id)) ?? c;
    await saveConnection({
      ...fresh, token: t.access_token, refreshToken: t.refresh_token, error: undefined,
      expiresAt: new Date(Date.now() + t.expires_in * 1000).toISOString(),
      refreshExpiresAt: new Date(Date.now() + t.refresh_expires_in * 1000).toISOString(),
    });
    return t.access_token;
  } catch (e) {
    await saveConnection({ ...c, error: `Reconnect this TikTok account: ${(e as Error).message}` });
    throw e;
  }
}

export async function tiktokUser(c: Connection) {
  return (await api<UserInfo>("/user/info/?fields=open_id,display_name,username,avatar_url,follower_count,likes_count,video_count", await tiktokToken(c))).user;
}

export type TikTokVideo = {
  id: string; title?: string; video_description?: string; create_time: number; cover_image_url?: string; share_url?: string; embed_link?: string;
  view_count?: number; like_count?: number; comment_count?: number; share_count?: number; duration?: number;
};

/** The account's most recent videos (up to `max`). */
export async function tiktokVideos(c: Connection, max = 40) {
  const t = await tiktokToken(c);
  const out: TikTokVideo[] = [];
  let cursor: number | undefined;
  while (out.length < max) {
    const r = await api<{ videos: TikTokVideo[]; cursor: number; has_more: boolean }>(
      "/video/list/?fields=id,title,video_description,create_time,cover_image_url,share_url,embed_link,view_count,like_count,comment_count,share_count,duration",
      t, { max_count: 20, ...(cursor ? { cursor } : {}) },
    );
    out.push(...(r.videos ?? []));
    if (!r.has_more) break;
    cursor = r.cursor;
  }
  return out.slice(0, max);
}

const PRIVACY: Record<string, string> = { public: "PUBLIC_TO_EVERYONE", friends: "MUTUAL_FOLLOW_FRIENDS", private: "SELF_ONLY" };
const CHUNK = 10 * 1024 * 1024;

/** Uploads the post's video to the group's TikTok account (Direct Post). */
export async function publishTikTok(post: Post, target: PlatformTarget): Promise<{ url?: string }> {
  const c = await connectionFor("tiktok", post.groupId);
  if (!c) throw new Error("This profile group has no TikTok account connected. Connect one in Profile groups.");
  const t = await tiktokToken(c);
  const video = (await Promise.all(post.mediaIds.map(getMedia))).find((m): m is MediaItem => !!m && m.mimeType.startsWith("video/"));
  if (!video?.driveFileId) throw new Error("TikTok needs a video. Add one to this post.");

  // TikTok decides which privacy levels this account may use (sandbox apps: only "only me").
  const creator = await api<{ privacy_level_options: string[]; comment_disabled?: boolean; duet_disabled?: boolean; stitch_disabled?: boolean; max_video_post_duration_sec?: number }>(
    "/post/publish/creator_info/query/", t, {},
  );
  const wanted = PRIVACY[String(target.options?.privacy ?? "public")] ?? "PUBLIC_TO_EVERYONE";
  const privacy = creator.privacy_level_options.includes(wanted) ? wanted : creator.privacy_level_options.includes("SELF_ONLY") ? "SELF_ONLY" : creator.privacy_level_options[0];
  if (video.durationMs && creator.max_video_post_duration_sec && video.durationMs / 1000 > creator.max_video_post_duration_sec) {
    throw new Error(`This account can post videos up to ${creator.max_video_post_duration_sec} seconds; this one is ${Math.round(video.durationMs / 1000)}.`);
  }

  const size = video.size;
  const chunks = Math.max(1, Math.floor(size / CHUNK));
  const init = await api<{ publish_id: string; upload_url: string }>("/post/publish/video/init/", t, {
    post_info: {
      title: (target.caption ?? post.caption ?? "").slice(0, 2200),
      privacy_level: privacy,
      disable_comment: target.options?.allowComments === false || !!creator.comment_disabled,
      disable_duet: target.options?.allowDuet === false || !!creator.duet_disabled,
      disable_stitch: target.options?.allowStitch === false || !!creator.stitch_disabled,
    },
    source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunks === 1 ? size : CHUNK, total_chunk_count: chunks },
  });

  // Stream the file from Drive to TikTok in chunks (the last chunk takes the remainder).
  const res = await driveFileStream(video.driveFileId);
  if (!res.ok || !res.body) throw new Error(`Couldn't read the video from Google Drive (${res.status}).`);
  const reader = res.body.getReader();
  // Pieces read from Drive, joined once per chunk (not copied on every read).
  let pieces: Uint8Array[] = [];
  let have = 0;
  let sent = 0;
  for (let i = 0; i < chunks; i++) {
    const want = i === chunks - 1 ? size - sent : CHUNK;
    while (have < want) {
      const { value, done } = await reader.read();
      if (done) break;
      pieces.push(value);
      have += value.length;
    }
    const joined = new Uint8Array(have);
    let at = 0;
    for (const p of pieces) { joined.set(p, at); at += p.length; }
    const part = joined.subarray(0, Math.min(want, have));
    const rest = joined.subarray(part.length);
    pieces = rest.length ? [rest] : [];
    have = rest.length;
    const put = await fetch(init.upload_url, {
      method: "PUT",
      headers: { "Content-Type": video.mimeType || "video/mp4", "Content-Length": String(part.length), "Content-Range": `bytes ${sent}-${sent + part.length - 1}/${size}` },
      body: part,
      signal: AbortSignal.timeout(50_000),
    });
    if (!put.ok) throw new Error(`TikTok didn't accept the upload (${put.status}).`);
    sent += part.length;
  }

  // TikTok processes the video after upload; wait briefly for it to go live.
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const s = await api<{ status: string; fail_reason?: string; publicaly_available_post_id?: string[] }>("/post/publish/status/fetch/", t, { publish_id: init.publish_id });
    if (s.status === "FAILED") throw new Error(`TikTok couldn't publish the video: ${s.fail_reason ?? "unknown reason"}.`);
    if (s.status === "PUBLISH_COMPLETE") {
      const id = s.publicaly_available_post_id?.[0];
      return { url: id && c.handle ? `https://www.tiktok.com/${c.handle}/video/${id}` : c.url };
    }
  }
  // Still processing: it'll appear on the account shortly.
  return { url: c.url };
}
