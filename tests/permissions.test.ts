import { describe, expect, it } from "vitest";
import { atLeast, can } from "@/lib/permissions";
import type { Member, Post, Role } from "@/lib/types";

const member = (role: Role, extra: Partial<Member> = {}): Member => ({
  id: `${role}@x.org`, email: `${role}@x.org`, role, platforms: [], canReply: false, createdAt: "2026-01-01T00:00:00Z", ...extra,
});
const post = (extra: Partial<Post> = {}): Post => ({
  id: "p1", title: "T", caption: "", mediaIds: [], targets: [], status: "draft",
  createdBy: "creator@x.org", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", ...extra,
});

describe("atLeast", () => {
  it("ranks viewer < creator < publisher < admin", () => {
    expect(atLeast(member("viewer"), "viewer")).toBe(true);
    expect(atLeast(member("viewer"), "creator")).toBe(false);
    expect(atLeast(member("creator"), "creator")).toBe(true);
    expect(atLeast(member("creator"), "publisher")).toBe(false);
    expect(atLeast(member("publisher"), "creator")).toBe(true);
    expect(atLeast(member("admin"), "publisher")).toBe(true);
  });
  it("is false with no member", () => {
    expect(atLeast(null, "viewer")).toBe(false);
    expect(atLeast(undefined, "viewer")).toBe(false);
  });
});

describe("can", () => {
  it("gives each role its abilities", () => {
    const v = member("viewer"), c = member("creator"), p = member("publisher"), a = member("admin");
    expect([v, c, p, a].map((m) => can.createPost(m))).toEqual([false, true, true, true]);
    expect([v, c, p, a].map((m) => can.uploadMedia(m))).toEqual([false, true, true, true]);
    expect([v, c, p, a].map((m) => can.plan(m))).toEqual([false, true, true, true]);
    expect([v, c, p, a].map((m) => can.approve(m))).toEqual([false, false, true, true]);
    expect([v, c, p, a].map((m) => can.deleteCampaign(m))).toEqual([false, false, true, true]);
    expect([v, c, p, a].map((m) => can.manageTeam(m))).toEqual([false, false, false, true]);
    expect([v, c, p, a].map((m) => can.manageSettings(m))).toEqual([false, false, false, true]);
    expect(can.createPost(null)).toBe(false);
  });

  it("editPost: creators only their own unpublished posts; publishers any", () => {
    const c = member("creator");
    expect(can.editPost(c, post())).toBe(true);
    expect(can.editPost(c, post({ status: "published" }))).toBe(false);
    expect(can.editPost(c, post({ createdBy: "someone@x.org" }))).toBe(false);
    expect(can.editPost(member("viewer", { id: "creator@x.org" }), post())).toBe(false);
    expect(can.editPost(member("publisher"), post({ createdBy: "someone@x.org", status: "published" }))).toBe(true);
    expect(can.editPost(null, post())).toBe(false);
  });

  it("publishTo respects a publisher's platform list", () => {
    expect(can.publishTo(member("publisher"), "facebook")).toBe(true); // empty list = all
    const limited = member("publisher", { platforms: ["instagram"] });
    expect(can.publishTo(limited, "instagram")).toBe(true);
    expect(can.publishTo(limited, "facebook")).toBe(false);
    expect(can.publishTo(member("admin", { platforms: ["instagram"] }), "facebook")).toBe(true);
    expect(can.publishTo(member("creator"), "facebook")).toBe(false);
    expect(can.publishTo(null, "facebook")).toBe(false);
  });
});
