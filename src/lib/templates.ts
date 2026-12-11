import "server-only";
import { db } from "./db";

import type { TemplateKind } from "@/components/composer/template-kinds";

/**
 * A saved bit of caption text the team reuses. Stored in the settings collection as
 * `caption-template-<id>` (field `doc` = "caption-template").
 */
export interface CaptionTemplate {
  doc: "caption-template";
  id: string;
  name: string;
  kind: TemplateKind;
  text: string;
  /** Only offered in this profile group. Missing = every group. */
  groupId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

const KEY = (id: string) => `caption-template-${id}`;

export async function listTemplates() {
  const all = await (await db()).query<CaptionTemplate>("settings", { where: ["doc", "caption-template"] });
  return all.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

export async function getTemplate(id: string) {
  const t = await (await db()).get<CaptionTemplate>("settings", KEY(id));
  return t?.doc === "caption-template" ? t : null;
}

export async function saveTemplate(t: CaptionTemplate) {
  await (await db()).put("settings", KEY(t.id), t);
}

export async function deleteTemplate(id: string) {
  await (await db()).remove("settings", KEY(id));
}
