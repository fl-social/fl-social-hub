"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { savePostAction, type FormState } from "@/app/actions";
import { PLATFORMS, platformById } from "@/lib/platforms";
import { PLATFORM_SETTINGS, TYPICAL_BEST_TIMES, defaultOptions, validateOptions, type Options, type SettingField } from "@/lib/platform-settings";
import type { MediaItem, Post } from "@/lib/types";
import { Uploader } from "./uploader";
import { MediaThumb } from "./media-thumb";
import { PlatformIcon } from "./ui";
import { ZazaAvatar } from "./zaza-avatar";
import { Doodle } from "./doodles";
import { ThumbnailPicker } from "./thumbnail-picker";

type PublishMode = "draft" | "now" | "schedule";

function toLocalInput(d?: Date | string) {
  if (!d) return "";
  const x = typeof d === "string" ? new Date(d) : d;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

/** Next date/time (after now) that falls on the given weekday and hour. */
function nextOccurrence(day: number, hour: number) {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(hour);
  const diff = (day - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + diff);
  if (d <= new Date()) d.setDate(d.getDate() + 7);
  return d;
}

function Field({ f, value, onChange, id }: { f: SettingField; value: Options[string]; onChange: (v: string | boolean) => void; id: string }) {
  if (f.type === "toggle") {
    return (
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2 text-sm">
        {f.label}
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${value ? "bg-accent" : "bg-line"}`}>
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="sr-only" />
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition ${value ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </label>
    );
  }
  const label = <label className="label" htmlFor={id}>{f.label}{f.required?.({}) && <span className="text-danger"> *</span>}</label>;
  if (f.type === "select") {
    return (
      <div>
        {label}
        <div className="grid gap-2 sm:grid-cols-3">
          {f.choices!.map((c) => (
            <button
              type="button" key={c.value} onClick={() => onChange(c.value)} aria-pressed={value === c.value} title={c.hint}
              className={`rounded-2xl border-2 px-3 py-2 text-left text-sm transition hover:-translate-y-0.5 ${value === c.value ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line bg-surface"}`}
            >
              {c.label}
              {c.hint && <span className="block text-[11px] font-normal text-muted">{c.hint}</span>}
            </button>
          ))}
        </div>
      </div>
    );
  }
  const text = typeof value === "string" ? value : "";
  return (
    <div>
      {label}
      {f.type === "textarea" ? (
        <textarea id={id} rows={3} className="input resize-y" value={text} maxLength={f.max} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} type={f.type === "url" ? "url" : "text"} className="input" value={text} maxLength={f.max} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        <span>{f.hint}</span>
        {f.max && <span className="tabular-nums">{text.length}/{f.max}</span>}
      </div>
    </div>
  );
}

export function Composer({
  post, media, canApprove, canUpload, groups, defaultGroupId, zazaEnabled = false, initialDate, initialMode,
}: {
  /** New post started from a calendar day (YYYY-MM-DD) and whether it should be scheduled. */
  initialDate?: string;
  initialMode?: "draft" | "schedule";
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
  const [captionMode, setCaptionMode] = useState<"same" | "custom">(post?.captionMode ?? (post?.targets.some((t) => t.caption) ? "custom" : "same"));
  const [overrides, setOverrides] = useState<Record<string, string>>(
    Object.fromEntries((post?.targets ?? []).filter((t) => t.caption).map((t) => [t.platform, t.caption!])),
  );
  const [options, setOptions] = useState<Record<string, Options>>(() =>
    Object.fromEntries(PLATFORMS.map((p) => [p.id, { ...defaultOptions(p.id), ...(post?.targets.find((t) => t.platform === p.id)?.options ?? {}) }])),
  );
  const [tab, setTab] = useState<string>(selected[0] ?? "youtube");
  const [library, setLibrary] = useState<MediaItem[]>(media);
  const [mediaIds, setMediaIds] = useState<string[]>(post?.mediaIds ?? []);
  const [showLibrary, setShowLibrary] = useState(false);
  const [thumbnail, setThumbnail] = useState<Post["thumbnail"]>(post?.thumbnail);
  const [mode, setMode] = useState<PublishMode>(post?.publishMode ?? (post?.scheduledAt ? "schedule" : initialMode ?? "draft"));
  const [when, setWhen] = useState(post?.scheduledAt ? toLocalInput(post.scheduledAt) : initialDate ? `${initialDate}T09:00` : "");
  const [tz, setTz] = useState(0);
  const [clientError, setClientError] = useState<string>();
  useEffect(() => setTz(new Date().getTimezoneOffset()), []);

  // Zaza caption help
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
      if (Object.keys(data.perPlatform ?? {}).length) {
        setOverrides((o) => ({ ...o, ...data.perPlatform }));
        setCaptionMode("custom");
      }
      setZazaOpen(false);
    } catch (e) {
      setZazaError((e as Error).message);
    } finally {
      setZazaBusy(false);
    }
  }

  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const chosen = mediaIds.map((id) => library.find((m) => m.id === id)).filter(Boolean) as MediaItem[];
  const firstVideo = chosen.find((m) => m.mimeType.startsWith("video/"));
  const setOpt = (p: string, k: string, v: string | boolean) => setOptions((o) => ({ ...o, [p]: { ...o[p], [k]: v } }));
  const activeTab = selected.includes(tab) ? tab : selected[0];

  useEffect(() => { if (!selected.includes(tab) && selected[0]) setTab(selected[0]); }, [selected, tab]);

  const thumbPlatforms = selected.filter((p) => PLATFORM_SETTINGS[p]?.thumbnail(options[p]));
  const textFor = (p: string) => (captionMode === "custom" ? overrides[p] ?? caption : caption);

  const bestTimes = useMemo(
    () => selected.flatMap((p) => (TYPICAL_BEST_TIMES[p] ?? []).map((t) => ({ p, at: nextOccurrence(t.day, t.hour) })))
      .sort((a, b) => a.at.getTime() - b.at.getTime()),
    [selected],
  );

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    setClientError(undefined);
    for (const p of selected) {
      const info = platformById(p)!;
      const err = validateOptions(p, info.name, options[p]);
      if (err) { e.preventDefault(); setClientError(err); setTab(p); return; }
      if (PLATFORM_SETTINGS[p]?.captionLabel(options[p]) && textFor(p).length > info.captionLimit) {
        e.preventDefault(); setClientError(`${info.name} caption is ${textFor(p).length} characters (limit ${info.captionLimit}).`); setTab(p); return;
      }
    }
    if (mode === "schedule" && !when) { e.preventDefault(); setClientError("Pick a date and time to schedule it."); return; }
    if (mode === "schedule" && new Date(when) <= new Date()) { e.preventDefault(); setClientError("Pick a time in the future, or choose Publish now."); return; }
  }

  const primaryLabel =
    mode === "draft" ? "Save draft" :
    mode === "now" ? (canApprove ? "Approve & publish now" : "Send for approval · publish now") :
    canApprove ? "Approve & schedule" : "Send for approval · schedule";

  return (
    <form action={action} onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[1fr_340px]">
      {post && <input type="hidden" name="id" value={post.id} />}
      <input type="hidden" name="tzOffset" value={tz} />
      <input type="hidden" name="intent" value={mode} />
      <input type="hidden" name="captionMode" value={captionMode} />
      <input type="hidden" name="options" value={JSON.stringify(Object.fromEntries(selected.map((p) => [p, options[p]])))} />
      <input type="hidden" name="thumbnail" value={thumbnail && thumbPlatforms.length ? JSON.stringify(thumbnail) : ""} />
      <input type="hidden" name="scheduledAt" value={mode === "schedule" ? when : ""} />
      {mediaIds.map((id) => <input key={id} type="hidden" name="mediaIds" value={id} />)}
      {captionMode === "custom" && selected.map((p) => overrides[p] !== undefined && <input key={p} type="hidden" name={`caption_${p}`} value={overrides[p]} />)}
      {selected.map((p) => <input key={p} type="hidden" name="platforms" value={p} />)}

      <div className="min-w-0 space-y-5">
        {(state?.error || clientError) && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{clientError ?? state?.error}</p>}

        <div>
          <label className="label" htmlFor="title">Title (internal)</label>
          <input id="title" name="title" defaultValue={post?.title} required className="input" placeholder="e.g. Sunday service highlights – 7 Dec" />
        </div>

        {/* Media */}
        <section className="card p-4">
          <span className="label">Media</span>
          {chosen.length > 0 && (
            <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {chosen.map((m) => (
                <li key={m.id} className="relative">
                  <MediaThumb item={m} />
                  <button type="button" aria-label={`Remove ${m.name}`} onClick={() => setMediaIds((ids) => ids.filter((x) => x !== m.id))}
                    className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white"><X className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="btn-ghost" onClick={() => setShowLibrary((s) => !s)}>
            {showLibrary ? "Hide library" : `Choose from library (${library.length})`}
          </button>
          {showLibrary && (
            <ul className="mt-3 grid max-h-80 grid-cols-3 gap-2 overflow-y-auto rounded-2xl border border-line p-2 sm:grid-cols-5">
              {library.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => setMediaIds((ids) => toggle(ids, m.id))} className={`block w-full rounded-lg ring-2 ${mediaIds.includes(m.id) ? "ring-accent" : "ring-transparent"}`}>
                    <MediaThumb item={m} />
                  </button>
                </li>
              ))}
              {library.length === 0 && <li className="col-span-full p-4 text-center text-sm text-muted">Library is empty.</li>}
            </ul>
          )}
          {canUpload && (
            <div className="mt-3">
              <Uploader compact onUploaded={(m) => { setLibrary((l) => [m, ...l]); setMediaIds((ids) => [...ids, m.id]); }} />
            </div>
          )}
        </section>

        {/* Caption */}
        <section className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="label mb-0">Caption</span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-full border border-line bg-surface-2 p-0.5 text-xs font-semibold" role="radiogroup" aria-label="Caption mode">
                {([["same", "Same for all"], ["custom", "Customise per platform"]] as const).map(([v, l]) => (
                  <button type="button" key={v} role="radio" aria-checked={captionMode === v} onClick={() => setCaptionMode(v)}
                    className={`rounded-full px-3 py-1.5 transition ${captionMode === v ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>{l}</button>
                ))}
              </div>
              {zazaEnabled && (
                <button type="button" onClick={() => setZazaOpen((o) => !o)} className="pill border-2 border-line bg-surface py-1 transition hover:-translate-y-0.5 hover:border-accent hover:text-accent">
                  <ZazaAvatar size={20} animated={false} /> Write with Zaza
                </button>
              )}
            </div>
          </div>
          {zazaOpen && (
            <div className="mb-3 rounded-3xl bg-lavender p-3 text-lavender-ink animate-pop">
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
          <label className="sr-only" htmlFor="caption">{captionMode === "same" ? "Caption for all platforms" : "Base caption"}</label>
          <textarea id="caption" name="caption" rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} className="input resize-y"
            placeholder={captionMode === "same" ? "One caption for every platform" : "Starting caption; tailor it per platform in the tabs below"} />
          <div className="mt-1 flex flex-wrap justify-end gap-x-3 gap-y-1 text-[11px] text-muted">
            {selected.filter((p) => PLATFORM_SETTINGS[p]?.captionLabel(options[p])).map((p) => {
              const info = platformById(p)!; const n = textFor(p).length;
              return <span key={p} className={`flex items-center gap-1 tabular-nums ${n > info.captionLimit ? "font-bold text-danger" : ""}`}><PlatformIcon id={p} size={11} /> {n}/{info.captionLimit}</span>;
            })}
          </div>
        </section>

        {/* Per-platform tabs */}
        {selected.length > 0 && (
          <section className="card overflow-hidden">
            <div className="flex gap-1 overflow-x-auto border-b border-line bg-surface-2 p-1.5 [scrollbar-width:none]" role="tablist" aria-label="Platform settings">
              {selected.map((p) => (
                <button type="button" key={p} role="tab" aria-selected={activeTab === p} onClick={() => setTab(p)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition ${activeTab === p ? "bg-surface shadow-soft" : "text-muted hover:text-ink"}`}>
                  <PlatformIcon id={p} size={15} /> {platformById(p)!.name}
                </button>
              ))}
            </div>
            {activeTab && (() => {
              const p = activeTab;
              const info = platformById(p)!;
              const s = PLATFORM_SETTINGS[p];
              const o = options[p];
              const capLabel = s?.captionLabel(o);
              return (
                <div key={p} className="space-y-4 p-4 animate-rise">
                  {s?.fields.filter((f) => !f.when || f.when(o)).map((f) => (
                    <Field key={f.key} id={`opt-${p}-${f.key}`} f={f} value={o[f.key]} onChange={(v) => setOpt(p, f.key, v)} />
                  ))}
                  {capLabel ? (
                    captionMode === "custom" ? (
                      <div>
                        <label className="label" htmlFor={`cap-${p}`}>{capLabel} for {info.name}</label>
                        <textarea id={`cap-${p}`} rows={5} className="input resize-y" value={overrides[p] ?? caption}
                          onChange={(e) => setOverrides((x) => ({ ...x, [p]: e.target.value }))} />
                        <div className="mt-1 flex justify-between text-[11px] text-muted">
                          {overrides[p] !== undefined && overrides[p] !== caption ? (
                            <button type="button" onClick={() => setOverrides((x) => { const n = { ...x }; delete n[p]; return n; })} className="text-accent hover:underline">Reset to base caption</button>
                          ) : <span>Starts from the base caption</span>}
                          <span className={`tabular-nums ${textFor(p).length > info.captionLimit ? "font-bold text-danger" : ""}`}>{textFor(p).length}/{info.captionLimit}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="rounded-2xl bg-surface-2 p-3 text-xs text-muted">
                        Uses the shared caption as the {capLabel.toLowerCase()}.{" "}
                        <button type="button" onClick={() => setCaptionMode("custom")} className="font-semibold text-accent hover:underline">Customise per platform</button>
                      </p>
                    )
                  ) : (
                    <p className="rounded-2xl bg-surface-2 p-3 text-xs text-muted">
                      {p === "youtube" ? "Shorts show the title as the caption, so there's no separate description." : `${info.name} doesn't show a caption for this type.`}
                    </p>
                  )}
                </div>
              );
            })()}
          </section>
        )}

        {/* Thumbnail */}
        {thumbPlatforms.length > 0 && (
          <section className="card p-4">
            <span className="label">Thumbnail / cover</span>
            <ThumbnailPicker
              video={firstVideo}
              value={thumbnail}
              onChange={setThumbnail}
              library={library}
              onUploaded={(m) => setLibrary((l) => [m, ...l])}
              canUpload={canUpload}
              appliesTo={thumbPlatforms.map((p) => platformById(p)!.name)}
            />
          </section>
        )}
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
          <div className="grid grid-cols-2 gap-2">
            {PLATFORMS.map((p) => {
              const on = selected.includes(p.id);
              return (
                <button type="button" key={p.id} aria-pressed={on} onClick={() => { setSelected((s) => toggle(s, p.id)); if (!on) setTab(p.id); }}
                  className={`flex items-center gap-2 rounded-2xl border-2 px-2.5 py-2 text-left text-sm font-semibold transition hover:-translate-y-0.5 ${on ? "border-accent bg-accent-soft" : "border-line bg-surface text-muted"}`}>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface transition ${on ? "scale-110 shadow-soft" : ""}`}><PlatformIcon id={p.id} size={15} /></span>
                  <span className="truncate">{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Publishing */}
        <div className="card p-4">
          <span className="label">When</span>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Publishing">
            {([["draft", "Draft", "pencil"], ["now", "Publish now", "rocket"], ["schedule", "Schedule", "clock"]] as const).map(([v, l, d]) => (
              <button type="button" key={v} role="radio" aria-checked={mode === v} onClick={() => setMode(v)}
                className={`flex flex-col items-center gap-1 rounded-2xl border-2 px-1 py-2.5 text-xs font-semibold transition hover:-translate-y-0.5 ${mode === v ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface"}`}>
                <Doodle name={d} size={26} tone={mode === v ? "lime" : "none"} /> {l}
              </button>
            ))}
          </div>

          {mode === "schedule" && (
            <div className="mt-3 space-y-2 animate-rise">
              <label className="label" htmlFor="when">Date &amp; time (your local time)</label>
              <input id="when" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} min={toLocalInput(new Date())} />
              {bestTimes.length > 0 && (
                <div>
                  <div className="mt-2 mb-1.5 flex items-center gap-1 text-xs font-semibold"><Doodle name="chart" size={16} tone="none" /> Suggested times</div>
                  <div className="flex flex-wrap gap-1.5">
                    {bestTimes.slice(0, 8).map(({ p, at }) => {
                      const v = toLocalInput(at);
                      return (
                        <button type="button" key={p + v} onClick={() => setWhen(v)}
                          className={`pill border py-1 text-[11px] transition hover:-translate-y-0.5 ${when === v ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface"}`}>
                          <PlatformIcon id={p} size={11} /> {at.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · {at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted">Based on typical engagement for each platform. Once your channels are connected, these will come from your own audience&apos;s analytics.</p>
                </div>
              )}
            </div>
          )}
          {mode === "now" && (
            <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-xs text-muted">
              {canApprove ? "It'll be approved and go straight to Ready to post." : "It goes to a publisher for approval, then out as soon as it's approved."}{" "}
              Automatic posting switches on once each channel is connected.
            </p>
          )}
          {mode === "draft" && <p className="mt-3 text-xs text-muted">Only saved. Nobody is asked to approve it yet.</p>}

          <button disabled={pending} className={`${mode === "draft" ? "btn-ghost" : "btn-primary"} mt-4 w-full`}>
            {pending ? "Saving…" : primaryLabel}
          </button>
        </div>
      </aside>
    </form>
  );
}
