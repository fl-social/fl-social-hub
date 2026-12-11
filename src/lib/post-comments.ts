import type { Post, PostComment } from "./types";

/**
 * A post's review thread, oldest first. Posts from before the thread existed only have a single
 * `reviewNote`; that note is shown (and kept) as the first entry.
 */
export function threadOf(post: Post): PostComment[] {
  if (post.comments?.length) return post.comments;
  if (!post.reviewNote) return [];
  return [{
    id: `legacy-${post.id}`,
    by: post.status === "changes_requested" ? "" : post.approvedBy ?? "",
    at: post.approvedAt ?? post.updatedAt,
    text: post.reviewNote,
    kind: post.status === "changes_requested" ? "changes" : "comment",
  }];
}

/** Longest comment or review note kept. */
export const COMMENT_MAX = 2000;
