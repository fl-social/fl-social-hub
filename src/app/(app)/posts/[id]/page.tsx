import { displayName } from "@/lib/member-name";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getPost, listMedia, listMembers } from "@/lib/data";
import { groupScope, newItemGroup } from "@/lib/groups";
import { geminiConfigured } from "@/lib/gemini";
import { platformById } from "@/lib/platforms";
import { PageHeader, PlatformIcon, StatusPill, fmtDate } from "@/components/ui";
import { PLATFORM_SETTINGS } from "@/lib/platform-settings";
import { Composer } from "@/components/composer";
import { postingHistory } from "@/lib/channel-sync";
import { CopyButton } from "@/components/copy-button";
import { MediaThumb } from "@/components/media-thumb";
import { ConfirmButton } from "@/components/confirm-button";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { threadOf } from "@/lib/post-comments";
import { addPostCommentAction, deletePostAction, markPostedAction, retryPublishAction, reviewPostAction } from "../../../actions";
import { autoPlatforms } from "@/lib/publisher";
import { getSeries, seriesForPost } from "@/lib/recurring";
import { RepeatBadge } from "@/components/repeat-badge";

const KIND: Record<string, { t: string; c: string } | undefined> = {
  changes: { t: "Changes requested", c: "bg-warn-soft text-warn" },
  approved: { t: "Approved", c: "bg-ok-soft text-ok" },
  edited: { t: "Edited after review", c: "bg-lavender text-lavender-ink" },
  comment: undefined,
};

export default async function PostPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const me = await requireMember();
  const post = await getPost((await params).id);
  if (!post) notFound();
  // Members limited to certain profile groups can't open other groups' posts.
  const groupCheck = await groupScope(me);
  if (!groupCheck.groups.some((g) => g.id === groupCheck.groupOf(post).id)) notFound();
  const { saved } = await searchParams;
  const [media, members, scope, auto, series] = await Promise.all([
    listMedia(), listMembers(), groupScope(me), autoPlatforms(post.groupId),
    (post.recurringSeriesId ? getSeries(post.recurringSeriesId) : seriesForPost(post.id)).catch(() => null),
  ]);
  const names = new Map(members.map((m) => [m.id, displayName(m)]));
  const editable = can.editPost(me, post) && post.status !== "published";
  const postMedia = post.mediaIds.map((id) => media.find((m) => m.id === id)).filter(Boolean);
  const thread = threadOf(post);

  return (
    <>
      <PageHeader
        back={{ href: "/calendar", label: "Calendar" }}
        title={post.title}
        subtitle={`By ${names.get(post.createdBy) ?? post.createdBy} · ${fmtDate(post.scheduledAt)}`}
        action={
          <span className="flex flex-wrap items-center justify-end gap-2">
            {series && !series.stoppedAt && <RepeatBadge freq={series.rule.freq} copy={series.sourcePostId !== post.id} />}
            <StatusPill status={post.status} />
          </span>
        }
      />
      {saved && <p className="mb-4 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">Saved.</p>}
      {post.status === "changes_requested" && post.reviewNote && (
        <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          <strong>Changes requested:</strong> {post.reviewNote}
        </p>
      )}

      {/* Review */}
      {post.status === "pending_approval" && can.approve(me) && (
        <ActionForm action={reviewPostAction} className="card mb-6 space-y-3 p-4">
          <input type="hidden" name="id" value={post.id} />
          <h2 className="font-semibold">Review this post</h2>
          <label className="sr-only" htmlFor="review-note">Note for the creator</label>
          <textarea id="review-note" name="note" rows={2} maxLength={2000} className="input" placeholder="Note for the creator (needed when you request changes)" />
          <div className="flex flex-wrap gap-2">
            {post.publishMode === "now" ? (
              <ConfirmButton className="btn-primary" name="decision" value="approve" title="Approve and publish now?" message="It goes out straight away on every connected platform." confirmLabel="Approve and publish">
                Approve
              </ConfirmButton>
            ) : (
              <SubmitButton name="decision" value="approve" pendingLabel="Saving…">Approve</SubmitButton>
            )}
            <SubmitButton name="decision" value="changes" className="btn-ghost" pendingLabel="Saving…">Request changes</SubmitButton>
          </div>
        </ActionForm>
      )}

      {/* Posting hand-off */}
      {(post.status === "approved" || post.status === "published") && (
        <section className="mb-8">
          <h2 className="mb-3 font-semibold">Post it</h2>
          {!post.targets.some((t) => auto.has(t.platform)) ? (
            <p className="mb-3 text-sm text-muted">
              Automatic publishing arrives once each platform is connected. For now, copy the caption, post it, and mark it done.
            </p>
          ) : post.targets.some((t) => platformById(t.platform) && !auto.has(t.platform) && t.state !== "posted") ? (
            <p className="mb-3 text-sm text-muted">
              Connected platforms publish by themselves. For the others, copy the caption, post it, and mark it done.
            </p>
          ) : null}
          {post.thumbnail && (() => {
            const th = media.find((m) => m.id === post.thumbnail!.mediaId);
            return th ? (
              <div className="mb-3 flex items-center gap-3 rounded-2xl bg-surface-2 p-2 pr-4 text-sm">
                <a href={th.driveFileId ? `https://drive.google.com/file/d/${th.driveFileId}/view` : `/api/media/${th.id}/file`} target="_blank" rel="noreferrer" className="w-28 shrink-0" title="Open thumbnail">
                  <MediaThumb item={th} />
                </a>
                <span><strong>Thumbnail / cover</strong><br /><span className="text-xs text-muted">{post.thumbnail!.frameTime !== undefined ? `Frame at ${post.thumbnail!.frameTime}s of the video` : "Custom image"}. Download it and set it as the cover where supported.</span></span>
              </div>
            ) : null;
          })()}
          {postMedia.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {postMedia.map((m) => m && (
                <a key={m.id} href={m.driveFileId ? `https://drive.google.com/file/d/${m.driveFileId}/view` : `/api/media/${m.id}/file`}
                   target="_blank" rel="noreferrer" className="w-20" title={`Open ${m.name}`}>
                  <MediaThumb item={m} />
                </a>
              ))}
            </div>
          )}
          <ul className="space-y-3">
            {post.targets.map((t) => {
              const p = platformById(t.platform);
              if (!p) return null;
              const settings = PLATFORM_SETTINGS[t.platform];
              const o = t.options ?? {};
              const capLabel = settings?.captionLabel(o);
              const text = capLabel ? t.caption ?? post.caption : "";
              const details = (settings?.fields ?? [])
                .filter((f) => (!f.when || f.when(o)) && o[f.key] !== undefined && o[f.key] !== "")
                .map((f) => ({
                  key: f.key, label: f.label, copyable: f.type === "text" || f.type === "url" || f.type === "textarea",
                  value: f.type === "toggle" ? (o[f.key] ? "Yes" : "No") : f.type === "select" ? f.choices?.find((c) => c.value === o[f.key])?.label ?? String(o[f.key]) : String(o[f.key]),
                }));
              return (
                <li key={t.platform} className="card p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-medium">
                      <PlatformIcon id={p.id} size={18} />
                      {p.name}
                    </div>
                    {t.state === "posted" ? (
                      <span className="pill bg-ok-soft text-ok">
                        {t.auto ? "Published automatically" : "Posted"} {t.postedAt && fmtDate(t.postedAt)}{t.auto ? "" : ` by ${names.get(t.postedBy ?? "") ?? t.postedBy}`}
                      </span>
                    ) : t.state === "sending" ? (
                      <span className="pill bg-lavender text-lavender-ink">Sending…</span>
                    ) : t.state === "failed" ? (
                      <span className="pill bg-danger-soft text-danger">Couldn&apos;t publish</span>
                    ) : auto.has(t.platform) ? (
                      <span className="pill bg-lavender text-lavender-ink">
                        {post.status === "approved" ? (post.publishMode === "now" ? "Publishing now" : `Publishes automatically${post.scheduledAt ? ` ${fmtDate(post.scheduledAt)}` : ""}`) : "Publishes automatically once approved"}
                      </span>
                    ) : (
                      <span className="pill bg-surface-2 text-muted">Not posted yet</span>
                    )}
                  </div>
                  {details.length > 0 && (
                    <dl className="mb-3 grid gap-2 sm:grid-cols-2">
                      {details.map((d) => (
                        <div key={d.key} className={`rounded-2xl bg-surface-2 px-3 py-2 ${d.key === "title" || d.key === "link" ? "sm:col-span-2" : ""}`}>
                          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{d.label}</dt>
                          <dd className="flex items-start justify-between gap-2 text-sm font-medium">
                            <span className="break-words">{d.value}</span>
                            {d.copyable && t.state !== "posted" && <CopyButton text={d.value} label="Copy" />}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {capLabel ? (
                    <>
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{capLabel}</div>
                      <p className="mb-3 whitespace-pre-wrap rounded-2xl bg-surface-2 p-3 text-sm">{text || <em className="text-muted">No caption</em>}</p>
                    </>
                  ) : (
                    <p className="mb-3 text-xs text-muted">{t.platform === "youtube" ? "Short: the title is the caption." : "No caption for this type."}</p>
                  )}
                  {t.postedUrl && (
                    <a href={t.postedUrl} target="_blank" rel="noreferrer" className="mb-2 block truncate text-sm text-accent hover:underline">{t.postedUrl}</a>
                  )}
                  {t.state === "failed" && (
                    <div className="mb-3 rounded-2xl bg-danger-soft px-3 py-2 text-sm text-danger">
                      {t.error}
                      {can.publishTo(me, t.platform) && (post.status === "approved") && (
                        <ActionForm action={retryPublishAction} className="mt-2 space-y-1" messageClassName="text-xs">
                          <input type="hidden" name="id" value={post.id} />
                          <input type="hidden" name="platform" value={t.platform} />
                          <SubmitButton className="btn-primary py-1.5 text-xs" pendingLabel="Trying…">Try again</SubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  )}
                  {t.state !== "posted" && can.publishTo(me, t.platform) && (!auto.has(t.platform) || t.state === "failed") && (
                    <div className="flex flex-wrap items-center gap-2">
                      {capLabel && <CopyButton text={text} label={`Copy ${capLabel.toLowerCase()}`} />}
                      <ActionForm action={markPostedAction} className="flex flex-1 flex-wrap gap-2">
                        <input type="hidden" name="id" value={post.id} />
                        <input type="hidden" name="platform" value={t.platform} />
                        <input name="url" type="url" placeholder="Link to the live post (optional)" aria-label={`Link to the live ${p.name} post (optional)`} className="input min-w-48 flex-1" />
                        <SubmitButton pendingLabel="Saving…">Mark posted</SubmitButton>
                      </ActionForm>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Review thread */}
      {(thread.length > 0 || can.createPost(me)) && (
        <section id="comments" className="mb-8 scroll-mt-6">
          <h2 className="mb-3 font-semibold">Comments and review</h2>
          {thread.length > 0 ? (
            <ol className="mb-3 space-y-2">
              {thread.map((c) => {
                const kind = KIND[c.kind ?? "comment"];
                return (
                  <li key={c.id} className="card p-3 text-sm">
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <strong className="text-ink">{c.by ? names.get(c.by) ?? c.by : "Reviewer"}</strong>
                      {kind && <span className={`pill py-0 text-[11px] ${kind.c}`}>{kind.t}</span>}
                      <span>{fmtDate(c.at)}</span>
                    </div>
                    {c.text && <p className="whitespace-pre-wrap">{c.text}</p>}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mb-3 text-sm text-muted">No comments yet.</p>
          )}
          {can.createPost(me) && (
            <ActionForm action={addPostCommentAction} resetOnSuccess className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={post.id} />
              <label className="sr-only" htmlFor="comment-text">Add a comment</label>
              <textarea id="comment-text" name="text" rows={2} maxLength={2000} required className="input min-w-48 flex-1" placeholder="Add a comment for the team" />
              <SubmitButton className="btn-ghost" pendingLabel="Adding…">Add comment</SubmitButton>
            </ActionForm>
          )}
        </section>
      )}

      {editable ? (
        <>
          <h2 className="mb-3 font-semibold">Edit</h2>
          <Composer post={post} media={media} canApprove={can.approve(me)} canUpload={can.uploadMedia(me)} groups={scope.groups.map((g) => ({ id: g.id, name: g.name, color: g.color }))} defaultGroupId={newItemGroup(scope)} zazaEnabled={geminiConfigured()} history={await postingHistory()} />
          <form action={deletePostAction} className="mt-8 border-t border-line pt-4">
            <input type="hidden" name="id" value={post.id} />
            <ConfirmButton danger className="btn text-danger hover:bg-danger-soft" title="Delete this post?" message="It's removed for everyone. Anything already posted on social media stays up." confirmLabel="Delete post">
              Delete this post
            </ConfirmButton>
          </form>
        </>
      ) : (
        post.status !== "approved" && post.status !== "published" && (
          <div className="card p-4">
            <p className="whitespace-pre-wrap text-sm">{post.caption}</p>
          </div>
        )
      )}
    </>
  );
}
