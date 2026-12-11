import "server-only";
import { createHash } from "crypto";
import { db, nowIso } from "./db";
import { GRAPH_BASE, IG_GRAPH, baseFor, graph } from "./meta";
import { getConnection, listConnections, saveConnection, type Connection } from "./connections";
import { classifyMessages, getInboxSettings } from "./inbox";
import type { InboxMessage } from "./types";

/**
 * Brings comments and direct messages from connected Facebook Pages and Instagram accounts into the
 * Inbox by asking Meta for anything new (no webhooks needed, so it works while the app is unpublished).
 * Each message gets a fixed id, and is only ever created once, so read/flag/assign state is never lost.
 */
const FIRST_SYNC_DAYS = 14;
const NAMES_SINCE = "2026-12-01T11:00:00Z";
/** Notes Facebook adds to a chat by itself (e.g. "Facebook created this chat because … commented"). */
const SYSTEM_NOTE = /created this chat because|won.t see this until you|a créé cette discussion|ne verra pas ceci tant que/i;
const GENERIC = /^(Facebook|Messenger|Instagram) user$/;
const OVERLAP_MS = 60 * 60_000;

export type Found = Omit<InboxMessage, "id" | "read" | "flagged" | "groupId"> & { externalId: string };

const docId = (c: Connection, kind: string, externalId: string) =>
  `${c.platform}-${createHash("sha1").update(`${c.id}|${kind}|${externalId}`).digest("hex").slice(0, 24)}`;

const after = (iso: string | undefined, since: number) => !!iso && Date.parse(iso) > since;
const title = (s?: string) => (s ?? "").split("\n")[0].trim().slice(0, 80) || "a post";

type Comment = { id: string; message?: string; text?: string; created_time?: string; timestamp?: string; from?: { id?: string; name?: string; username?: string }; username?: string; permalink_url?: string };
type Msg = { id: string; message?: string; created_time?: string; from?: { id?: string; name?: string; username?: string } };

/** Recent conversations, then each one's latest messages separately (busy inboxes are too big in one request). */
async function recentMessages(path: string, token: string, platform: "messenger" | "instagram", base: string, since: number) {
  // Very busy inboxes make Meta refuse even short lists ("reduce the amount of data"): step down until it answers.
  let list: { data: { id: string; updated_time?: string }[] } = { data: [] };
  for (const [i, limit] of ["15", "5", "2"].entries()) {
    try {
      list = await graph<{ data: { id: string; updated_time?: string }[] }>(path, { access_token: token, platform, limit, fields: i < 2 ? "id,updated_time" : "id" }, "GET", base);
      break;
    } catch (e) {
      if (i === 2 || !/reduce the amount|unknown error/i.test((e as Error).message)) throw e;
    }
  }
  const out: Msg[] = [];
  for (const cv of (list.data ?? []).filter((x) => !x.updated_time || Date.parse(x.updated_time) > since)) {
    const msgs = await graph<{ data: Msg[] }>(`${cv.id}/messages`, { access_token: token, limit: "5", fields: "id,message,created_time,from" }, "GET", base)
      .catch((e) => { console.warn("[inbox] messages fetch failed", cv.id, e); return { data: [] as Msg[] }; });
    out.push(...(msgs.data ?? []));
  }
  return out;
}

async function facebookPage(c: Connection, since: number, warn: (m: string) => void): Promise<Found[]> {
  const out: Found[] = [];
  const posts = await graph<{ data: { id: string; message?: string; permalink_url?: string; comments?: { summary?: { total_count?: number } } }[] }>(
    `${c.externalId}/published_posts`,
    { access_token: c.token, limit: "20", fields: "id,message,permalink_url,comments.summary(true).limit(0)" },
  );
  for (const p of (posts.data ?? []).filter((p) => (p.comments?.summary?.total_count ?? 1) > 0).slice(0, 12)) {
    const comments = await graph<{ data: Comment[] }>(`${p.id}/comments`, { access_token: c.token, limit: "50", order: "reverse_chronological", fields: "id,message,created_time,from,permalink_url" })
      .catch((e) => { console.warn("[inbox] comments fetch failed", p.id, e); return { data: [] as Comment[] }; });
    for (const cm of comments.data ?? []) {
      if (!after(cm.created_time, since) || cm.from?.id === c.externalId || !cm.message) continue;
      out.push({
        externalId: cm.id, platform: "facebook", kind: "comment", author: { name: cm.from?.name ?? "Facebook user" }, text: cm.message,
        receivedAt: new Date(cm.created_time!).toISOString(), postTitle: title(p.message), permalink: cm.permalink_url ?? p.permalink_url,
        ref: { conn: c.id, type: "fb_comment", id: cm.id },
      });
    }
  }
  const dms = await recentMessages(`${c.externalId}/conversations`, c.token, "messenger", GRAPH_BASE, since)
    .catch((e) => { warn(`Messenger: ${(e as Error).message}`); return [] as Msg[]; });
  for (const m of dms) {
    if (!after(m.created_time, since) || m.from?.id === c.externalId || !m.message) continue;
    out.push({
      externalId: m.id, platform: "facebook", kind: "message", author: { name: m.from?.name ?? "Messenger user" }, text: m.message,
      receivedAt: new Date(m.created_time!).toISOString(), ref: { conn: c.id, type: "fb_dm", id: m.id, to: m.from?.id },
    });
  }
  return out;
}

async function instagram(c: Connection, since: number, warn: (m: string) => void): Promise<Found[]> {
  const out: Found[] = [];
  const B = baseFor(c);
  const me = (c.handle ?? c.name).replace(/^@/, "").toLowerCase();
  // Posts first, then comments only for recent posts that have any (a busy account is too much in one request).
  const media = await graph<{ data: { id: string; caption?: string; permalink?: string; timestamp?: string; comments_count?: number }[] }>(
    `${c.externalId}/media`,
    { access_token: c.token, limit: "20", fields: "id,caption,permalink,timestamp,comments_count" },
    "GET", B,
  );
  for (const p of (media.data ?? []).filter((p) => (p.comments_count ?? 0) > 0).slice(0, 12)) {
    const comments = await graph<{ data: Comment[] }>(`${p.id}/comments`, { access_token: c.token, limit: "50", fields: "id,text,timestamp,username,from" }, "GET", B)
      .catch((e) => { console.warn("[inbox] comments fetch failed", p.id, e); return { data: [] as Comment[] }; });
    for (const cm of comments.data ?? []) {
      const who = cm.username ?? cm.from?.username;
      if (!after(cm.timestamp, since) || who?.toLowerCase() === me || !cm.text) continue;
      out.push({
        externalId: cm.id, platform: "instagram", kind: "comment", author: { name: who ? `@${who}` : "Instagram user", handle: who ? `@${who}` : undefined }, text: cm.text,
        receivedAt: new Date(cm.timestamp!).toISOString(), postTitle: title(p.caption), permalink: p.permalink,
        ref: { conn: c.id, type: "ig_comment", id: cm.id },
      });
    }
  }
  // DMs: through the linked Page (Facebook route) or the account itself (Instagram Login).
  const path = c.via === "instagram" ? "me/conversations" : `${c.parentId}/conversations`;
  if (c.via === "instagram" || c.parentId) {
    const dms = await recentMessages(path, c.token, "instagram", c.via === "instagram" ? IG_GRAPH : GRAPH_BASE, since)
      .catch((e) => { warn(`Instagram DMs: ${(e as Error).message}`); return [] as Msg[]; });
    for (const m of dms) {
      const who = m.from?.username;
      if (!after(m.created_time, since) || m.from?.id === c.externalId || who?.toLowerCase() === me || !m.message) continue;
      out.push({
        externalId: m.id, platform: "instagram", kind: "message", author: { name: who ? `@${who}` : "Instagram user", handle: who ? `@${who}` : undefined }, text: m.message,
        receivedAt: new Date(m.created_time!).toISOString(), ref: { conn: c.id, type: "ig_dm", id: m.id, to: m.from?.id },
      });
    }
  }
  return out;
}

/** Saves found messages once each (fixed ids); fills in names Meta shares later; drops Facebook's own chat notes. */
export async function storeFound(c: Connection, found: Found[]) {
  const store = await db();
  const created: InboxMessage[] = [];
  for (const f of found) {
    const { externalId, ...rest } = f;
    const msg: InboxMessage = { ...rest, id: docId(c, f.kind, externalId), groupId: c.groups[0], read: false, flagged: false };
    if (SYSTEM_NOTE.test(msg.text)) { await store.remove("inbox", msg.id); continue; }
    if (await store.create("inbox", msg.id, msg)) created.push(msg);
    else if (!GENERIC.test(msg.author.name)) {
      const prev = await store.get<InboxMessage>("inbox", msg.id);
      if (prev && GENERIC.test(prev.author.name)) await store.put("inbox", msg.id, { ...prev, author: msg.author });
    }
  }
  return created;
}

async function youtube(c: Connection, since: number): Promise<Found[]> {
  const { youtubeComments } = await import("./youtube");
  const { listChannelData } = await import("./channel-sync");
  const titles = new Map(((await listChannelData()).posts.find((p) => p.conn === c.id)?.posts ?? []).map((p) => [p.id, p.caption.split("\n")[0]]));
  return (await youtubeComments(c, 100))
    .filter((cm) => after(cm.publishedAt, since) && cm.authorChannel !== c.externalId && cm.text)
    .map((cm) => ({
      externalId: cm.id, platform: "youtube", kind: "comment" as const, author: { name: cm.author }, text: cm.text,
      receivedAt: new Date(cm.publishedAt).toISOString(), postTitle: title(titles.get(cm.videoId)),
      permalink: `https://www.youtube.com/watch?v=${cm.videoId}&lc=${cm.id}`, ref: { conn: c.id, type: "yt_comment" as const, id: cm.id },
    }));
}

/** Checks every connected account once. Returns how many new messages arrived. */
export async function syncInbox() {
  await (await import("./connections")).repairConnections().catch((e) => console.warn("[inbox] repairConnections failed", e));
  const conns = (await listConnections()).filter((c) => ["facebook", "instagram", "youtube"].includes(c.platform));
  const created: InboxMessage[] = [];
  for (const c of conns) {
    const started = Date.now();
    // A full 14-day look once more after names became available (NAMES_SINCE), so earlier messages get them too.
    const full = !c.syncedAt || !c.fullSyncAt || c.fullSyncAt < NAMES_SINCE;
    const since = full ? Date.now() - FIRST_SYNC_DAYS * 86400_000 : Date.parse(c.syncedAt!) - OVERLAP_MS;
    let syncError: string | undefined;
    let ok = false;
    try {
      const warn = (m: string) => { syncError = m.slice(0, 300); console.error(`[inbox-sync] ${c.id}`, m); };
      const found = c.platform === "facebook" ? await facebookPage(c, since, warn) : c.platform === "youtube" ? await youtube(c, since) : await instagram(c, since, warn);
      created.push(...(await storeFound(c, found)));
      ok = true;
    } catch (e) {
      syncError = (e as Error).message.slice(0, 300);
      console.error(`[inbox-sync] ${c.id}`, syncError);
    }
    // A DM-only problem (warning) still counts as a successful check for comments.
    const fresh = (await getConnection(c.id)) ?? c;
    await saveConnection({ ...fresh, syncedAt: ok ? new Date(started).toISOString() : fresh.syncedAt, fullSyncAt: full && ok ? new Date(started).toISOString() : fresh.fullSyncAt, syncError });
  }
  if (created.length && (await getInboxSettings()).autoGroup) await classifyMessages(created).catch((e) => console.error("[inbox-sync] sort failed", e));
  return { added: created.length, checkedAt: nowIso() };
}

let lastSync = 0;
/** Called on page loads: checks for new messages at most every 5 minutes per server instance. */
export async function syncInboxSoon() {
  if (Date.now() - lastSync < 10 * 60_000) return;
  lastSync = Date.now();
  await syncInbox().catch((e) => console.error("[inbox-sync] failed", e));
}

/** Sends a reply to a Facebook/Instagram comment or DM, as the connected Page or account. */
export async function replyToMeta(m: InboxMessage, text: string) {
  const r = m.ref!;
  const { getConnection } = await import("./connections");
  const c = await getConnection(r.conn);
  if (!c) throw new Error("That account isn't connected any more. Reconnect it in Profile groups.");
  if (r.type === "yt_comment") return (await import("./youtube")).replyYouTube(c, r.id, text);
  const t = c.token;
  if (r.type === "fb_comment") return graph(`${r.id}/comments`, { access_token: t, message: text }, "POST");
  if (r.type === "ig_comment") return graph(`${r.id}/replies`, { access_token: t, message: text }, "POST", baseFor(c));
  if (!r.to) throw new Error("Meta didn't say who sent this message, so it can't be answered from here.");
  const params = { access_token: t, recipient: JSON.stringify({ id: r.to }), message: JSON.stringify({ text }), messaging_type: "RESPONSE" };
  if (r.type === "fb_dm") return graph(`${c.externalId}/messages`, params, "POST");
  if (c.via === "instagram") return graph(`me/messages`, params, "POST", IG_GRAPH);
  if (!c.parentId) throw new Error("This Instagram account isn't linked to a Facebook Page.");
  return graph(`${c.parentId}/messages`, params, "POST");
}

/** Right after an account is connected: bring in its messages and numbers straight away. */
export async function firstSync() {
  const { syncChannels } = await import("./channel-sync");
  // Numbers first: they're quick, and the inbox check can take a while for busy accounts.
  await syncChannels().catch((e) => console.error("[first-sync] stats", e));
  const { subscribeAccounts } = await import("./meta-webhooks");
  await subscribeAccounts().catch((e) => console.error("[first-sync] webhooks", e));
  await syncInbox().catch((e) => console.error("[first-sync] inbox", e));
}
