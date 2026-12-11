import "server-only";
import { appUrl } from "./drive";
import { getMedia, refreshUnderLock } from "./data";
import { connectionFor, getConnection, saveConnection, type Connection } from "./connections";
import { publicMediaUrl } from "./public-media";
import type { MediaItem, Post, PlatformTarget } from "./types";

/**
 * Pinterest API v5. Needs PINTEREST_APP_ID and PINTEREST_APP_SECRET.
 * Access tokens last 30 days and refresh automatically with the refresh token.
 */
export const pinterestConfigured = () => !!(process.env.PINTEREST_APP_ID && process.env.PINTEREST_APP_SECRET);
export const pinterestRedirectUri = () => `${appUrl()}/api/pinterest/callback`;
const API = "https://api.pinterest.com/v5";
const SCOPES = "boards:read,boards:write,pins:read,pins:write,user_accounts:read";

export function pinterestAuthUrl(state: string) {
  const u = new URL("https://www.pinterest.com/oauth/");
  u.searchParams.set("client_id", process.env.PINTEREST_APP_ID!);
  u.searchParams.set("redirect_uri", pinterestRedirectUri());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", SCOPES);
  u.searchParams.set("state", state);
  return u.toString();
}

async function token(params: Record<string, string>) {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${process.env.PINTEREST_APP_ID}:${process.env.PINTEREST_APP_SECRET}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; refresh_token_expires_in?: number; message?: string };
  if (!res.ok || !data.access_token) throw new Error(data.message || `Pinterest sign-in failed (${res.status})`);
  return data as { access_token: string; refresh_token?: string; expires_in: number; refresh_token_expires_in?: number };
}

async function api<T>(path: string, accessToken: string, body?: object): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(50_000),
  });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; code?: number };
  if (!res.ok) throw new Error((data as { message?: string }).message || `Pinterest ${res.status}`);
  return data;
}

type Account = { username: string; business_name?: string; profile_image?: string; follower_count?: number; pin_count?: number; monthly_views?: number };

export async function pinterestAccountFromCode(code: string) {
  const t = await token({ grant_type: "authorization_code", code, redirect_uri: pinterestRedirectUri() });
  const me = await api<Account>("/user_account", t.access_token);
  return {
    externalId: me.username, name: me.business_name || me.username, username: me.username, picture: me.profile_image,
    token: t.access_token, refreshToken: t.refresh_token, expiresAt: new Date(Date.now() + t.expires_in * 1000).toISOString(),
  };
}

const pinterestFresh = (c: Pick<Connection, "expiresAt">) => !!c.expiresAt && Date.parse(c.expiresAt) - Date.now() > 24 * 3600_000;

export async function pinterestToken(c: Connection) {
  if (pinterestFresh(c)) return c.token;
  if (!c.refreshToken) throw new Error("This Pinterest account needs reconnecting.");
  // One refresh at a time across server instances, so a used-up refresh token is never saved over a new one.
  return refreshUnderLock(c.id, () => refreshPinterest(c), async () => {
    const now = await getConnection(c.id);
    return now && pinterestFresh(now) ? now.token : null;
  });
}

async function refreshPinterest(stale: Connection) {
  const c = (await getConnection(stale.id)) ?? stale;
  if (!c.refreshToken) throw new Error("This Pinterest account needs reconnecting.");
  try {
    const t = await token({ grant_type: "refresh_token", refresh_token: c.refreshToken });
    const fresh = (await getConnection(c.id)) ?? c;
    await saveConnection({ ...fresh, token: t.access_token, expiresAt: new Date(Date.now() + t.expires_in * 1000).toISOString(), error: undefined, ...(t.refresh_token ? { refreshToken: t.refresh_token } : {}) });
    return t.access_token;
  } catch (e) {
    await saveConnection({ ...c, error: `Reconnect this Pinterest account: ${(e as Error).message}` });
    throw e;
  }
}

export async function pinterestAccount(c: Connection) {
  return api<Account>("/user_account", await pinterestToken(c));
}

export type Pin = { id: string; title?: string; description?: string; created_at: string; link?: string; media?: { images?: Record<string, { url: string }> }; pin_metrics?: { all_time?: { impression?: number; save?: number; pin_click?: number; outbound_click?: number; reaction?: number; comment?: number } } };

export async function pinterestPins(c: Connection, max = 40): Promise<Pin[]> {
  const t = await pinterestToken(c);
  const r = await api<{ items: Pin[] }>(`/pins?page_size=${Math.min(100, max)}&pin_metrics=true`, t)
    .catch(() => api<{ items: Pin[] }>(`/pins?page_size=${Math.min(100, max)}`, t));
  return r.items ?? [];
}

/** Creates a Pin on the chosen board (by name; the first board when none is set) from the post's first image. */
export async function publishPinterest(post: Post, target: PlatformTarget): Promise<{ url?: string }> {
  const c = await connectionFor("pinterest", post.groupId);
  if (!c) throw new Error("This profile group has no Pinterest account connected. Connect one in Profile groups.");
  const t = await pinterestToken(c);
  const image = (await Promise.all(post.mediaIds.map(getMedia))).find((m): m is MediaItem => !!m && m.mimeType.startsWith("image/"));
  if (!image) throw new Error("Pinterest needs a picture. Add one to this post (video Pins aren't supported yet).");
  const boards = (await api<{ items: { id: string; name: string }[] }>("/boards?page_size=100", t)).items ?? [];
  const wanted = String(target.options?.board ?? "").trim().toLowerCase();
  const board = boards.find((b) => b.name.toLowerCase() === wanted) ?? (wanted ? undefined : boards[0]);
  if (!board) throw new Error(wanted ? `There's no Pinterest board called "${target.options?.board}". Check the name, or create the board first.` : "This Pinterest account has no boards yet. Create one on Pinterest first.");
  const link = typeof target.options?.link === "string" && /^https:\/\//.test(target.options.link) ? target.options.link : undefined;
  const pin = await api<{ id: string }>("/pins", t, {
    board_id: board.id,
    title: String(target.options?.pinTitle || post.title || "").slice(0, 100) || undefined,
    description: (target.caption ?? post.caption ?? "").slice(0, 500) || undefined,
    ...(link ? { link } : {}),
    media_source: { source_type: "image_url", url: publicMediaUrl(image.id, { jpeg: true }) },
  });
  return { url: `https://www.pinterest.com/pin/${pin.id}/` };
}
