"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/session";
import { atLeast, can } from "@/lib/permissions";
import { logActivity } from "@/lib/data";
import { newId, nowIso } from "@/lib/db";
import { groupScope } from "@/lib/groups";
import { deleteTemplate, getTemplate, listTemplates, saveTemplate, type CaptionTemplate } from "@/lib/templates";
import { isTemplateKind, type TemplateView } from "@/components/composer/template-kinds";
import type { Member } from "@/lib/types";

export type TemplateFormState = { error?: string; saved?: TemplateView } | undefined;

/** Creators edit their own; publishers and admins edit any. */
const canEdit = (me: Member, t: Pick<CaptionTemplate, "createdBy">) => atLeast(me, "publisher") || (can.createPost(me) && t.createdBy === me.id);

const view = (me: Member, t: CaptionTemplate): TemplateView => ({
  id: t.id, name: t.name, kind: t.kind, text: t.text, groupId: t.groupId, createdBy: t.createdBy, mine: t.createdBy === me.id, canEdit: canEdit(me, t),
});

/** Templates this member can use: everyone's shared ones plus those for groups they work in. */
export async function listTemplatesAction(): Promise<TemplateView[]> {
  const me = await requireMember();
  if (!can.createPost(me)) return [];
  const [all, scope] = await Promise.all([listTemplates(), groupScope(me)]);
  const groups = new Set(scope.groups.map((g) => g.id));
  return all.filter((t) => !t.groupId || groups.has(t.groupId)).map((t) => view(me, t));
}

const Input = z.object({
  id: z.string().regex(/^[\w-]{4,64}$/).optional().or(z.literal("").transform(() => undefined)),
  name: z.string().trim().min(1, "Give it a short name.").max(80, "Keep the name under 80 characters."),
  kind: z.string().refine(isTemplateKind, "Pick a type."),
  text: z.string().trim().min(1, "There's no text to save.").max(5000, "Keep it under 5,000 characters."),
  groupId: z.string().max(64).optional().or(z.literal("").transform(() => undefined)),
});

export async function saveTemplateAction(_prev: TemplateFormState, formData: FormData): Promise<TemplateFormState> {
  const me = await requireMember();
  if (!can.createPost(me)) return { error: "You don't have permission to save templates." };
  const parsed = Input.safeParse(Object.fromEntries(["id", "name", "kind", "text", "groupId"].map((k) => [k, formData.get(k) ?? undefined])));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const input = parsed.data;

  const existing = input.id ? await getTemplate(input.id) : null;
  if (input.id && !existing) return { error: "That template no longer exists." };
  if (existing && !canEdit(me, existing)) return { error: "Only the person who made it, or a publisher, can change this template." };

  const scope = await groupScope(me);
  const visible = new Set(scope.groups.map((g) => g.id));
  if (existing?.groupId && !visible.has(existing.groupId)) return { error: "You don't have access to that profile group." };
  if (input.groupId && !visible.has(input.groupId)) return { error: "You don't have access to that profile group." };

  const t: CaptionTemplate = {
    doc: "caption-template",
    id: existing?.id ?? newId(),
    name: input.name,
    kind: input.kind as CaptionTemplate["kind"],
    text: input.text,
    groupId: input.groupId,
    createdBy: existing?.createdBy ?? me.id,
    createdAt: existing?.createdAt ?? nowIso(),
    updatedAt: nowIso(),
  };
  await saveTemplate(t);
  await logActivity(me.id, existing ? "edited template" : "saved template", t.name, undefined, t.groupId);
  revalidatePath("/templates");
  return { saved: view(me, t) };
}

export async function deleteTemplateAction(formData: FormData) {
  const me = await requireMember();
  const t = await getTemplate(String(formData.get("id") ?? ""));
  if (!t) return;
  if (!canEdit(me, t)) throw new Error("Only the person who made it, or a publisher, can delete this template.");
  const scope = await groupScope(me);
  if (t.groupId && !scope.groups.some((g) => g.id === t.groupId)) throw new Error("You don't have access to that profile group.");
  await deleteTemplate(t.id);
  await logActivity(me.id, "deleted template", t.name, undefined, t.groupId);
  revalidatePath("/templates");
}
