import "server-only";
import { db } from "./db";
import { getGroup, listGroups, saveGroup } from "./groups";
import { sealToken, tryOpenToken } from "./crypto-tokens";

/**
 * An account Tables can act on (publish, read messages, read stats), e.g. a Facebook Page or
 * an Instagram professional account. One account can serve several profile groups.
 * Tokens stay on the server and are never sent to the browser.
 */
export interface Connection {
  /** `${platform}:${externalId}` */
  id: string;
  platform: string;
  externalId: string;
  name: string;
  handle?: string;
  url?: string;
  picture?: string;
  token: string;
  /** For Instagram: the Facebook Page it's linked to (the API works through the Page). */
  parentId?: string;
  groups: string[];
  connectedBy: string;
  connectedAt: string;
  /** Last problem using it (e.g. the token was revoked). */
  error?: string;
  checkedAt?: string;
  /** How it was connected: "facebook" (through a Page, default) or "instagram" (Instagram Login, no Page). */
  via?: "facebook" | "instagram";
  /** Inbox: last successful check for new comments/messages, and the last problem doing so. */
  syncedAt?: string;
  fullSyncAt?: string;
  syncError?: string;
  /** Analytics: last time its numbers were fetched, and the last problem doing so. */
  statsAt?: string;
  /** Webhooks: when this account was subscribed to send events, and the last problem doing so. */
  hooksAt?: string;
  hooksError?: string;
  /** How many days of history have been fetched. */
  statsDays?: number;
  statsVersion?: number;
  statsError?: string;
  /** Instagram Login tokens last 60 days and are renewed automatically before this time. */
  expiresAt?: string;
  /** TikTok: long-lived refresh token (access tokens last 24 hours). */
  refreshToken?: string;
  refreshExpiresAt?: string;
}

/** What the browser may see. */
export type PublicConnection = Omit<Connection, "token" | "refreshToken">;
export const strip = (c: Connection): PublicConnection => { const out: Partial<Connection> = { ...c }; delete out.token; delete out.refreshToken; return out as PublicConnection; };

/** Tokens are stored encrypted (see crypto-tokens.ts) and unlocked here, so the rest of the app sees plain tokens. */
function opened(c: Connection): Connection {
  const token = tryOpenToken(c.token);
  const refreshToken = tryOpenToken(c.refreshToken);
  // If a token can't be unlocked (the key changed), keep it as stored so nothing is lost; using it fails and asks for a reconnect.
  const stuck = (c.token && token === undefined) || (c.refreshToken && refreshToken === undefined);
  return {
    ...c, token: token ?? c.token, refreshToken: refreshToken ?? c.refreshToken,
    ...(stuck ? { error: c.error ?? "Reconnect this account: its saved sign-in couldn't be unlocked." } : {}),
  };
}
const sealed = (c: Connection): Connection => ({ ...c, token: sealToken(c.token), refreshToken: sealToken(c.refreshToken) });

export const listConnections = async () => (await (await db()).list<Connection>("connections")).map(opened);
export const getConnection = async (id: string) => { const c = await (await db()).get<Connection>("connections", id); return c ? opened(c) : c; };
export const saveConnection = async (c: Connection) => (await db()).put("connections", c.id, sealed(c));
export const removeConnection = async (id: string) => (await db()).remove("connections", id);

/** The connected account a post in this group should use on this platform. */
export async function connectionFor(platform: string, groupId?: string) {
  const groups = await listGroups();
  const gid = groupId && groups.some((g) => g.id === groupId) ? groupId : groups.find((g) => g.isDefault)?.id;
  const all = (await listConnections()).filter((c) => c.platform === platform);
  return all.find((c) => gid && c.groups.includes(gid));
}

/** Keeps a group's account list in step with what's connected. */
export async function syncGroupAccounts(groupId: string) {
  const g = await getGroup(groupId);
  if (!g) return;
  const conns = (await listConnections()).filter((c) => c.groups.includes(groupId));
  const accounts = g.accounts.map((a) => ({ ...a, connected: conns.some((c) => c.platform === a.platform) || (a.platform === "telegram" ? a.connected : false) }));
  for (const c of conns) {
    const i = accounts.findIndex((a) => a.platform === c.platform);
    const entry = { platform: c.platform, handle: c.handle ?? c.name, url: c.url, connected: true };
    if (i >= 0) accounts[i] = entry;
    else accounts.push(entry);
  }
  await saveGroup({ ...g, accounts });
}

/** Makes `conn` the group's account on its platform, unlinking whatever the group used there before. */
export async function linkToGroup(conn: Omit<Connection, "groups">, groupId: string) {
  for (const c of (await listConnections()).filter((c) => c.platform === conn.platform && c.groups.includes(groupId) && c.id !== conn.id)) {
    const groups = c.groups.filter((x) => x !== groupId);
    if (groups.length) await saveConnection({ ...c, groups });
    else await removeConnection(c.id);
  }
  const prev = await getConnection(conn.id);
  await saveConnection({ ...conn, groups: [...new Set([...(prev?.groups ?? []), groupId])] });
  await syncGroupAccounts(groupId);
}

/**
 * Repairs Instagram accounts that were switched to the Facebook route but still say "Instagram Login"
 * (Facebook tokens start with "EAA", Instagram Login tokens with "IG").
 */
export async function repairConnections() {
  const { graph } = await import("./meta");
  for (const c of await listConnections()) {
    if (c.platform !== "instagram" || c.via !== "instagram" || !c.token.startsWith("EAA")) continue;
    try {
      const page = await graph<{ id: string }>("me", { access_token: c.token, fields: "id" });
      await saveConnection({ ...c, via: undefined, expiresAt: undefined, parentId: page.id, error: undefined, syncError: undefined, statsError: undefined });
    } catch (e) {
      await saveConnection({ ...c, error: `Reconnect this account: ${(e as Error).message}` });
    }
  }
}

/* ---------- messages shown after an account connection fails ---------- */

/** Our own advice worth showing as it is; anything else from the provider gets a fixed message. */
const OUR_ADVICE = /myaccount\.google\.com\/permissions|has no YouTube channel|didn't return a (sign-in|long-term) token|didn't share any Pages/i;

/** When the provider sends people back with ?error=…: never echo its error_description. */
export function oauthDeniedMessage(provider: string, error: string | null) {
  return /denied|cancel/i.test(error ?? "") ? `${provider} sign-in was cancelled.` : `${provider} sign-in didn't work. Please try again.`;
}

/** When connecting fails after sign-in. Logs the details for the server log only. */
export function connectFailedMessage(provider: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`[connect] ${provider}:`, msg);
  return OUR_ADVICE.test(msg) ? msg : `${provider} couldn't be connected. Please try again, and if it keeps happening ask an admin to check the app settings.`;
}
