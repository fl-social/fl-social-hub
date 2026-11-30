"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/session";
import { saveMember } from "@/lib/data";
import { markNotificationsRead } from "@/lib/notify";
import { NOTIFICATION_TYPES, type NotificationType } from "@/lib/types";

export async function saveNotificationPrefsAction(prefs: Record<string, { app: boolean; email: boolean }>) {
  const me = await requireMember();
  const clean: Partial<Record<NotificationType, { app: boolean; email: boolean }>> = {};
  for (const t of NOTIFICATION_TYPES) {
    const p = prefs[t.id];
    if (p) clean[t.id] = { app: !!p.app, email: !!p.email };
  }
  await saveMember({ ...me, notify: clean });
  revalidatePath("/me");
  return { ok: true };
}

export async function markReadAction(ids?: string[]) {
  const me = await requireMember();
  await markNotificationsRead(me.id, ids);
  revalidatePath("/", "layout");
}
