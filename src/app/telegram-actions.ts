"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { logActivity } from "@/lib/data";
import { nowIso } from "@/lib/db";
import { connectTelegram, saveTelegramSettings, telegramSettings, tg } from "@/lib/telegram";
import { getInboxMessage, saveInboxMessage } from "@/lib/inbox";

export async function checkTelegramAction() {
  const me = await requireMember();
  if (!can.manageSettings(me)) throw new Error("Admins only.");
  let msg = "connected";
  try {
    const s = await connectTelegram();
    await logActivity(me.id, "connected Telegram", `@${s.botUsername}`);
  } catch (e) {
    console.error("[telegram] connect failed", e);
    msg = (e as Error).message;
  }
  revalidatePath("/settings");
  redirect(`/settings?telegram=${encodeURIComponent(msg)}#telegram`);
}

export async function linkTelegramChatAction(formData: FormData) {
  const me = await requireMember();
  if (!can.manageSettings(me)) throw new Error("Admins only.");
  const id = String(formData.get("chatId"));
  const groupId = String(formData.get("groupId") ?? "") || undefined;
  const s = await telegramSettings();
  await saveTelegramSettings({ ...s, chats: (s.chats ?? []).map((c) => (c.id === id ? { ...c, groupId } : c)) });
  revalidatePath("/settings");
}

/** Reply to a Telegram private message or comment, as the bot. */
export async function replyInboxAction(id: string, text: string): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!me.canReply) return { error: "Ask an admin for reply access." };
  const body = text.trim().slice(0, 4096);
  if (!body) return { error: "Write a reply first." };
  const m = await getInboxMessage(id);
  if (!m?.source || m.platform !== "telegram") return { error: "Replying to this message isn't available yet." };
  try {
    await tg("sendMessage", { chat_id: m.source.chatId, text: body, reply_parameters: { message_id: m.source.messageId, allow_sending_without_reply: true } });
  } catch (e) {
    const msg = (e as Error).message;
    return { error: /blocked/i.test(msg) ? "This person has blocked the bot, so the reply can't be delivered." : `Telegram said: ${msg}` };
  }
  await saveInboxMessage({ ...m, read: true, readBy: m.readBy ?? me.id, replies: [...(m.replies ?? []), { by: me.id, text: body, at: nowIso() }] });
  await logActivity(me.id, "replied on Telegram to", m.author.name);
  revalidatePath("/inbox");
  return {};
}
