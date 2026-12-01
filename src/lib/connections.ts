import "server-only";
import { db } from "./db";
import { listGroups } from "./groups";

/**
 * An account FL Social Hub can act on (publish, read messages, read stats), e.g. a Facebook Page or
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
}

/** What the browser may see. */
export type PublicConnection = Omit<Connection, "token">;
export const strip = (c: Connection): PublicConnection => { const out: Partial<Connection> = { ...c }; delete out.token; return out as PublicConnection; };

export const listConnections = async () => (await db()).list<Connection>("connections");
export const getConnection = async (id: string) => (await db()).get<Connection>("connections", id);
export const saveConnection = async (c: Connection) => (await db()).put("connections", c.id, c);
export const removeConnection = async (id: string) => (await db()).remove("connections", id);

/** The connected account a post in this group should use on this platform. */
export async function connectionFor(platform: string, groupId?: string) {
  const groups = await listGroups();
  const gid = groupId && groups.some((g) => g.id === groupId) ? groupId : groups.find((g) => g.isDefault)?.id;
  const all = (await listConnections()).filter((c) => c.platform === platform);
  return all.find((c) => gid && c.groups.includes(gid));
}
