import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { authSecret } from "./secret-compare";
import { appUrl } from "./drive";
import { GRAPH_BASE, IG_GRAPH, baseFor, graph } from "./meta";
import { listConnections, saveConnection, type Connection } from "./connections";
import { classifyMessages, getInboxSettings } from "./inbox";
import { storeFound, type Found } from "./inbox-sync";

/**
 * Meta webhooks: Meta pushes each new comment and DM to Tables the moment it happens
 * (no polling, any inbox size). Messenger/Facebook and Instagram-through-a-Page events are signed with
 * META_APP_SECRET; Instagram Login events with INSTAGRAM_APP_SECRET.
 * While the Meta app is in Testing, Meta only sends events caused by people with a role on the app.
 */
export const webhookUrl = () => `${appUrl()}/api/meta/webhook`;
export const verifyToken = () => createHmac("sha256", authSecret()).update("meta-webhook-verify").digest("hex").slice(0, 32);

export function signatureOk(raw: string, header: string | null) {
  if (!header?.startsWith("sha256=")) return false;
  const got = Buffer.from(header.slice(7));
  for (const secret of [process.env.META_APP_SECRET, process.env.INSTAGRAM_APP_SECRET]) {
    if (!secret) continue;
    const want = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
    if (want.length === got.length && timingSafeEqual(want, got)) return true;
  }
  return false;
}

type Messaging = { sender?: { id: string }; recipient?: { id: string }; timestamp?: number; message?: { mid: string; text?: string; is_echo?: boolean; attachments?: { type: string }[] } };
type Change = { field: string; value: Record<string, unknown> & { from?: { id?: string; name?: string; username?: string } } };
type Entry = { id: string; time?: number; messaging?: Messaging[]; changes?: Change[] };

async function senderName(c: Connection, id: string) {
  try {
    if (c.platform === "facebook") return (await graph<{ name?: string }>(id, { access_token: c.token, fields: "name" })).name;
    const u = await graph<{ username?: string; name?: string }>(id, { access_token: c.token, fields: "username,name" }, "GET", baseFor(c));
    return u.username ? `@${u.username}` : u.name;
  } catch {
    return undefined;
  }
}

const describe = (m: Messaging["message"]) =>
  m?.text || (m?.attachments?.length ? `[${m.attachments.map((a) => a.type).join(", ")}]` : "");

/** Turns one webhook delivery into Inbox messages. */
export async function handleWebhook(body: { object?: string; entry?: Entry[] }) {
  const conns = await listConnections();
  const created = [];
  for (const e of body.entry ?? []) {
    // Page events arrive under the Page id; Instagram events under the Instagram account id.
    const platform = body.object === "page" ? "facebook" : "instagram";
    const c = conns.find((x) => x.platform === platform && x.externalId === e.id)
      ?? (body.object === "page" ? undefined : conns.find((x) => x.platform === "instagram" && x.parentId === e.id));
    if (!c) continue;
    const found: Found[] = [];
    for (const m of e.messaging ?? []) {
      const text = describe(m.message);
      if (!m.message || m.message.is_echo || !m.sender || m.sender.id === c.externalId || m.sender.id === c.parentId || !text) continue;
      const name = await senderName(c, m.sender.id);
      found.push({
        externalId: m.message.mid, platform: c.platform, kind: "message",
        author: { name: name ?? (c.platform === "facebook" ? "Messenger user" : "Instagram user"), handle: name?.startsWith("@") ? name : undefined },
        text, receivedAt: new Date(m.timestamp ?? Date.now()).toISOString(),
        ref: { conn: c.id, type: c.platform === "facebook" ? "fb_dm" : "ig_dm", id: m.message.mid, to: m.sender.id },
      });
    }
    for (const ch of e.changes ?? []) {
      const v = ch.value;
      if (c.platform === "facebook" && ch.field === "feed" && v.item === "comment" && v.verb === "add" && v.from?.id !== c.externalId && typeof v.message === "string") {
        found.push({
          externalId: String(v.comment_id), platform: "facebook", kind: "comment", author: { name: v.from?.name ?? "Facebook user" },
          text: v.message, receivedAt: new Date(typeof v.created_time === "number" ? v.created_time * 1000 : Date.now()).toISOString(),
          postTitle: "a post", ref: { conn: c.id, type: "fb_comment", id: String(v.comment_id) },
        });
      }
      if (c.platform === "instagram" && ch.field === "comments" && typeof v.text === "string") {
        const who = v.from?.username;
        if (who && `@${who}`.toLowerCase() === (c.handle ?? c.name).toLowerCase()) continue;
        found.push({
          externalId: String(v.id), platform: "instagram", kind: "comment", author: { name: who ? `@${who}` : "Instagram user", handle: who ? `@${who}` : undefined },
          text: v.text, receivedAt: new Date().toISOString(), postTitle: "a post", ref: { conn: c.id, type: "ig_comment", id: String(v.id) },
        });
      }
    }
    created.push(...(await storeFound(c, found)));
  }
  if (created.length && (await getInboxSettings()).autoGroup) await classifyMessages(created).catch((e) => console.warn("[inbox] auto-group failed", e));
  return created.length;
}

/** Points the Meta app's webhooks at Tables (Page + Instagram objects). */
export async function setupAppWebhooks() {
  const results: string[] = [];
  const subscribe = async (appId: string | undefined, secret: string | undefined, object: string, fields: string, base = GRAPH_BASE) => {
    if (!appId || !secret) return;
    try {
      await graph(`${appId}/subscriptions`, { access_token: `${appId}|${secret}`, object, callback_url: webhookUrl(), verify_token: verifyToken(), fields, include_values: "true" }, "POST", base);
      results.push(`${object}: ok`);
    } catch (e) {
      results.push(`${object}: ${(e as Error).message}`);
    }
  };
  await subscribe(process.env.META_APP_ID, process.env.META_APP_SECRET, "page", "feed,messages");
  await subscribe(process.env.META_APP_ID, process.env.META_APP_SECRET, "instagram", "comments,messages");
  return results;
}

/** Asks each connected Page / Instagram account to send its events to the app (needed once per account). */
export async function subscribeAccounts(force = false) {
  const out: string[] = [];
  for (const c of await listConnections()) {
    if (c.platform !== "facebook" && c.platform !== "instagram") continue;
    if (c.hooksAt && !force) continue;
    try {
      if (c.platform === "facebook") {
        await graph(`${c.externalId}/subscribed_apps`, { access_token: c.token, subscribed_fields: "feed,messages" }, "POST");
      } else if (c.via === "instagram") {
        await graph(`${c.externalId}/subscribed_apps`, { access_token: c.token, subscribed_fields: "comments,messages" }, "POST", IG_GRAPH);
      } else if (c.parentId) {
        // Instagram through a Page: the Page subscription carries Instagram events too.
        await graph(`${c.parentId}/subscribed_apps`, { access_token: c.token, subscribed_fields: "feed,messages" }, "POST");
      }
      await saveConnection({ ...c, hooksAt: new Date().toISOString(), hooksError: undefined });
      out.push(`${c.name}: ok`);
    } catch (e) {
      await saveConnection({ ...c, hooksError: (e as Error).message.slice(0, 300) });
      out.push(`${c.name}: ${(e as Error).message}`);
    }
  }
  return out;
}
