"use client";

import { useActionState, useEffect, useState } from "react";
import { X } from "lucide-react";
import { savePostAction, type FormState } from "@/app/actions";
import { PLATFORMS } from "@/lib/platforms";
import type { MediaItem, Post } from "@/lib/types";
import { Uploader } from "./uploader";
import { MediaThumb } from "./media-thumb";
import { PlatformIcon } from "./ui";
import { ZazaAvatar } from "./zaza-avatar";

function toLocalInput(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function Composer({
  post, media, canApprove, canUpload, groups, defaultGroupId, zazaEnabled = false,
}: {
  zazaEnabled?: boolean;
  post?: Post; media: MediaItem[]; canApprove: boolean; canUpload: boolean;
  groups: { id: string; name: string; color: string }[]; defaultGroupId: string;
}) {
  const [groupId, setGroupId] = useState(post?.groupId && groups.some((g) => g.id === post.groupId) ? post.groupId : defaultGroupId);
  const group = groups.find((g) => g.id === groupId);
  const [state, action, pending] = useActionState<FormState, FormData>(savePostAction, undefined);
  const [caption, setCaption] = useState(post?.caption ?? "");
  const [selected, setSelected] = useState<string[]>(
    post ? post.targets.map((t) => t.platform).filter((id) => PLATFORMS.some((p) => p.id === id)) : ["youtube", "facebook", "instagram"],
  );
  const [overrides, setOverrides] = useState<Record<string, string>>(
    Object.fromEntries((post?.targets ?? []).filter((t) => t.caption).map((t) => [t.platform, t.caption!])),
  );
  const [openOverride, setOpenOverride] = useState<string | null>(null);
  const [library, setLibrary] = useState<MediaItem[]>(media);
  const [mediaIds, setMediaIds] = useState<string[]>(post?.mediaIds ?? []);
  const [showLibrary, setShowLibrary] = useState(false);
  const [tz, setTz] = useState(0);
  const [zazaOpen, setZazaOpen] = useState(false);
  const [zazaNote, setZazaNote] = useState("");
  const [zazaBusy, setZazaBusy] = useState(false);
  const [zazaError, setZazaError] = useState<string>();
  async function askZaza() {
    setZazaBusy(true);
    setZazaError(undefined);
    try {
      const title = (document.getElementById("title") as HTMLInputElement | null)?.value ?? "";
      const res = await fetch("/api/zaza/caption", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, draft: caption, instructions: zazaNote, platforms: selected }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Zaza couldn't write that.");
      setCaption(data.caption);
      setOverrides((o) => ({ ...o, ...data.perPlatform }));
      setZazaOpen(false);
    } catch (e) {
      setZazaError((e as Error).message);
    } finally {
      setZazaBusy(false);
    }
  }
  useEffect(() => setTz(new Date().getTimezoneOffset()), []);

  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const chosen = mediaIds.map((id) => library.find((m) => m.id === id)).filter(Boolean) as MediaItem[];

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {post && <input type="hidden" name="id" value={post.id} />}
      <input type="hidden" name="tzOffset" value={tz} />
      {mediaIds.map((id) => <input key={id} type="hidden" name="mediaIds" value={id} />)}

      <div className="space-y-5">
        {state?.error && <p className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent">{state.error}</p>}

        <div>
          <label className="label" htmlFor="title">Title (internal)</label>
          <input id="title" name="title" defaultValue={post?.title} required className="input" placeholder="e.g. Sunday service highlights – 7 Dec" />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label className="label mb-0" htmlFor="caption">Caption</label>
            {zazaEnabled && (
              <button type="button" onClick={() => setZazaOpen((o) => !o)} className="pill border-2 border-line bg-surface py-1 transition hover:-translate-y-0.5 hover:border-accent hover:text-accent">
                <ZazaAvatar size={20} animated={false} /> Write with Zaza
              </button>
            )}
          </div>
          {zazaOpen && (
            <div className="mb-2 rounded-3xl bg-lavender p-3 text-lavender-ink animate-pop">
              <div className="flex items-start gap-2">
                <ZazaAvatar size={36} />
                <div className="flex-1 space-y-2">
                  <p className="text-sm">{caption.trim() ? "I'll polish your caption" : "I'll write a caption from the title"}{selected.length ? ` and tailor it for ${selected.length} platform${selected.length === 1 ? "" : "s"}` : ""}. Anything I should know?</p>
                  <input value={zazaNote} onChange={(e) => setZazaNote(e.target.value)} className="input bg-surface" placeholder="e.g. invite people to the youth night, mention it's free, playful tone" aria-label="Instructions for Zaza" />
                  {zazaError && <p className="text-xs text-danger">{zazaError}</p>}
                  <button type="button" onClick={askZaza} disabled={zazaBusy} className="btn-primary py-2">{zazaBusy ? "Writing…" : caption.trim() ? "Polish it" : "Write it"}</button>
                </div>
              </div>
            </div>
          )}
          <textarea
            id="caption" name="caption" rows={6} value={caption} onChange={(e) => setCaption(e.target.value)}
            className="input resize-y" placeholder="What do you want to say?"
          />
          <div className="mt-1 text-right text-xs text-muted">{caption.length} characters</div>
        </div>

        <div>
          <span className="label">Media</span>
          {chosen.length > 0 && (
            <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {chosen.map((m) => (
                <li key={m.id} className="relative">
                  <MediaThumb item={m} />
                  <button
                    type="button" aria-label={`Remove ${m.name}`}
                    onClick={() => setMediaIds((ids) => ids.filter((x) => x !== m.id))}
                    className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-xs text-white"
                  ><X className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" onClick={() => setShowLibrary((s) => !s)}>
              {showLibrary ? "Hide library" : `Choose from library (${library.length})`}
            </button>
          </div>
          {showLibrary && (
            <ul className="mt-3 grid max-h-80 grid-cols-3 gap-2 overflow-y-auto rounded-lg border border-line p-2 sm:grid-cols-5">
              {library.map((m) => (
                <li key={m.id}>
                  <button
                    type="button" onClick={() => setMediaIds((ids) => toggle(ids, m.id))}
                    className={`block w-full rounded-lg ring-2 ${mediaIds.includes(m.id) ? "ring-accent" : "ring-transparent"}`}
                  >
                    <MediaThumb item={m} />
                  </button>
                </li>
              ))}
              {library.length === 0 && <li className="col-span-full p-4 text-center text-sm text-muted">Library is empty.</li>}
            </ul>
          )}
          {canUpload && (
            <div className="mt-3">
              <Uploader
                compact
                onUploaded={(m) => {
                  setLibrary((l) => [m, ...l]);
                  setMediaIds((ids) => [...ids, m.id]);
                }}
              />
            </div>
          )}
        </div>
      </div>

      <aside className="space-y-5">
        <input type="hidden" name="groupId" value={groupId} />
        {groups.length > 1 && (
          <div className="card p-4" style={{ borderTop: `6px solid ${group?.color ?? "var(--line)"}` }}>
            <label className="label" htmlFor="groupId-select">Profile group</label>
            <select id="groupId-select" className="input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-muted">Posts go out on this group&apos;s accounts.</p>
          </div>
        )}
        <div className="card p-4">
          <span className="label">Where should it go?</span>
          <ul className="space-y-2">
            {PLATFORMS.map((p) => {
              const on = selected.includes(p.id);
              const text = overrides[p.id] ?? caption;
              const over = text.length > p.captionLimit;
              return (
                <li key={p.id}>
                  <label
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-2xl border-2 px-3 py-2.5 transition duration-200 hover:-translate-y-0.5 ${
                      on ? "border-accent bg-accent-soft" : "border-line bg-surface"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 text-sm font-semibold">
                      <input type="checkbox" name="platforms" value={p.id} checked={on} onChange={() => setSelected((s) => toggle(s, p.id))} className="sr-only" />
                      <span className={`grid h-8 w-8 place-items-center rounded-xl bg-surface transition ${on ? "scale-110 shadow-soft" : ""}`}>
                        <PlatformIcon id={p.id} size={17} />
                      </span>
                      {p.name}
                    </span>
                    {on ? (
                      <span className={`text-xs tabular-nums ${over ? "font-bold text-danger" : "text-muted"}`}>{text.length}/{p.captionLimit}</span>
                    ) : (
                      <span className="text-xs text-muted">Add</span>
                    )}
                  </label>
                  {on && (
                    <div className="mt-1 ml-3">
                      <button type="button" className="text-xs text-accent hover:underline" onClick={() => setOpenOverride(openOverride === p.id ? null : p.id)}>
                        {overrides[p.id] ? "Edit custom caption" : "Customise caption"}
                      </button>
                      {openOverride === p.id && (
                        <textarea
                          rows={4} className="input mt-1 text-xs" placeholder={`Custom caption for ${p.name} (blank = use main caption)`}
                          value={overrides[p.id] ?? ""}
                          onChange={(e) => setOverrides((o) => ({ ...o, [p.id]: e.target.value }))}
                        />
                      )}
                    </div>
                  )}
                  {on && overrides[p.id] && <input type="hidden" name={`caption_${p.id}`} value={overrides[p.id]} />}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="card p-4">
          <label className="label" htmlFor="scheduledAt">Publish time</label>
          <input id="scheduledAt" name="scheduledAt" type="datetime-local" defaultValue={toLocalInput(post?.scheduledAt)} className="input" />
          <p className="mt-1 text-xs text-muted">Your local time. Leave blank to keep it unscheduled.</p>
        </div>

        <div className="flex flex-col gap-2">
          <button name="intent" value="submit" disabled={pending} className="btn-primary">
            {canApprove ? "Save & approve" : "Submit for approval"}
          </button>
          <button name="intent" value="save" disabled={pending} className="btn-ghost">Save draft</button>
        </div>
      </aside>
    </form>
  );
}
