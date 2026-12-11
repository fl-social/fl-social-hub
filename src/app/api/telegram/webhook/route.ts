import { NextResponse, after, type NextRequest } from "next/server";
import { newId, nowIso } from "@/lib/db";
import { classifyMessages, getInboxSettings, saveInboxMessage } from "@/lib/inbox";
import { canPost, messageLink, saveTelegramSettings, telegramSettings, tg, webhookSecret, type TelegramChat } from "@/lib/telegram";
import type { InboxMessage } from "@/lib/types";
import { safeEqual } from "@/lib/secret-compare";

export const maxDuration = 30;

type TgUser = { id: number; is_bot?: boolean; first_name?: string; last_name?: string; username?: string };
type TgChat = { id: number; type: string; title?: string; username?: string };
type TgMessage = {
  message_id: number;
  date: number;
  chat: TgChat;
  from?: TgUser;
  sender_chat?: TgChat;
  text?: string;
  caption?: string;
  is_automatic_forward?: boolean;
  reply_to_message?: TgMessage;
  photo?: unknown; video?: unknown; voice?: unknown; audio?: unknown; document?: { file_name?: string }; sticker?: { emoji?: string };
};
type Update = {
  message?: TgMessage;
  my_chat_member?: { chat: TgChat; new_chat_member: { status: string; can_post_messages?: boolean } };
};

const name = (u?: TgUser) => [u?.first_name, u?.last_name].filter(Boolean).join(" ") || u?.username || "Telegram user";

function textOf(m: TgMessage) {
  const body = m.text ?? m.caption ?? "";
  const extra = m.photo ? "[photo]" : m.video ? "[video]" : m.voice ? "[voice note]" : m.audio ? "[audio]" : m.document ? `[file: ${m.document.file_name ?? "document"}]` : m.sticker ? `[sticker ${m.sticker.emoji ?? ""}]` : "";
  return [body, extra].filter(Boolean).join(" ").trim();
}

/** Telegram calls this for every message to the bot and every change to its admin rights. */
export async function POST(req: NextRequest) {
  if (!safeEqual(req.headers.get("x-telegram-bot-api-secret-token"), webhookSecret())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const u = (await req.json().catch(() => ({}))) as Update;

  // The bot was added to (or removed from) a channel or group.
  if (u.my_chat_member) {
    const { chat, new_chat_member: m } = u.my_chat_member;
    if (chat.type === "private") return NextResponse.json({ ok: true });
    const s = await telegramSettings();
    const others = (s.chats ?? []).filter((c) => c.id !== String(chat.id));
    const gone = m.status === "left" || m.status === "kicked";
    const prev = s.chats?.find((c) => c.id === String(chat.id));
    const entry: TelegramChat = {
      id: String(chat.id),
      title: chat.title ?? "Telegram chat",
      username: chat.username,
      type: chat.type as TelegramChat["type"],
      groupId: prev?.groupId,
      canPost: canPost(chat.type, m),
      addedAt: prev?.addedAt ?? nowIso(),
    };
    await saveTelegramSettings({ ...s, chats: gone ? others : [...others, entry] });
    return NextResponse.json({ ok: true });
  }

  const msg = u.message;
  if (!msg || msg.from?.is_bot) return NextResponse.json({ ok: true });
  const s = await telegramSettings();
  let inbox: InboxMessage | null = null;
  const base = { id: newId(), platform: "telegram", read: false, flagged: false, receivedAt: new Date(msg.date * 1000).toISOString(), source: { chatId: String(msg.chat.id), messageId: msg.message_id } };

  if (msg.chat.type === "private") {
    if (msg.text?.startsWith("/start")) {
      await tg("sendMessage", { chat_id: msg.chat.id, text: "Hello! Thanks for reaching out to First Love Church. Send your message here and someone from our team will reply soon. 🙏" }).catch((e) => console.warn("[telegram] greeting failed", e));
      return NextResponse.json({ ok: true });
    }
    inbox = { ...base, kind: "message", author: { name: name(msg.from), handle: msg.from?.username ? `@${msg.from.username}` : undefined }, text: textOf(msg) };
  } else {
    // Comments: messages in a group the bot belongs to (e.g. a channel's linked discussion group).
    const known = s.chats?.find((c) => c.id === String(msg.chat.id));
    if (!known || msg.is_automatic_forward || msg.sender_chat) return NextResponse.json({ ok: true });
    const on = msg.reply_to_message;
    const postTitle = on ? (textOf(on).split("\n")[0] || "a channel post").slice(0, 80) : known.title;
    inbox = {
      ...base,
      kind: "comment",
      author: { name: name(msg.from), handle: msg.from?.username ? `@${msg.from.username}` : undefined },
      text: textOf(msg),
      postTitle,
      permalink: messageLink(known, msg.message_id),
      groupId: known.groupId,
    };
  }
  if (!inbox.text) return NextResponse.json({ ok: true });
  if (msg.chat.type === "private") {
    // Private messages belong to the group of the only linked channel, if there's just one group.
    const groups = new Set((s.chats ?? []).map((c) => c.groupId).filter(Boolean));
    if (groups.size === 1) inbox.groupId = [...groups][0];
  }
  await saveInboxMessage(inbox);
  const saved = inbox;
  after(async () => {
    if ((await getInboxSettings()).autoGroup) await classifyMessages([saved]).catch((e) => console.error("[telegram] sort failed", e));
  });
  return NextResponse.json({ ok: true });
}
