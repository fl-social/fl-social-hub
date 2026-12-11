import "server-only";
import { createHmac } from "crypto";
import { authSecret } from "./secret-compare";
import { getSetting, putSetting, getMedia } from "./data";
import { appUrl, driveFileStream } from "./drive";
import type { MediaItem, Post, PlatformTarget } from "./types";

/**
 * Telegram Bot API (free, no review). Needs TELEGRAM_BOT_TOKEN from @BotFather.
 * The bot posts to channels where it's an admin, and receives private messages and
 * comments (from a channel's linked discussion group) through a webhook.
 */
export const telegramConfigured = () => !!process.env.TELEGRAM_BOT_TOKEN;

export interface TelegramChat {
  id: string;
  title: string;
  username?: string;
  type: "channel" | "supergroup" | "group";
  /** Profile group whose posts go to this channel. Empty = the default group. */
  groupId?: string;
  canPost: boolean;
  addedAt: string;
}

export interface TelegramSettings {
  botUsername?: string;
  botName?: string;
  webhookUrl?: string;
  checkedAt?: string;
  chats?: TelegramChat[];
}

export const telegramSettings = async () => (await getSetting<TelegramSettings>("telegram")) ?? {};
export const saveTelegramSettings = (s: TelegramSettings) => putSetting("telegram", s);

/** Secret Telegram sends back on every webhook call; derived so there's no extra key to manage. */
export const webhookSecret = () =>
  createHmac("sha256", authSecret()).update(process.env.TELEGRAM_BOT_TOKEN ?? "").digest("hex").slice(0, 48);

export class TelegramError extends Error {
  constructor(public code: number, message: string) { super(message); }
}

export async function tg<T = unknown>(method: string, body?: object | FormData): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("The Telegram bot token hasn't been added yet.");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    ...(body instanceof FormData ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }),
    signal: AbortSignal.timeout(50_000),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string; error_code?: number };
  if (!data.ok) throw new TelegramError(data.error_code ?? res.status, data.description ?? `Telegram ${method} failed (${res.status})`);
  return data.result as T;
}

/** Checks the bot, points its webhook at this app, and refreshes each chat's admin rights. */
export async function connectTelegram() {
  const me = await tg<{ id: number; username: string; first_name: string }>("getMe");
  const url = `${appUrl()}/api/telegram/webhook`;
  await tg("setWebhook", {
    url,
    secret_token: webhookSecret(),
    allowed_updates: ["message", "my_chat_member"],
    drop_pending_updates: false,
  });
  const s = await telegramSettings();
  const chats: TelegramChat[] = [];
  for (const c of s.chats ?? []) {
    try {
      const m = await tg<{ status: string; can_post_messages?: boolean }>("getChatMember", { chat_id: c.id, user_id: me.id });
      if (m.status === "left" || m.status === "kicked") continue;
      const chat = await tg<{ title?: string; username?: string }>("getChat", { chat_id: c.id });
      chats.push({ ...c, title: chat.title ?? c.title, username: chat.username, canPost: canPost(c.type, m) });
    } catch {
      /* chat gone or bot removed */
    }
  }
  const next: TelegramSettings = { ...s, botUsername: me.username, botName: me.first_name, webhookUrl: url, checkedAt: new Date().toISOString(), chats };
  await saveTelegramSettings(next);
  return next;
}

export const canPost = (type: string, m: { status: string; can_post_messages?: boolean }) =>
  m.status === "creator" || (m.status === "administrator" && (type !== "channel" || m.can_post_messages !== false));

/** Link to a message, when Telegram has one (public channels, or private ones for members). */
export function messageLink(chat: { id: string; username?: string }, messageId: number) {
  if (chat.username) return `https://t.me/${chat.username}/${messageId}`;
  const internal = chat.id.replace(/^-100/, "");
  return /^\d+$/.test(internal) ? `https://t.me/c/${internal}/${messageId}` : undefined;
}

/** The channel a post goes to: the one linked to its profile group, else the only channel there is. */
export async function channelFor(post: Post) {
  const channels = ((await telegramSettings()).chats ?? []).filter((c) => c.type === "channel");
  return channels.find((c) => c.groupId && c.groupId === post.groupId) ?? channels.find((c) => !c.groupId) ?? (channels.length === 1 ? channels[0] : undefined);
}

async function mediaBlob(m: MediaItem): Promise<Blob> {
  if (m.storage !== "drive" || !m.driveFileId) throw new Error(`"${m.name}" isn't stored in Google Drive, so it can't be sent.`);
  const res = await driveFileStream(m.driveFileId);
  if (!res.ok) throw new Error(`Couldn't read "${m.name}" from Google Drive (${res.status}).`);
  return new Blob([await res.arrayBuffer()], { type: m.mimeType });
}

const kindOf = (m: MediaItem) => (m.mimeType.startsWith("image/") ? (m.mimeType === "image/gif" ? "animation" : "photo") : m.mimeType.startsWith("video/") ? "video" : m.mimeType.startsWith("audio/") ? "audio" : "document");
const CAPTION_MAX = 1024;
const MAX_UPLOAD = 50 * 1024 * 1024;

/** Sends one post to its Telegram channel. Returns the link to the message. */
export async function publishTelegram(post: Post, target: PlatformTarget): Promise<{ url?: string }> {
  const chat = await channelFor(post);
  if (!chat) throw new Error("No Telegram channel is linked to this profile group. Add the bot to the channel as an admin, then link it in Settings.");
  if (!chat.canPost) throw new Error(`The bot can't post in "${chat.title}". Give it the "Post messages" admin right.`);
  const text = (target.caption ?? post.caption ?? "").trim();
  const silent = !!target.options?.silent;
  const media = (await Promise.all(post.mediaIds.slice(0, 10).map(getMedia))).filter((m): m is MediaItem => !!m);
  for (const m of media) if (m.size > MAX_UPLOAD) throw new Error(`"${m.name}" is larger than Telegram's 50 MB limit for bots.`);
  const captionFits = text.length <= CAPTION_MAX;
  let first: number | undefined;

  if (media.length === 1) {
    const m = media[0];
    const kind = kindOf(m);
    const fd = new FormData();
    fd.set("chat_id", chat.id);
    fd.set(kind, await mediaBlob(m), m.name);
    if (text && captionFits) fd.set("caption", text);
    if (silent) fd.set("disable_notification", "true");
    if (kind === "video") fd.set("supports_streaming", "true");
    const method = { photo: "sendPhoto", video: "sendVideo", animation: "sendAnimation", audio: "sendAudio", document: "sendDocument" }[kind];
    first = (await tg<{ message_id: number }>(method, fd)).message_id;
  } else if (media.length > 1) {
    // Albums take photos and videos together; anything else goes as documents.
    const visual = media.every((m) => ["photo", "video"].includes(kindOf(m)));
    const fd = new FormData();
    fd.set("chat_id", chat.id);
    if (silent) fd.set("disable_notification", "true");
    const items = [];
    for (const [i, m] of media.entries()) {
      fd.set(`f${i}`, await mediaBlob(m), m.name);
      items.push({ type: visual ? kindOf(m) : "document", media: `attach://f${i}`, ...(i === 0 && text && captionFits ? { caption: text } : {}) });
    }
    fd.set("media", JSON.stringify(items));
    first = (await tg<{ message_id: number }[]>("sendMediaGroup", fd))[0]?.message_id;
  }

  // Text on its own, or a caption too long to attach to the media.
  if (text && (!media.length || !captionFits)) {
    const msg = await tg<{ message_id: number }>("sendMessage", { chat_id: chat.id, text, disable_notification: silent });
    first ??= msg.message_id;
  }
  if (!first) throw new Error("There's nothing to send: add a message or media.");
  if (target.options?.pin) {
    await tg("pinChatMessage", { chat_id: chat.id, message_id: first, disable_notification: true }).catch((e) => console.warn("[telegram] pin failed", e));
  }
  return { url: messageLink(chat, first) };
}
