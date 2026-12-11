"use server";

import fs from "fs";
import path from "path";
import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/session";
import { atLeast, can } from "@/lib/permissions";
import { getMedia, listPostsByStatus, logActivity, updatePost } from "@/lib/data";
import { db } from "@/lib/db";
import { driveTrash } from "@/lib/drive";
import { groupScope } from "@/lib/groups";
import type { MediaItem, Post } from "@/lib/types";

/** Creators may delete their own uploads; publishers and admins may delete anything. */
const mayDelete = (me: Awaited<ReturnType<typeof requireMember>>, item: MediaItem) =>
  atLeast(me, "publisher") || (can.uploadMedia(me) && item.uploadedBy === me.id);

const uses = (p: Post, id: string) => p.mediaIds.includes(id) || p.thumbnail?.mediaId === id;

export async function deleteMediaAction(id: string): Promise<{ error?: string; driveNote?: string }> {
  const me = await requireMember();
  const item = await getMedia(id);
  if (!item) return {};
  if (!mayDelete(me, item)) return { error: "You can only delete media you uploaded. Ask a publisher to remove this one." };

  // Don't pull a file out from under a post that's waiting to go out.
  const waiting = (await listPostsByStatus("pending_approval", "approved")).filter((p) => uses(p, id));
  if (waiting.length) {
    const scope = await groupScope(me);
    const seen = waiting.filter((p) => scope.groups.some((g) => g.id === scope.groupOf(p).id));
    const names = seen.slice(0, 3).map((p) => `"${p.title || "Untitled post"}"`);
    const more = waiting.length - names.length;
    const list = [names.join(", "), more > 0 && `${more} other post${more === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
    return { error: `This is used by ${list}, which ${waiting.length === 1 ? "is" : "are"} waiting for approval or scheduled to go out. Take it off ${waiting.length === 1 ? "that post" : "those posts"} first.` };
  }

  // Drafts just lose it from their picks.
  const drafts = await listPostsByStatus("draft", "changes_requested");
  for (const p of drafts.filter((d) => uses(d, id))) {
    await updatePost(p.id, (cur) => ({
      ...cur,
      mediaIds: cur.mediaIds.filter((m) => m !== id),
      thumbnail: cur.thumbnail?.mediaId === id ? undefined : cur.thumbnail,
    }));
  }

  let driveNote: string | undefined;
  if (item.storage === "drive" && item.driveFileId) {
    try { await driveTrash(item.driveFileId); }
    catch { driveNote = "It's gone from the library, but the file couldn't be moved to the Drive bin. You can remove it in Google Drive."; }
  } else if (item.storage === "local") {
    fs.rmSync(path.join(process.cwd(), ".data", "uploads", item.id), { force: true });
  }

  await (await db()).remove("media", id);
  await logActivity(me.id, "deleted media", item.name);
  revalidatePath("/media");
  return { driveNote };
}
