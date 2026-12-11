"use client";

import { useActionState, useEffect, useState } from "react";
import { savePostWithRepeatAction, seriesForPostAction } from "@/app/recurring-actions";
import type { FormState } from "@/app/actions";
import { PLATFORMS, platformById } from "@/lib/platforms";
import { PLATFORM_SETTINGS, defaultOptions, validateOptions } from "@/lib/platform-settings";
import type { MediaItem, Post } from "@/lib/types";
import type { HistoryPoint } from "./best-times";
import { PlatformIcon } from "./ui";
import { ThumbnailPicker } from "./thumbnail-picker";
import { MediaSection } from "./composer/media-section";
import { CaptionSection } from "./composer/caption-section";
import { PlatformTabs } from "./composer/platform-tabs";
import { ScheduleSection } from "./composer/schedule-section";
import { useDraftAutosave } from "./composer/use-draft-autosave";
import { toLocalInput, toggle, type Draft } from "./composer/utils";

export function Composer({
  post, media, canApprove, canUpload, groups, defaultGroupId, zazaEnabled = false, initialDate, initialMode, history, initialMediaIds,
}: {
  /** Media to attach straight away, e.g. a video just made in the Studio. */
  initialMediaIds?: string[];
  /** New post started from a calendar day (YYYY-MM-DD) and whether it should be scheduled. */
  initialDate?: string;
  initialMode?: "draft" | "schedule";
  /** Per profile group, per platform: recent posts' times and engagement, for "Best times to post". */
  history?: Record<string, Record<string, HistoryPoint[]>>;
  zazaEnabled?: boolean;
  post?: Post; media: MediaItem[]; canApprove: boolean; canUpload: boolean;
  groups: { id: string; name: string; color: string }[]; defaultGroupId: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(savePostWithRepeatAction, undefined);
  const [d, setDraft] = useState<Draft>(() => ({
    title: post?.title ?? "",
    caption: post?.caption ?? "",
    captionMode: post?.captionMode ?? (post?.targets.some((t) => t.caption) ? "custom" : "same"),
    overrides: Object.fromEntries((post?.targets ?? []).filter((t) => t.caption).map((t) => [t.platform, t.caption!])),
    selected: post ? post.targets.map((t) => t.platform).filter((id) => PLATFORMS.some((p) => p.id === id)) : ["youtube", "facebook", "instagram"],
    options: Object.fromEntries(PLATFORMS.map((p) => [p.id, { ...defaultOptions(p.id), ...(post?.targets.find((t) => t.platform === p.id)?.options ?? {}) }])),
    mediaIds: post?.mediaIds ?? initialMediaIds ?? [],
    thumbnail: post?.thumbnail,
    mode: post?.publishMode ?? (post?.scheduledAt ? "schedule" : initialMode ?? "draft"),
    when: post?.scheduledAt ? toLocalInput(post.scheduledAt) : initialDate ? `${initialDate}T09:00` : "",
    groupId: post?.groupId && groups.some((g) => g.id === post.groupId) ? post.groupId : defaultGroupId,
    repeat: "none",
    repeatEnd: "",
  }));
  const set = (patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => setDraft((x) => ({ ...x, ...(typeof patch === "function" ? patch(x) : patch) }));
  const [tab, setTab] = useState<string>(d.selected[0] ?? "youtube");
  const [library, setLibrary] = useState<MediaItem[]>(media);
  const [tz, setTz] = useState(0);
  const [clientError, setClientError] = useState<string>();
  const [seriesId, setSeriesId] = useState<string>();
  const [seriesLoaded, setSeriesLoaded] = useState(!post);
  useEffect(() => setTz(new Date().getTimezoneOffset()), []);

  // Editing a post that starts a repeating series: show its repeat.
  useEffect(() => {
    if (!post) return;
    let live = true;
    seriesForPostAction(post.id).then((s) => {
      if (!live) return;
      if (s) { setSeriesId(s.id); setDraft((x) => ({ ...x, repeat: s.freq, repeatEnd: s.endDate ?? "" })); }
    }).catch(() => undefined).finally(() => live && setSeriesLoaded(true));
    return () => { live = false; };
  }, [post]);

  // Title and caption suggested in the Studio for a clip that's just been made.
  useEffect(() => {
    if (post || !initialMediaIds?.length) return;
    try {
      const raw = sessionStorage.getItem("tables:studio-draft");
      if (!raw) return;
      sessionStorage.removeItem("tables:studio-draft");
      const s = JSON.parse(raw) as { title?: string; caption?: string };
      setDraft((x) => ({ ...x, caption: s.caption || x.caption, title: x.title || s.title || "" }));
    } catch { /* nothing to pre-fill */ }
  }, [post, initialMediaIds]);

  const autosave = useDraftAutosave({
    key: `tables:composer-draft:${post?.id ?? "new"}`, draft: d, serverUpdatedAt: post?.updatedAt, pending, error: state?.error, ready: seriesLoaded,
  });

  const group = groups.find((g) => g.id === d.groupId);
  const chosen = d.mediaIds.map((id) => library.find((m) => m.id === id)).filter(Boolean) as MediaItem[];
  const firstVideo = chosen.find((m) => m.mimeType.startsWith("video/"));
  const activeTab = d.selected.includes(tab) ? tab : d.selected[0];
  const thumbPlatforms = d.selected.filter((p) => PLATFORM_SETTINGS[p]?.thumbnail(d.options[p]));
  const textFor = (p: string) => (d.captionMode === "custom" ? d.overrides[p] ?? d.caption : d.caption);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    setClientError(undefined);
    const stop = (msg: string, p?: string) => { e.preventDefault(); setClientError(msg); if (p) setTab(p); };
    for (const p of d.selected) {
      const info = platformById(p)!;
      const err = validateOptions(p, info.name, d.options[p]);
      if (err) return stop(err, p);
      if (PLATFORM_SETTINGS[p]?.captionLabel(d.options[p]) && textFor(p).length > info.captionLimit) {
        return stop(`${info.name} caption is ${textFor(p).length} characters (limit ${info.captionLimit}).`, p);
      }
    }
    if (d.mode === "schedule" && !d.when) return stop("Pick a date and time to schedule it.");
    if (d.mode === "schedule" && new Date(d.when) <= new Date()) return stop("Pick a time in the future, or choose Publish now.");
    if (d.mode === "schedule" && d.repeat !== "none" && d.repeatEnd && d.repeatEnd < d.when.slice(0, 10)) return stop("The repeat end date is before the first post.");
    autosave.markSubmitted();
  }

  const primaryLabel =
    d.mode === "draft" ? "Save draft" :
    d.mode === "now" ? (canApprove ? "Approve & publish now" : "Send for approval · publish now") :
    canApprove ? "Approve & schedule" : "Send for approval · schedule";

  return (
    <form action={action} onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[1fr_340px]">
      {post && <input type="hidden" name="id" value={post.id} />}
      <input type="hidden" name="tzOffset" value={tz} />
      <input type="hidden" name="intent" value={d.mode} />
      <input type="hidden" name="captionMode" value={d.captionMode} />
      <input type="hidden" name="options" value={JSON.stringify(Object.fromEntries(d.selected.map((p) => [p, d.options[p]])))} />
      <input type="hidden" name="thumbnail" value={d.thumbnail && thumbPlatforms.length ? JSON.stringify(d.thumbnail) : ""} />
      <input type="hidden" name="scheduledAt" value={d.mode === "schedule" ? d.when : ""} />
      <input type="hidden" name="groupId" value={d.groupId} />
      {seriesId && <input type="hidden" name="repeatSeriesId" value={seriesId} />}
      {d.mode !== "schedule" && <input type="hidden" name="repeat" value="none" />}
      {d.mediaIds.map((id) => <input key={id} type="hidden" name="mediaIds" value={id} />)}
      {d.captionMode === "custom" && d.selected.map((p) => d.overrides[p] !== undefined && <input key={p} type="hidden" name={`caption_${p}`} value={d.overrides[p]} />)}
      {d.selected.map((p) => <input key={p} type="hidden" name="platforms" value={p} />)}

      <div className="min-w-0 space-y-5">
        {autosave.offer && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-lavender px-4 py-2.5 text-sm text-lavender-ink">
            <span>Restore unsaved changes from {new Date(autosave.offer.savedAt).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}?</span>
            <span className="flex gap-2">
              <button type="button" className="btn-primary py-1.5" onClick={() => autosave.restore((x) => { setDraft({ ...d, ...x }); if (x.selected[0]) setTab(x.selected[0]); })}>Restore</button>
              <button type="button" className="btn-ghost py-1.5" onClick={autosave.discard}>Discard</button>
            </span>
          </div>
        )}
        {(state?.error || clientError) && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{clientError ?? state?.error}</p>}

        <div>
          <label className="label" htmlFor="title">Title (internal)</label>
          <input id="title" name="title" value={d.title} onChange={(e) => set({ title: e.target.value })} required className="input" placeholder="e.g. Sunday service highlights – 7 Dec" />
        </div>

        <MediaSection
          library={library} chosen={chosen} mediaIds={d.mediaIds} canUpload={canUpload}
          onChange={(ids) => set({ mediaIds: ids })}
          onUploaded={(m) => { setLibrary((l) => [m, ...l]); set((x) => ({ mediaIds: [...x.mediaIds, m.id] })); }}
        />

        <CaptionSection
          title={d.title} caption={d.caption} captionMode={d.captionMode} selected={d.selected} options={d.options} textFor={textFor}
          groupId={d.groupId} zazaEnabled={zazaEnabled}
          onCaption={(v) => set({ caption: v })}
          onMode={(m) => set({ captionMode: m })}
          onZaza={(caption, per) => set((x) => (Object.keys(per).length ? { caption, overrides: { ...x.overrides, ...per }, captionMode: "custom" } : { caption }))}
        />

        <PlatformTabs
          selected={d.selected} active={activeTab} onTab={setTab} options={d.options}
          onOption={(p, k, v) => set((x) => ({ options: { ...x.options, [p]: { ...x.options[p], [k]: v } } }))}
          captionMode={d.captionMode} caption={d.caption} overrides={d.overrides}
          onOverride={(p, v) => set((x) => {
            const o = { ...x.overrides };
            if (v === undefined) delete o[p]; else o[p] = v;
            return { overrides: o };
          })}
          onCustomise={() => set({ captionMode: "custom" })}
          textFor={textFor} firstMedia={chosen[0]} title={d.title} accountName={group?.name ?? "Your page"} groupId={d.groupId}
        />

        {thumbPlatforms.length > 0 && (
          <section className="card p-4">
            <span className="label">Thumbnail / cover</span>
            <ThumbnailPicker
              video={firstVideo}
              value={d.thumbnail}
              onChange={(t) => set({ thumbnail: t })}
              library={library}
              onUploaded={(m) => setLibrary((l) => [m, ...l])}
              canUpload={canUpload}
              appliesTo={thumbPlatforms.map((p) => platformById(p)!.name)}
            />
          </section>
        )}
      </div>

      <aside className="space-y-5">
        {groups.length > 1 && (
          <div className="card p-4" style={{ borderTop: `6px solid ${group?.color ?? "var(--line)"}` }}>
            <label className="label" htmlFor="groupId-select">Profile group</label>
            <select id="groupId-select" className="input" value={d.groupId} onChange={(e) => set({ groupId: e.target.value })}>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-muted">Posts go out on this group&apos;s accounts.</p>
          </div>
        )}

        <div className="card p-4">
          <span className="label">Where should it go?</span>
          <div className="grid grid-cols-2 gap-2">
            {PLATFORMS.map((p) => {
              const on = d.selected.includes(p.id);
              return (
                <button type="button" key={p.id} aria-pressed={on} onClick={() => { set((x) => ({ selected: toggle(x.selected, p.id) })); if (!on) setTab(p.id); }}
                  className={`flex items-center gap-2 rounded-2xl border-2 px-2.5 py-2 text-left text-sm font-semibold transition hover:-translate-y-0.5 ${on ? "border-accent bg-accent-soft" : "border-line bg-surface text-muted"}`}>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface transition ${on ? "scale-110 shadow-soft" : ""}`}><PlatformIcon id={p.id} size={15} /></span>
                  <span className="truncate">{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <ScheduleSection
          mode={d.mode} onMode={(m) => set({ mode: m })}
          when={d.when} onWhen={(v) => set({ when: v })}
          repeat={d.repeat} onRepeat={(r) => set({ repeat: r })}
          repeatEnd={d.repeatEnd} onRepeatEnd={(v) => set({ repeatEnd: v })}
          selected={d.selected} history={history?.[d.groupId] ?? history?.[defaultGroupId]}
          canApprove={canApprove} pending={pending} primaryLabel={primaryLabel}
        />
      </aside>
    </form>
  );
}
