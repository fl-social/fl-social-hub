import type { Member, Post, Role } from "./types";

const RANK: Record<Role, number> = { viewer: 0, creator: 1, publisher: 2, admin: 3 };

export const atLeast = (m: Pick<Member, "role"> | null | undefined, role: Role) =>
  !!m && RANK[m.role] >= RANK[role];

export const can = {
  manageTeam: (m?: Member | null) => atLeast(m, "admin"),
  manageSettings: (m?: Member | null) => atLeast(m, "admin"),
  createPost: (m?: Member | null) => atLeast(m, "creator"),
  uploadMedia: (m?: Member | null) => atLeast(m, "creator"),
  approve: (m?: Member | null) => atLeast(m, "publisher"),
  editPost: (m: Member | null | undefined, post: Post) =>
    atLeast(m, "publisher") ||
    (atLeast(m, "creator") && post.createdBy === m!.id && post.status !== "published"),
  plan: (m?: Member | null) => atLeast(m, "creator"),
  deleteCampaign: (m?: Member | null) => atLeast(m, "publisher"),
  /** May mark/publish on this specific platform. */
  publishTo: (m: Member | null | undefined, platform: string) =>
    atLeast(m, "admin") ||
    (atLeast(m, "publisher") && (m!.platforms.length === 0 || m!.platforms.includes(platform))),
};
