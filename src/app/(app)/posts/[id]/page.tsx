import { displayName } from "@/lib/member-name";
import Link from "next/link";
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
import { CopyButton } from "@/components/copy-button";
import { MediaThumb } from "@/components/media-thumb";
import { approvePostAction, deletePostAction, markPostedAction, requestChangesAction, retryPublishAction } from "../../../actions";
import { autoPlatforms } from "@/lib/publisher";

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
  const [media, members, scope, auto] = await Promise.all([listMedia(), listMembers(), groupScope(me), autoPlatforms(post.groupId)]);
  const names = new Map(members.map((m) => [m.id, displayName(m)]));
  const editable = can.editPost(me, post) && post.status !== "published";
  const postMedia = post.mediaIds.map((id) => media.find((m) => m.id === id)).filter(Boolean);

  return (
    <>
      <PageHeader
        title={post.title}
        subtitle={`By ${names.get(post.createdBy) ?? post.createdBy} · ${fmtDate(post.scheduledAt)}`}
        action={<StatusPill status={post.status} />}
      />
      {saved && <p className="mb-4 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">Saved.</p>}
      {post.reviewNote && (
        <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          <strong>Reviewer note:</strong> {post.reviewNote}
        </p>
      )}

      {/* Review */}
      {post.status === "pending_approval" && can.approve(me) && (
        <form action={approvePostAction} className="card mb-6 space-y-3 p-4">
          <input type="hidden" name="id" value={post.id} />
          <h2 className="font-semibold">Review this post</h2>
          <textarea name="note" rows={2} className="input" placeholder="Optional note for the creator" />
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary">Approve</button>
            <button formAction={requestChangesAction} className="btn-ghost">Request changes</button>
          </div>
        </form>
      )}

      {/* Posting hand-off */}
      {(post.status === "approved" || post.status === "published") && (
        <section className="mb-8">
          <h2 className="mb-3 font-semibold">Post it</h2>
          <p className="mb-3 text-sm text-muted">
            Automatic publishing arrives once each platform is connected. For now, copy the caption, post it, and mark it done.
          </p>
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
                        <form action={retryPublishAction} className="mt-2">
                          <input type="hidden" name="id" value={post.id} />
                          <input type="hidden" name="platform" value={t.platform} />
                          <button className="btn-primary py-1.5 text-xs">Try again</button>
                        </form>
                      )}
                    </div>
                  )}
                  {t.state !== "posted" && can.publishTo(me, t.platform) && (!auto.has(t.platform) || t.state === "failed") && (
                    <div className="flex flex-wrap items-center gap-2">
                      {capLabel && <CopyButton text={text} label={`Copy ${capLabel.toLowerCase()}`} />}
                      <form action={markPostedAction} className="flex flex-1 flex-wrap gap-2">
                        <input type="hidden" name="id" value={post.id} />
                        <input type="hidden" name="platform" value={t.platform} />
                        <input name="url" type="url" placeholder="Link to the live post (optional)" className="input min-w-48 flex-1" />
                        <button className="btn-primary">Mark posted</button>
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {editable ? (
        <>
          <h2 className="mb-3 font-semibold">Edit</h2>
          <Composer post={post} media={media} canApprove={can.approve(me)} canUpload={can.uploadMedia(me)} groups={scope.groups.map((g) => ({ id: g.id, name: g.name, color: g.color }))} defaultGroupId={newItemGroup(scope)} zazaEnabled={geminiConfigured()} />
          <form action={deletePostAction} className="mt-8 border-t border-line pt-4">
            <input type="hidden" name="id" value={post.id} />
            <button className="text-sm text-accent hover:underline">Delete this post</button>
          </form>
        </>
      ) : (
        post.status !== "approved" && post.status !== "published" && (
          <div className="card p-4">
            <p className="whitespace-pre-wrap text-sm">{post.caption}</p>
          </div>
        )
      )}
      <p className="mt-8 text-sm"><Link href="/calendar" className="text-accent hover:underline">← Back to calendar</Link></p>
    </>
  );
}
