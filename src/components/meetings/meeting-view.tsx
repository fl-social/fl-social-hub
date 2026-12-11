"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, Loader2, Plus, Printer, RefreshCw, Save, Search, Trash2, Users, X } from "lucide-react";
import { splitSpeakers } from "@/lib/meetings/cloud";
import { ConfirmButton } from "@/components/confirm-button";
import { emptyMinutes, hms, minutesText, speakerKeys, speakerName, type Meeting, type Minutes } from "@/lib/meetings/types";

function ListEditor({ label, items, onChange, placeholder }: { label: string; items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-extrabold">{label}</h3>
      <div className="space-y-1.5">
        {items.map((v, i) => (
          <div key={i} className="flex items-start gap-2">
            <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            <textarea className="input min-h-0 py-1.5 text-sm" rows={Math.max(1, Math.ceil(v.length / 90))} value={v} onChange={(e) => onChange(items.map((x, k) => (k === i ? e.target.value : x)))} />
            <button type="button" className="mt-1.5 text-muted hover:text-accent" title="Remove" onClick={() => onChange(items.filter((_, k) => k !== i))}><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <button type="button" className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-accent" onClick={() => onChange([...items, ""])}><Plus className="h-3.5 w-3.5" /> {placeholder}</button>
    </section>
  );
}

/** A meeting's minutes (editable), its transcript, and copy / print / redo / delete. */
export function MeetingView({ meeting, canEdit, canDelete, aiEnabled, speakersEnabled }: { meeting: Meeting; canEdit: boolean; canDelete: boolean; aiEnabled: boolean; speakersEnabled: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState(meeting.title);
  const [minutes, setMinutes] = useState<Minutes>(meeting.minutes ?? emptyMinutes());
  const [tab, setTab] = useState<"minutes" | "transcript">(meeting.minutes ? "minutes" : "transcript");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string>();
  const [notes, setNotes] = useState("");
  const [query, setQuery] = useState("");
  const [names, setNames] = useState<Record<string, string>>(meeting.speakers ?? {});
  const [namesDirty, setNamesDirty] = useState(false);
  const keys = speakerKeys(meeting.transcript);
  const who = (k?: string) => speakerName(k, names);
  const audio = useRef<HTMLAudioElement>(null);
  const [now, setNow] = useState(-1);
  const src = meeting.recording ? `/api/meetings/${meeting.id}/recording` : null;

  function playFrom(t: number) {
    const a = audio.current;
    if (!a) return;
    a.currentTime = t;
    void a.play().catch(() => {});
  }

  async function resplit() {
    setBusy("split"); setMsg("Telling the speakers apart… this can take a few minutes for a long meeting.");
    try {
      await splitSpeakers(meeting.id);
      setMsg(canEdit && aiEnabled ? "Speakers found. Name them below, then write the minutes again." : "Speakers found.");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(null);
  }
  const has = !!meeting.minutes || dirty;

  const edit = (patch: Partial<Minutes>) => { setMinutes((m) => ({ ...m, ...patch })); setDirty(true); };
  const current: Meeting = { ...meeting, title, minutes: has ? minutes : null };

  async function save() {
    setBusy("save"); setMsg(undefined);
    const res = await fetch(`/api/meetings/${meeting.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: title.trim() || meeting.title, minutes: { ...minutes, attendees: minutes.attendees.map((a) => a.trim()).filter(Boolean) } }) });
    setBusy(null);
    if (!res.ok) { setMsg((await res.json().catch(() => ({}))).error ?? "Couldn't save."); return; }
    setDirty(false); setMsg("Saved."); router.refresh();
  }

  async function regenerate() {
    setBusy("redo"); setMsg(undefined);
    const res = await fetch(`/api/meetings/${meeting.id}/minutes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes }) });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { setMsg(data.error ?? "The minutes couldn't be written."); return; }
    setMinutes(data.minutes); setDirty(false); if (data.speakers) setNames(data.speakers); setTab("minutes"); setMsg("New minutes written."); router.refresh();
  }

  async function saveNames() {
    setBusy("names"); setMsg(undefined);
    const clean = Object.fromEntries(Object.entries(names).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const res = await fetch(`/api/meetings/${meeting.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ speakers: clean }) });
    setBusy(null);
    if (!res.ok) { setMsg((await res.json().catch(() => ({}))).error ?? "Couldn't save the names."); return; }
    setNamesDirty(false); setMsg(canEdit && aiEnabled ? "Names saved. Write the minutes again to use them." : "Names saved."); router.refresh();
  }

  async function remove() {
    setBusy("delete");
    const res = await fetch(`/api/meetings/${meeting.id}`, { method: "DELETE" });
    if (res.ok) { router.push("/meetings"); router.refresh(); } else { setBusy(null); setMsg((await res.json().catch(() => ({}))).error ?? "Couldn't delete."); }
  }

  async function copy(text: string, what: string) {
    await navigator.clipboard.writeText(text).then(() => setMsg(`${what} copied.`), () => setMsg("Couldn't copy."));
  }

  function print() {
    const w = window.open("", "_blank");
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    w.document.write(`<!doctype html><title>${esc(title)}</title><style>body{font:14px/1.55 system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 24px;color:#1b1a1f}pre{white-space:pre-wrap;font:inherit}</style><pre>${esc(minutesText(current))}</pre>`);
    w.document.close();
    w.focus();
    w.print();
  }

  const shown = query.trim() ? meeting.transcript.filter((l) => l.text.toLowerCase().includes(query.trim().toLowerCase())) : meeting.transcript;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full bg-surface-2 p-1">
          {(["minutes", "transcript"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize ${tab === t ? "bg-accent text-accent-ink" : "hover:bg-lavender hover:text-lavender-ink"}`}>{t}</button>
          ))}
        </div>
        <span className="flex-1" />
        {msg && <span className="text-xs text-muted">{msg}</span>}
        {tab === "minutes" && has && <>
          <button type="button" className="btn-ghost text-sm" onClick={() => copy(minutesText(current), "Minutes")}><Copy className="h-4 w-4" /> Copy</button>
          <button type="button" className="btn-ghost text-sm" onClick={print}><Printer className="h-4 w-4" /> Print / PDF</button>
        </>}
        {canEdit && dirty && <button type="button" className="btn-lime text-sm" onClick={save} disabled={busy === "save"}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes</button>}
      </div>

      {src && (
        <div className="card flex flex-wrap items-center gap-3 p-3">
          <audio ref={audio} src={src} controls preload="metadata" className="h-10 min-w-0 flex-1" onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} />
          <a href={`${src}?download=1`} className="btn-ghost text-sm"><Download className="h-4 w-4" /> Download</a>
          {canEdit && speakersEnabled && (
            <button type="button" className="btn-ghost text-sm" onClick={resplit} disabled={!!busy}>
              {busy === "split" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />} {keys.some((k) => k.startsWith("s")) ? "Find speakers again" : "Find the speakers"}
            </button>
          )}
        </div>
      )}

      {tab === "minutes" ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="card space-y-6 p-6">
            {canEdit && (
              <label className="block">
                <span className="text-xs font-semibold text-muted">Meeting name</span>
                <input className="input mt-1 font-bold" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
              </label>
            )}
            {!has ? (
              <p className="text-sm text-muted">No minutes yet.{meeting.transcript.length ? " Use \"Write the minutes\" to make them from the transcript." : ""}</p>
            ) : canEdit ? (
              <>
                <section>
                  <h3 className="mb-2 text-sm font-extrabold">Summary</h3>
                  <textarea className="input text-sm" rows={4} value={minutes.summary} onChange={(e) => edit({ summary: e.target.value })} />
                </section>
                <section>
                  <h3 className="mb-2 text-sm font-extrabold">Present</h3>
                  <input className="input text-sm" value={minutes.attendees.join(", ")} placeholder="Names, separated by commas" onChange={(e) => edit({ attendees: e.target.value.split(",") })} />
                </section>
                <section>
                  <h3 className="mb-2 text-sm font-extrabold">Discussion</h3>
                  <div className="space-y-3">
                    {minutes.discussion.map((d, i) => (
                      <div key={i} className="rounded-2xl bg-surface-2 p-3">
                        <div className="flex gap-2">
                          <input className="input py-1.5 text-sm font-semibold" value={d.topic} placeholder="Topic" onChange={(e) => edit({ discussion: minutes.discussion.map((x, k) => (k === i ? { ...x, topic: e.target.value } : x)) })} />
                          <button type="button" className="text-muted hover:text-accent" title="Remove" onClick={() => edit({ discussion: minutes.discussion.filter((_, k) => k !== i) })}><X className="h-4 w-4" /></button>
                        </div>
                        <textarea className="input mt-2 text-sm" rows={3} value={d.notes} onChange={(e) => edit({ discussion: minutes.discussion.map((x, k) => (k === i ? { ...x, notes: e.target.value } : x)) })} />
                      </div>
                    ))}
                  </div>
                  <button type="button" className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-accent" onClick={() => edit({ discussion: [...minutes.discussion, { topic: "", notes: "" }] })}><Plus className="h-3.5 w-3.5" /> Add a topic</button>
                </section>
                <ListEditor label="Decisions" items={minutes.decisions} onChange={(decisions) => edit({ decisions })} placeholder="Add a decision" />
                <section>
                  <h3 className="mb-2 text-sm font-extrabold">Action points</h3>
                  <div className="space-y-2">
                    {minutes.actions.map((a, i) => {
                      const set = (p: Partial<typeof a>) => edit({ actions: minutes.actions.map((x, k) => (k === i ? { ...x, ...p } : x)) });
                      return (
                        <div key={i} className="flex items-start gap-2 rounded-2xl bg-surface-2 p-2.5">
                          <button type="button" title={a.done ? "Mark as not done" : "Mark as done"} onClick={() => set({ done: !a.done })} className={`mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${a.done ? "border-lime bg-lime text-lime-ink" : "border-muted"}`}>{a.done && <Check className="h-3.5 w-3.5" />}</button>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <textarea className={`input min-h-0 py-1.5 text-sm ${a.done ? "line-through opacity-60" : ""}`} rows={Math.max(1, Math.ceil(a.task.length / 70))} value={a.task} onChange={(e) => set({ task: e.target.value })} />
                            <div className="flex gap-1.5">
                              <input className="input py-1 text-xs" value={a.owner} placeholder="Who" onChange={(e) => set({ owner: e.target.value })} />
                              <input className="input py-1 text-xs" value={a.due} placeholder="By when" onChange={(e) => set({ due: e.target.value })} />
                            </div>
                          </div>
                          <button type="button" className="mt-1.5 text-muted hover:text-accent" title="Remove" onClick={() => edit({ actions: minutes.actions.filter((_, k) => k !== i) })}><X className="h-4 w-4" /></button>
                        </div>
                      );
                    })}
                  </div>
                  <button type="button" className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-accent" onClick={() => edit({ actions: [...minutes.actions, { task: "", owner: "", due: "" }] })}><Plus className="h-3.5 w-3.5" /> Add an action point</button>
                </section>
                <ListEditor label="Prayer points" items={minutes.prayer} onChange={(prayer) => edit({ prayer })} placeholder="Add a prayer point" />
                <section>
                  <h3 className="mb-2 text-sm font-extrabold">Next meeting</h3>
                  <input className="input text-sm" value={minutes.nextMeeting} placeholder="Not set" onChange={(e) => edit({ nextMeeting: e.target.value })} />
                </section>
              </>
            ) : (
              <pre className="whitespace-pre-wrap font-sans text-sm">{minutesText(current)}</pre>
            )}
          </div>
          {canEdit && (
            <div className="space-y-4">
              <div className="card p-4">
                <h3 className="mb-2 text-sm font-extrabold">{has ? "Write the minutes again" : "Write the minutes"}</h3>
                <textarea className="input text-sm" rows={3} value={notes} maxLength={2000} placeholder="Optional: anything the AI should know, e.g. who chaired, names it may mishear" onChange={(e) => setNotes(e.target.value)} />
                {dirty ? (
                  <ConfirmButton className="btn-ghost mt-2 w-full" onConfirm={regenerate} disabled={!aiEnabled || !meeting.transcript.length || !!busy}
                    title="Write the minutes again?" message="Your unsaved changes will be replaced." confirmLabel="Write again">
                    <RefreshCw className="h-4 w-4" /> {has ? "Write again" : "Write the minutes"}
                  </ConfirmButton>
                ) : (
                  <button type="button" className="btn-ghost mt-2 w-full" onClick={regenerate} disabled={!aiEnabled || !meeting.transcript.length || !!busy}>
                    {busy === "redo" ? <><Loader2 className="h-4 w-4 animate-spin" /> Writing…</> : <><RefreshCw className="h-4 w-4" /> {has ? "Write again" : "Write the minutes"}</>}
                  </button>
                )}
                <p className="mt-2 text-xs text-muted">The AI only uses what was said. Always read the minutes through before sharing them.</p>
              </div>
              {canDelete && (
                <ConfirmButton className="btn-ghost w-full text-accent" onConfirm={remove} disabled={!!busy} danger
                  title={`Delete "${meeting.title}"?`} message="Its transcript and minutes go too. This can't be undone." confirmLabel="Delete meeting">
                  {busy === "delete" ? <><Loader2 className="h-4 w-4 animate-spin" /> Deleting…</> : <><Trash2 className="h-4 w-4" /> Delete this meeting</>}
                </ConfirmButton>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="card p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label className="relative min-w-48 flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted" />
              <input className="input pl-9 text-sm" placeholder="Search what was said" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <button type="button" className="btn-ghost text-sm" disabled={!meeting.transcript.length} onClick={() => copy(meeting.transcript.map((l) => `[${hms(l.start)}] ${l.speaker ? `${who(l.speaker)}: ` : ""}${l.text}`).join("\n"), "Transcript")}><Copy className="h-4 w-4" /> Copy transcript</button>
          </div>
          {keys.length > 0 && (
            <div className="mb-4 rounded-2xl bg-surface-2 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-extrabold"><Users className="h-4 w-4" /> Who&apos;s speaking</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {keys.map((k) => (
                  <label key={k} className="block">
                    <span className="text-xs text-muted">{speakerName(k, undefined)} · {((n) => `${n} line${n === 1 ? "" : "s"}`)(meeting.transcript.filter((l) => l.speaker === k).length)}</span>
                    <input className="input mt-0.5 py-1.5 text-sm" value={names[k] ?? ""} placeholder="Name" maxLength={80} disabled={!canEdit}
                      onChange={(e) => { setNames((n) => ({ ...n, [k]: e.target.value })); setNamesDirty(true); }} />
                  </label>
                ))}
              </div>
              {canEdit && namesDirty && <button type="button" className="btn-lime mt-2 text-sm" onClick={saveNames} disabled={busy === "names"}>{busy === "names" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save names</button>}
              <p className="mt-2 text-xs text-muted">Speakers are told apart by their voices, so the split may not be perfect. Names you give here are used when the minutes are written again.</p>
            </div>
          )}
          {meeting.transcript.length ? (
            <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-2 text-sm">
              {shown.map((l, i) => {
                const playing = now >= l.start && now < (shown[i + 1]?.start ?? l.end + 1);
                return (
                  <p key={i} onClick={src ? () => playFrom(l.start) : undefined} title={src ? "Play from here" : undefined}
                    className={`rounded-lg px-1.5 py-0.5 ${src ? "cursor-pointer hover:bg-surface-2" : ""} ${playing ? "bg-lavender text-lavender-ink" : ""}`}>
                    <span className="mr-2 font-mono text-xs text-muted">{hms(l.start)}</span>{l.speaker && l.speaker !== shown[i - 1]?.speaker && <b className="mr-1.5">{who(l.speaker)}:</b>}{l.text}
                  </p>
                );
              })}
              {!shown.length && <p className="text-muted">Nothing matches.</p>}
            </div>
          ) : (
            <p className="text-sm text-muted">{meeting.status === "recording" ? "This meeting is still being recorded, or the recording stopped before anything was written out." : "Nothing was heard in this recording."}</p>
          )}
          <p className="mt-3 text-xs text-muted">Machine-made: names and Twi words may be misheard.</p>
        </div>
      )}
    </div>
  );
}
