"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { GROUP_COOKIE, deleteGroup, getGroup, groupScope, listGroups, saveGroup } from "@/lib/groups";
import { listMembers, logActivity, saveMember } from "@/lib/data";
import { newId, nowIso } from "@/lib/db";
import { PLAN_PLATFORMS } from "@/lib/platforms";
import type { ProfileGroup } from "@/lib/types";

/** Switcher: which profile group the app is showing ("all" = every group the member can see). */
export async function setActiveGroupAction(id: string) {
  const me = await requireMember();
  const scope = await groupScope(me);
  const ok = id === "all" || scope.groups.some((g) => g.id === id);
  (await cookies()).set(GROUP_COOKIE, ok ? id : "all", { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

const GroupInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Give the group a name").max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour"),
  description: z.string().max(500).optional(),
  accounts: z
    .array(z.object({
      platform: z.string().refine((p) => PLAN_PLATFORMS.some((x) => x.id === p)),
      handle: z.string().trim().max(120),
      url: z.string().trim().max(500).optional(),
    }))
    .max(20),
});

export async function saveGroupAction(input: z.input<typeof GroupInput>): Promise<{ error?: string; id?: string }> {
  const me = await requireMember();
  if (!can.manageSettings(me)) return { error: "Only admins can manage profile groups." };
  const parsed = GroupInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  for (const a of d.accounts) if (a.url && !/^https:\/\//.test(a.url)) return { error: "Account links must start with https://" };
  const existing = d.id ? await getGroup(d.id) : null;
  const prev = new Map((existing?.accounts ?? []).map((a) => [a.platform, a]));
  const g: ProfileGroup = {
    id: existing?.id ?? newId(),
    name: d.name,
    color: d.color,
    description: d.description || undefined,
    isDefault: existing?.isDefault,
    accounts: d.accounts.filter((a) => a.handle).map((a) => ({ ...a, url: a.url || undefined, connected: prev.get(a.platform)?.connected })),
    createdBy: existing?.createdBy ?? me.id,
    createdAt: existing?.createdAt ?? nowIso(),
  };
  await saveGroup(g);
  await logActivity(me.id, existing ? "updated profile group" : "created profile group", g.name);
  revalidatePath("/", "layout");
  return { id: g.id };
}

export async function deleteGroupAction(id: string): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!can.manageSettings(me)) return { error: "Only admins can manage profile groups." };
  const g = await getGroup(id);
  if (!g) return {};
  if (g.isDefault) return { error: "The main group can't be deleted." };
  // Members limited to this group lose that access; its content falls back to the main group.
  for (const m of await listMembers()) {
    if (m.groups?.includes(id)) await saveMember({ ...m, groups: m.groups.filter((x) => x !== id) });
  }
  await deleteGroup(id);
  await logActivity(me.id, "deleted profile group", g.name);
  revalidatePath("/", "layout");
  return {};
}

export async function setDefaultGroupAction(id: string): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!can.manageSettings(me)) return { error: "Only admins can manage profile groups." };
  for (const g of await listGroups()) {
    if (!!g.isDefault !== (g.id === id)) await saveGroup({ ...g, isDefault: g.id === id });
  }
  revalidatePath("/", "layout");
  return {};
}
