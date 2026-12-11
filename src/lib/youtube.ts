import "server-only";
import { appUrl, driveFileStream } from "./drive";
import { getMedia } from "./data";
import { connectionFor, getConnection, saveConnection, type Connection } from "./connections";
import type { MediaItem, Post, PlatformTarget } from "./types";

/**
 * YouTube (Data API v3 + Analytics). Uses the same Google OAuth client as sign-in and Drive.
 * Each profile group connects its own channel; Google's account picker lets you choose a Brand Account channel.
 * Access tokens last an hour and refresh automatically.
 */
export const youtubeConfigured = () => !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
export const youtubeRedirectUri = () => `${appUrl()}/api/youtube/callback`;
const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];
const API = "https://www.googleapis.com/youtube/v3";

export function youtubeAuthUrl(state: string) {
  const p = new URLSearchParams({
    client_id: process.env.AUTH_GOOGLE_ID!,
    redirect_uri: youtubeRedirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function oauth(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.AUTH_GOOGLE_ID!, client_secret: process.env.AUTH_GOOGLE_SECRET!, ...params }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || `Google sign-in failed (${res.status})`);
  return data as { access_token: string; refresh_token?: string; expires_in: number };
}

async function yt<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) },
    signal: init.signal ?? AbortSignal.timeout(50_000),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; errors?: { reason?: string }[] } };
  if (!res.ok || data.error) {
    const reason = data.error?.errors?.[0]?.reason;
    if (reason === "quotaExceeded") throw new Error("YouTube's daily API allowance is used up. It resets at midnight Pacific time.");
    throw new Error(data.error?.message || `YouTube ${res.status}`);
  }
  return data;
}

type Channel = { id: string; snippet: { title: string; customUrl?: string; thumbnails?: { default?: { url: string } } }; statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string; hiddenSubscriberCount?: boolean }; contentDetails?: { relatedPlaylists?: { uploads?: string } } };

/** Code -> tokens -> the channel the person picked. */
export async function youtubeAccountFromCode(code: string) {
  const t = await oauth({ code, grant_type: "authorization_code", redirect_uri: youtubeRedirectUri() });
  if (!t.refresh_token) throw new Error("Google didn't return a lasting sign-in. Remove FL Social Hub at myaccount.google.com/permissions and connect again.");
  const r = await yt<{ items?: Channel[] }>("/channels?part=snippet,statistics&mine=true", t.access_token);
  const ch = r.items?.[0];
  if (!ch) throw new Error("That Google account has no YouTube channel. Pick the account (or Brand Account) that owns the channel.");
  return {
    externalId: ch.id, name: ch.snippet.title, handle: ch.snippet.customUrl, picture: ch.snippet.thumbnails?.default?.url,
    token: t.access_token, refreshToken: t.refresh_token, expiresAt: new Date(Date.now() + t.expires_in * 1000).toISOString(),
  };
}

/** A working access token, refreshed when it's about to expire. */
export async function youtubeToken(c: Connection) {
  if (c.expiresAt && Date.parse(c.expiresAt) - Date.now() > 5 * 60_000) return c.token;
  if (!c.refreshToken) throw new Error("This YouTube channel needs reconnecting.");
  try {
    const t = await oauth({ grant_type: "refresh_token", refresh_token: c.refreshToken });
    const fresh = (await getConnection(c.id)) ?? c;
    await saveConnection({ ...fresh, token: t.access_token, expiresAt: new Date(Date.now() + t.expires_in * 1000).toISOString(), error: undefined, ...(t.refresh_token ? { refreshToken: t.refresh_token } : {}) });
    return t.access_token;
  } catch (e) {
    const msg = (e as Error).message;
    await saveConnection({ ...c, error: /invalid_grant|expired|revoked/i.test(msg) ? "Google's sign-in for this channel expired. Reconnect it in Profile groups." : msg });
    throw e;
  }
}

export async function youtubeChannel(c: Connection) {
  const t = await youtubeToken(c);
  return (await yt<{ items?: Channel[] }>(`/channels?part=statistics,contentDetails&id=${c.externalId}`, t)).items?.[0];
}

export type YouTubeVideo = { id: string; title: string; description: string; publishedAt: string; thumb?: string; views?: number; likes?: number; comments?: number };

/** The channel's most recent uploads with their numbers. */
export async function youtubeVideos(c: Connection, max = 40): Promise<YouTubeVideo[]> {
  const t = await youtubeToken(c);
  const ch = await youtubeChannel(c);
  const uploads = ch?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) return [];
  const list = await yt<{ items?: { contentDetails: { videoId: string } }[] }>(`/playlistItems?part=contentDetails&maxResults=${Math.min(50, max)}&playlistId=${uploads}`, t);
  const ids = (list.items ?? []).map((i) => i.contentDetails.videoId);
  if (!ids.length) return [];
  const vids = await yt<{ items?: { id: string; snippet: { title: string; description: string; publishedAt: string; thumbnails?: Record<string, { url: string }> }; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } }[] }>(
    `/videos?part=snippet,statistics&id=${ids.join(",")}`, t,
  );
  return (vids.items ?? []).map((v) => ({
    id: v.id, title: v.snippet.title, description: v.snippet.description, publishedAt: v.snippet.publishedAt,
    thumb: v.snippet.thumbnails?.high?.url ?? v.snippet.thumbnails?.medium?.url ?? v.snippet.thumbnails?.default?.url,
    views: Number(v.statistics?.viewCount ?? 0), likes: Number(v.statistics?.likeCount ?? 0), comments: Number(v.statistics?.commentCount ?? 0),
  }));
}

/** Daily views for the channel (YouTube Analytics), by date YYYY-MM-DD. */
export async function youtubeDailyViews(c: Connection, days: number) {
  const t = await youtubeToken(c);
  const end = new Date(); const start = new Date(Date.now() - days * 86400_000);
  const d = (x: Date) => x.toISOString().slice(0, 10);
  const r = await yt<{ rows?: [string, number][] }>(
    `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${d(start)}&endDate=${d(end)}&metrics=views&dimensions=day&sort=day`, t,
  ).catch((e) => { console.warn("[youtube] daily views failed", e); return { rows: [] as [string, number][] }; });
  return new Map((r.rows ?? []).map(([day, views]) => [day, Number(views)]));
}

export type YouTubeComment = { id: string; threadId: string; videoId: string; author: string; authorChannel?: string; text: string; publishedAt: string };

/** Recent top-level comments on the channel's videos. */
export async function youtubeComments(c: Connection, max = 50): Promise<YouTubeComment[]> {
  const t = await youtubeToken(c);
  const r = await yt<{ items?: { id: string; snippet: { videoId: string; topLevelComment: { id: string; snippet: { authorDisplayName: string; authorChannelId?: { value: string }; textOriginal: string; publishedAt: string } } } }[] }>(
    `/commentThreads?part=snippet&allThreadsRelatedToChannelId=${c.externalId}&maxResults=${Math.min(100, max)}&order=time&textFormat=plainText`, t,
  );
  return (r.items ?? []).map((i) => ({
    id: i.snippet.topLevelComment.id, threadId: i.id, videoId: i.snippet.videoId,
    author: i.snippet.topLevelComment.snippet.authorDisplayName, authorChannel: i.snippet.topLevelComment.snippet.authorChannelId?.value,
    text: i.snippet.topLevelComment.snippet.textOriginal, publishedAt: i.snippet.topLevelComment.snippet.publishedAt,
  }));
}

export async function replyYouTube(c: Connection, parentId: string, text: string) {
  const t = await youtubeToken(c);
  return yt("/comments?part=snippet", t, { method: "POST", body: JSON.stringify({ snippet: { parentId, textOriginal: text } }) });
}

/** Uploads the post's video to the group's channel (resumable upload, streamed from Drive). */
export async function publishYouTube(post: Post, target: PlatformTarget): Promise<{ url?: string }> {
  const c = await connectionFor("youtube", post.groupId);
  if (!c) throw new Error("This profile group has no YouTube channel connected. Connect one in Profile groups.");
  const t = await youtubeToken(c);
  const video = (await Promise.all(post.mediaIds.map(getMedia))).find((m): m is MediaItem => !!m && m.mimeType.startsWith("video/"));
  if (!video?.driveFileId) throw new Error("YouTube needs a video. Add one to this post.");
  const o = target.options ?? {};
  const short = o.format === "short";
  const title = String(o.title || post.title || "Untitled").slice(0, 100);
  const description = short ? `${(target.caption ?? post.caption ?? "").slice(0, 4800)}\n#Shorts`.trim() : (target.caption ?? post.caption ?? "").slice(0, 5000);
  const tags = typeof o.tags === "string" ? o.tags.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 30) : undefined;

  const start = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", "X-Upload-Content-Type": video.mimeType || "video/mp4", "X-Upload-Content-Length": String(video.size) },
    body: JSON.stringify({
      snippet: { title, description, ...(tags?.length ? { tags } : {}), categoryId: "29" }, // 29 = Nonprofits & Activism
      status: { privacyStatus: ["public", "unlisted", "private"].includes(String(o.visibility)) ? o.visibility : "public", selfDeclaredMadeForKids: !!o.madeForKids },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const uploadUrl = start.headers.get("location");
  if (!start.ok || !uploadUrl) throw new Error(`YouTube didn't start the upload (${start.status}): ${(await start.text()).slice(0, 200)}`);

  const file = await driveFileStream(video.driveFileId);
  if (!file.ok || !file.body) throw new Error(`Couldn't read the video from Google Drive (${file.status}).`);
  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": video.mimeType || "video/mp4", "Content-Length": String(video.size) },
    body: file.body,
    // @ts-expect-error Node fetch needs duplex for streamed bodies
    duplex: "half",
    signal: AbortSignal.timeout(280_000),
  });
  const out = (await put.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!put.ok || !out.id) throw new Error(`YouTube upload failed: ${out.error?.message ?? put.status}`);
  return { url: short ? `https://www.youtube.com/shorts/${out.id}` : `https://www.youtube.com/watch?v=${out.id}` };
}
