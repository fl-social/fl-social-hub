import { displayName } from "@/lib/member-name";
import Link from "next/link";
import { groupScope } from "@/lib/groups";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getMedia, listMembers, listPostsByStatus } from "@/lib/data";
import { platformById } from "@/lib/platforms";
import { Empty, PageHeader, PlatformChip, PlatformIcon, fmtDate } from "@/components/ui";
import { MediaThumb } from "@/components/media-thumb";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import type { MediaItem } from "@/lib/types";
import { reviewPostAction } from "../../actions";

export default async function ApprovalsPage() {
  const me = await requireCan((m) => can.approve(m));
  const scope = await groupScope(me);
  const [allPosts, members] = await Promise.all([listPostsByStatus("pending_approval"), listMembers()]);
  const pending = allPosts
    .filter(scope.inScope)
    .filter((p) => p.status === "pending_approval")
    .sort((a, b) => (a.scheduledAt ?? a.updatedAt).localeCompare(b.scheduledAt ?? b.updatedAt));
  const names = new Map(members.map((m) => [m.id, displayName(m)]));
  const mediaIds = [...new Set(pending.flatMap((p) => p.mediaIds.slice(0, 4)))];
  const media = new Map(
    (await Promise.all(mediaIds.map((id) => getMedia(id).catch(() => null)))).filter((m): m is MediaItem => !!m).map((m) => [m.id, m]),
  );

  return (
    <>
      <PageHeader title="Approvals" doodle="check" subtitle="Posts waiting for a publisher to review." />
      {pending.length === 0 ? (
        <Empty title="All caught up!" doodle="party">Nothing is waiting for approval.</Empty>
      ) : (
        <ul className="stagger space-y-3">
          {pending.map((p) => {
            const thumbs = p.mediaIds.slice(0, 4).map((id) => media.get(id)).filter((m): m is MediaItem => !!m);
            const custom = p.captionMode === "custom" ? p.targets.filter((t) => t.caption && t.caption !== p.caption && platformById(t.platform)) : [];
            return (
              <li key={p.id} className="card p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/posts/${p.id}`} className="font-medium hover:text-accent hover:underline">{p.title}</Link>
                  <span className="text-xs text-muted">{p.publishMode === "now" ? "Publishes as soon as it's approved" : fmtDate(p.scheduledAt)}</span>
                </div>
                <div className="mt-2 flex gap-3">
                  {thumbs.length > 0 && (
                    <div className="flex shrink-0 gap-1.5">
                      {thumbs.map((m) => <MediaThumb key={m.id} item={m} className="w-16 sm:w-20" />)}
                      {p.mediaIds.length > thumbs.length && <span className="self-end text-xs text-muted">+{p.mediaIds.length - thumbs.length}</span>}
                    </div>
                  )}
                  <p className="line-clamp-3 min-w-0 whitespace-pre-wrap text-sm text-muted">{p.caption || <em>No caption</em>}</p>
                </div>
                {custom.length > 0 && (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-xs font-semibold text-accent">Different text on {custom.length} platform{custom.length === 1 ? "" : "s"}</summary>
                    <ul className="mt-2 space-y-2">
                      {custom.map((t) => (
                        <li key={t.platform} className="rounded-2xl bg-surface-2 p-3">
                          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold"><PlatformIcon id={t.platform} size={13} /> {platformById(t.platform)!.name}</div>
                          <p className="line-clamp-4 whitespace-pre-wrap">{t.caption}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted">by {names.get(p.createdBy) ?? p.createdBy} ·</span>
                  {p.targets.map((t) => <PlatformChip key={t.platform} id={t.platform} />)}
                </div>
                <ActionForm action={reviewPostAction} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                  <input type="hidden" name="id" value={p.id} />
                  <label className="sr-only" htmlFor={`note-${p.id}`}>Note for {names.get(p.createdBy) ?? "the creator"}</label>
                  <textarea id={`note-${p.id}`} name="note" rows={1} maxLength={2000} className="input min-w-48 flex-1" placeholder="Note (needed to request changes)" />
                  {p.publishMode === "now" ? (
                    <ConfirmButton className="btn-primary" name="decision" value="approve" title="Approve and publish now?" message="It goes out straight away on every connected platform." confirmLabel="Approve and publish">
                      Approve
                    </ConfirmButton>
                  ) : (
                    <SubmitButton name="decision" value="approve" pendingLabel="Saving…">Approve</SubmitButton>
                  )}
                  <SubmitButton name="decision" value="changes" className="btn-ghost" pendingLabel="Saving…">Request changes</SubmitButton>
                </ActionForm>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
