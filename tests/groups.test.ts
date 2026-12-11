import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore } from "./memory-store";

const h = vi.hoisted(() => ({ store: null as unknown as MemoryStore, cookie: undefined as string | undefined }));

vi.mock("@/lib/db", async (orig) => ({ ...(await orig<typeof import("@/lib/db")>()), db: async () => h.store }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "fl_group" && h.cookie ? { value: h.cookie } : undefined) }),
}));

import { assertGroupAccess, groupScope, groupsFor, listGroups, newItemGroup } from "@/lib/groups";
import type { Member, ProfileGroup } from "@/lib/types";

const group = (id: string, extra: Partial<ProfileGroup> = {}): ProfileGroup => ({
  id, name: id.toUpperCase(), color: "#000", accounts: [], createdBy: "t", createdAt: "2026-01-01T00:00:00Z", ...extra,
});
const member = (groups?: string[]): Member => ({
  id: "m@x.org", email: "m@x.org", role: "creator", platforms: [], canReply: false, createdAt: "2026-01-01T00:00:00Z", groups,
});

beforeEach(async () => {
  h.store = new MemoryStore();
  h.cookie = undefined;
  for (const g of [group("main", { isDefault: true }), group("youth"), group("music")]) await h.store.put("groups", g.id, g);
});

describe("listGroups", () => {
  it("creates the default group when there is none, and lists it first", async () => {
    h.store = new MemoryStore();
    await h.store.put("groups", "b", group("b"));
    const list = await listGroups();
    expect(list).toHaveLength(2);
    expect(list[0].isDefault).toBe(true);
    expect(await listGroups()).toHaveLength(2); // not created twice
  });
});

describe("groupsFor", () => {
  it("limits a member to their groups; none listed = all", async () => {
    const all = await listGroups();
    expect(groupsFor(member(), all)).toHaveLength(3);
    expect(groupsFor(member([]), all)).toHaveLength(3);
    expect(groupsFor(member(["youth"]), all).map((g) => g.id)).toEqual(["youth"]);
  });
});

describe("groupScope", () => {
  it("shows everything the member may see when 'all' is picked", async () => {
    const s = await groupScope(member());
    expect(s.active).toBe("all");
    expect(s.defaultId).toBe("main");
    expect(s.inScope({ groupId: "youth" })).toBe(true);
    expect(s.inScope({})).toBe(true); // no group = default group
    expect(s.groupOf({ groupId: "deleted" }).id).toBe("main");
  });

  it("follows the switcher cookie", async () => {
    h.cookie = "youth";
    const s = await groupScope(member());
    expect(s.active).toBe("youth");
    expect(s.inScope({ groupId: "youth" })).toBe(true);
    expect(s.inScope({ groupId: "music" })).toBe(false);
    expect(newItemGroup(s)).toBe("youth");
  });

  it("ignores a cookie for a group the member can't see", async () => {
    h.cookie = "music";
    const s = await groupScope(member(["youth", "main"]));
    expect(s.active).toBe("all");
    expect(s.inScope({ groupId: "music" })).toBe(false);
    expect(s.inScope({ groupId: "youth" })).toBe(true);
  });

  it("pins a single-group member to that group", async () => {
    const s = await groupScope(member(["youth"]));
    expect(s.active).toBe("youth");
    expect(s.inScope({})).toBe(false); // default-group items are out of scope
    expect(newItemGroup(s)).toBe("youth");
  });
});

describe("assertGroupAccess", () => {
  it("allows items in the member's groups", async () => {
    await expect(assertGroupAccess(member(), { groupId: "music" })).resolves.toBeUndefined();
    await expect(assertGroupAccess(member(["youth"]), { groupId: "youth" })).resolves.toBeUndefined();
  });
  it("refuses items in other groups, including default-group items", async () => {
    await expect(assertGroupAccess(member(["youth"]), { groupId: "music" })).rejects.toThrow(/access/);
    await expect(assertGroupAccess(member(["youth"]), {})).rejects.toThrow(/access/);
    await expect(assertGroupAccess(member(["youth"]), { groupId: "gone" })).rejects.toThrow(/access/);
  });
  it("doesn't depend on the switcher", async () => {
    h.cookie = "youth";
    await expect(assertGroupAccess(member(), { groupId: "music" })).resolves.toBeUndefined();
  });
});
