import "server-only";
import { cookies } from "next/headers";
import { db, newId, nowIso } from "./db";
import type { Member, ProfileGroup } from "./types";

export const GROUP_COOKIE = "fl_group";

/** All profile groups. The default church-wide group is created on first use. */
export async function listGroups(): Promise<ProfileGroup[]> {
  const store = await db();
  let groups = await store.list<ProfileGroup>("groups");
  if (!groups.some((g) => g.isDefault)) {
    const g: ProfileGroup = {
      id: newId(), name: "First Love Center", color: "#6c63ff", isDefault: true, accounts: [],
      description: "The main church channels", createdBy: "system", createdAt: nowIso(),
    };
    await store.put("groups", g.id, g);
    groups = [...groups, g];
  }
  return groups.sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault) || a.name.localeCompare(b.name));
}

export async function getGroup(id: string) {
  return (await db()).get<ProfileGroup>("groups", id);
}

export async function saveGroup(g: ProfileGroup) {
  await (await db()).put("groups", g.id, g);
}

export async function deleteGroup(id: string) {
  await (await db()).remove("groups", id);
}

/** Groups this member may work in. */
export function groupsFor(member: Member, groups: ProfileGroup[]) {
  return member.groups?.length ? groups.filter((g) => member.groups!.includes(g.id)) : groups;
}

export type GroupScope = {
  /** Groups the member can see. */
  groups: ProfileGroup[];
  /** The group picked in the switcher, or "all". */
  active: string;
  defaultId: string;
  /** Resolves an item's group (missing or deleted groups fall back to the default group). */
  groupOf: (item: { groupId?: string }) => ProfileGroup;
  /** True when the item belongs to a group currently in view. */
  inScope: (item: { groupId?: string }) => boolean;
};

/** The active group from the switcher, restricted to what this member may see. */
export async function groupScope(member: Member): Promise<GroupScope> {
  const all = await listGroups();
  const groups = groupsFor(member, all);
  const fallback = all.find((g) => g.isDefault)!;
  const byId = new Map(all.map((g) => [g.id, g]));
  const groupOf = (item: { groupId?: string }) => byId.get(item.groupId ?? "") ?? fallback;
  const wanted = (await cookies()).get(GROUP_COOKIE)?.value ?? "all";
  const visibleIds = new Set(groups.map((g) => g.id));
  const active = wanted !== "all" && visibleIds.has(wanted) ? wanted : groups.length === 1 ? groups[0].id : "all";
  return {
    groups,
    active,
    defaultId: fallback.id,
    groupOf,
    inScope: (item) => {
      const id = groupOf(item).id;
      return active === "all" ? visibleIds.has(id) : id === active;
    },
  };
}

/** Group a newly created item should belong to: the active group, else the member's first group. */
export function newItemGroup(scope: GroupScope) {
  return scope.active !== "all" ? scope.active : scope.groups[0]?.id ?? scope.defaultId;
}

/** Throws unless the member may work in the item's profile group. */
export async function assertGroupAccess(member: Member, item: { groupId?: string }) {
  const scope = await groupScope(member);
  if (!scope.groups.some((g) => g.id === scope.groupOf(item).id)) throw new Error("You don't have access to that profile group.");
}
