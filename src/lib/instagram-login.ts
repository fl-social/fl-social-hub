import "server-only";
import { appUrl } from "./drive";
import { IG_GRAPH, MetaError } from "./meta";
import { listConnections, saveConnection } from "./connections";

/**
 * Instagram API with Instagram Login: connect an Instagram professional account directly,
 * without a Facebook Page. Needs INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET (from the
 * Instagram product of the same Meta app). Tokens last 60 days and are renewed automatically.
 */
export const igLoginConfigured = () => !!(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET);
export const igRedirectUri = () => `${appUrl()}/api/instagram/callback`;

const SCOPES = (
  process.env.INSTAGRAM_SCOPES ??
  "instagram_business_basic,instagram_business_content_publish,instagram_business_manage_comments,instagram_business_manage_messages,instagram_business_manage_insights"
);

export function igAuthUrl(state: string) {
  const u = new URL("https://www.instagram.com/oauth/authorize");
  u.searchParams.set("client_id", process.env.INSTAGRAM_APP_ID!);
  u.searchParams.set("redirect_uri", igRedirectUri());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", SCOPES);
  u.searchParams.set("state", state);
  u.searchParams.set("enable_fb_login", "0");
  return u.toString();
}

async function json<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number } | string; error_message?: string };
  const err = typeof data.error === "string" ? data.error_message ?? data.error : data.error?.message ?? data.error_message;
  if (!res.ok || err) throw new MetaError(typeof data.error === "object" ? data.error.code : undefined, err ?? `Instagram ${res.status}`);
  return data;
}

/** Code -> long-lived (60-day) token -> the account's profile. */
export async function igAccountFromCode(code: string) {
  const body = new URLSearchParams({
    client_id: process.env.INSTAGRAM_APP_ID!, client_secret: process.env.INSTAGRAM_APP_SECRET!,
    grant_type: "authorization_code", redirect_uri: igRedirectUri(), code: code.replace(/#_$/, ""),
  });
  const raw = await json<{ access_token?: string; data?: { access_token: string }[] }>(
    await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body, signal: AbortSignal.timeout(30_000) }),
  );
  const short = raw.access_token ?? raw.data?.[0]?.access_token;
  if (!short) throw new Error("Instagram didn't return a sign-in token.");
  const long = await json<{ access_token: string; expires_in: number }>(
    await fetch(`https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: process.env.INSTAGRAM_APP_SECRET!, access_token: short })}`, { signal: AbortSignal.timeout(30_000) }),
  );
  const me = await json<{ user_id?: string; id: string; username: string; name?: string; profile_picture_url?: string; account_type?: string }>(
    await fetch(`${IG_GRAPH}/me?${new URLSearchParams({ fields: "user_id,username,name,profile_picture_url,account_type", access_token: long.access_token })}`, { signal: AbortSignal.timeout(30_000) }),
  );
  return {
    externalId: String(me.user_id ?? me.id),
    username: me.username,
    picture: me.profile_picture_url,
    token: long.access_token,
    expiresAt: new Date(Date.now() + (long.expires_in ?? 60 * 86400) * 1000).toISOString(),
  };
}

/** Renews Instagram Login tokens that expire within 20 days (run daily). Tokens must be at least a day old. */
export async function refreshInstagramTokens() {
  let renewed = 0;
  for (const c of await listConnections()) {
    if (c.via !== "instagram" || !c.expiresAt) continue;
    const left = Date.parse(c.expiresAt) - Date.now();
    if (left > 20 * 86400_000 || Date.now() - Date.parse(c.connectedAt) < 86400_000) continue;
    try {
      const r = await json<{ access_token: string; expires_in: number }>(
        await fetch(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: c.token })}`, { signal: AbortSignal.timeout(30_000) }),
      );
      await saveConnection({ ...c, token: r.access_token, expiresAt: new Date(Date.now() + r.expires_in * 1000).toISOString(), error: undefined });
      renewed++;
    } catch (e) {
      await saveConnection({ ...c, error: `Couldn't renew the Instagram sign-in: ${(e as Error).message}. Reconnect it.` });
    }
  }
  return renewed;
}
