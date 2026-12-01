"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { logActivity } from "@/lib/data";
import { connectTelegram, saveTelegramSettings, telegramSettings } from "@/lib/telegram";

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
