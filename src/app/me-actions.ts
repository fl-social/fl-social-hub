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

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "") || undefined;

export async function saveProfileAction(input: {
  firstName?: string;
  lastName?: string;
  nickname?: string;
  team?: string;
  /** data:image/jpeg;base64,... to set, "" to remove, undefined to keep. */
  photo?: string;
}) {
  const me = await requireMember();
  let photo = me.photo;
  if (input.photo === "") photo = undefined;
  else if (typeof input.photo === "string") {
    // The browser resizes to 256px; anything much bigger is not what we asked for.
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(input.photo) || input.photo.length > 200_000)
      return { ok: false, error: "That picture couldn't be used. Try a smaller JPG or PNG." };
    photo = input.photo;
  }
  const firstName = clip(input.firstName, 60);
  if (!firstName) return { ok: false, error: "Please add your first name." };
  await saveMember({
    ...me,
    firstName,
    lastName: clip(input.lastName, 60),
    nickname: clip(input.nickname, 40),
    team: clip(input.team, 60),
    photo,
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
