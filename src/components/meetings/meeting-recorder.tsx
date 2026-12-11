"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileAudio, Link2, Loader2, Mic, MonitorUp, Pause, Play, Square, Upload } from "lucide-react";
import { canRecord, canShareTab, filePieces, MeetingRecorder, transcribePiece, type Piece } from "@/lib/meetings/recorder";
import { hms, speakerName, type MeetingLine } from "@/lib/meetings/types";
import { saveRecording, splitSpeakers } from "@/lib/meetings/cloud";
import { openCallWindow, parseCallLink } from "@/lib/meetings/links";

type Mode = "room" | "online" | "upload";
type Phase = "setup" | "recording" | "finishing" | "done" | "error";

const MODES: { id: Mode; icon: typeof Mic; title: string; text: string }[] = [
  { id: "room", icon: Mic, title: "In the room", text: "Records through this device's microphone. Put it in the middle of the table." },
  { id: "online", icon: MonitorUp, title: "Google Meet or Zoom call", text: "Paste the call link and Tables opens it beside this tab, then records everyone, plus your microphone." },
  { id: "upload", icon: Upload, title: "Upload a recording", text: "An audio or video file of a meeting that's already happened." },
];

async function patch(id: string, body: object) {
  const res = await fetch(`/api/meetings/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't save the meeting.");
}

/** Records (or reads) a meeting, writes it out as it goes, then writes the minutes. */
export function MeetingRecorderPanel({ aiEnabled, speakersEnabled, groups = [], defaultGroup }: {
  aiEnabled: boolean; speakersEnabled: boolean;
  /** Profile groups the member works in; a picker shows when there's more than one. */
  groups?: { id: string; name: string }[]; defaultGroup?: string;
}) {
  const router = useRouter();
  const [groupId, setGroupId] = useState(defaultGroup ?? groups[0]?.id ?? "");
  const [title, setTitle] = useState(() => `Meeting · ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`);
  const [mode, setMode] = useState<Mode>("room");
  const [phase, setPhase] = useState<Phase>("setup");
  const [error, setError] = useState<string>();
  const [lines, setLines] = useState<MeetingLine[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [paused, setPaused] = useState(false);
  const [queue, setQueue] = useState(0);
  const [status, setStatus] = useState("");
  const [supports, setSupports] = useState({ record: true, share: true });
  const [file, setFile] = useState<File | null>(null);
  const [recording, setRecording] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [joined, setJoined] = useState<string | null>(null);

  const id = useRef<string | null>(null);
  const rec = useRef<MeetingRecorder | null>(null);
  const linesRef = useRef<MeetingLine[]>([]);
  const durationRef = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const failures = useRef(0);
  const wake = useRef<WakeLockSentinel | null>(null);
  const finishing = useRef(false);
  /** Kept after stopping, to tell "you" from "others" on a call. */
  const labeler = useRef<MeetingRecorder | null>(null);
  const uploadParts = useRef<Blob[]>([]);
  const myName = useRef("");
  const [note, setNote] = useState<string>();

  useEffect(() => setSupports({ record: canRecord(), share: canShareTab() }), []);

  // Clock and level meter while recording.
  useEffect(() => {
    if (phase !== "recording" || mode === "upload") return;
    const t = setInterval(() => { const r = rec.current; if (r) { setElapsed(r.elapsed()); setLevel(r.paused ? 0 : r.level()); } }, 150);
    return () => clearInterval(t);
  }, [phase, mode]);

  // Don't lose a meeting by closing the tab by accident.
  useEffect(() => {
    if (phase !== "recording" && phase !== "finishing") return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase]);

  useEffect(() => () => { rec.current?.stop(); wake.current?.release().catch(() => {}); if (recording) URL.revokeObjectURL(recording); }, [recording]);

  /** Pieces are written out one after another, saving the transcript after each. */
  function enqueue(p: Piece) {
    setQueue((n) => n + 1);
    chain.current = chain.current.then(async () => {
      try {
        const got = (await transcribePiece(p)).map((l) => {
          const who = labeler.current?.whoSpoke(l.start, l.end);
          return who ? { ...l, speaker: who } : l;
        });
        linesRef.current = [...linesRef.current, ...got].sort((a, b) => a.start - b.start);
        durationRef.current = Math.max(durationRef.current, p.offset + p.duration);
        setLines(linesRef.current);
        await patch(id.current!, { transcript: linesRef.current, duration: durationRef.current });
      } catch (e) {
        failures.current++;
        setError(`Part of the meeting (from ${hms(p.offset)}) couldn't be written out: ${(e as Error).message}`);
      } finally {
        setQueue((n) => n - 1);
      }
    });
  }

  async function begin() {
    setError(undefined);
    if (mode === "upload" && !file) { setError("Choose the recording first."); return; }
    try {
      const res = await fetch("/api/meetings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: title.trim() || "Meeting", kind: mode, groupId: groupId || undefined }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't start the meeting.");
      id.current = data.id;
      myName.current = data.me ?? "";

      if (mode === "upload") {
        setPhase("recording");
        setStatus("Reading the recording…");
        for await (const p of filePieces(file!, (d) => { durationRef.current = d; setElapsed(d); })) { uploadParts.current.push(p.audio); enqueue(p); }
        await finish();
        return;
      }

      const r = new MeetingRecorder(enqueue, () => { void finish(); });
      await r.start(mode);
      rec.current = r;
      labeler.current = r;
      wake.current = await navigator.wakeLock?.request("screen").catch(() => null) ?? null;
      setPhase("recording");
    } catch (e) {
      setError((e as Error).message);
      if (id.current && mode !== "upload") await fetch(`/api/meetings/${id.current}`, { method: "DELETE" }).catch((e) => console.warn("[meetings] cleanup delete failed", e));
      id.current = null;
      setPhase("setup");
    }
  }

  async function finish() {
    if (finishing.current) return;
    finishing.current = true;
    setPhase("finishing");
    let whole: Blob | null = uploadParts.current.length ? new Blob(uploadParts.current, { type: "audio/mpeg" }) : null;
    if (rec.current) {
      setStatus("Stopping the recording…");
      whole = await rec.current.stop();
      rec.current = null;
      wake.current?.release().catch(() => {});
    }
    setStatus("Writing out the last part…");
    await chain.current;
    await chain.current; // pieces handed over while waiting
    const meetingId = id.current!;

    // Keep the sound in the church Drive; if that fails, offer it as a download instead.
    let saved = false, warned = false;
    if (whole?.size) {
      setStatus("Saving the recording…");
      try {
        await saveRecording(meetingId, whole, (p) => setStatus(`Saving the recording… ${Math.round(p * 100)}%`));
        saved = true;
      } catch (e) {
        warned = true;
        setRecording(URL.createObjectURL(whole));
        setNote(`The recording couldn't be kept in Drive (${(e as Error).message}). Download it below so it isn't lost.`);
      }
    }

    if (!linesRef.current.length) {
      await patch(meetingId, { status: "ready", duration: durationRef.current }).catch((e) => console.warn("[meetings] status save failed", e));
      setError("Nothing was heard in the recording, so there are no minutes to write. Check the microphone or that the call's tab audio was shared.");
      setPhase("error");
      return;
    }
    if (speakersEnabled && saved) {
      setStatus("Telling the speakers apart…");
      try {
        const lines = await splitSpeakers(meetingId);
        if (lines.length) {
          // The speaker who was mostly on this device's microphone is the person recording.
          const speakers: Record<string, string> = myName.current ? { you: myName.current } : {};
          const who = labeler.current;
          if (who && myName.current) {
            const mine = new Map<string, [number, number]>();
            for (const l of lines) {
              const w = who.whoSpoke(l.start, l.end);
              const [y, n] = mine.get(l.speaker!) ?? [0, 0];
              mine.set(l.speaker!, w === "you" ? [y + 1, n + 1] : [y, n + 1]);
            }
            const best = [...mine].filter(([, [y, n]]) => n >= 2 && y / n >= 0.6).sort((a, b) => b[1][0] - a[1][0])[0];
            if (best) speakers[best[0]] = myName.current;
          }
          linesRef.current = lines;
          setLines(lines);
          await patch(meetingId, { speakers });
        }
      } catch (e) {
        warned = true;
        setNote(`Speakers couldn't be told apart (${(e as Error).message}). You can try again from the meeting's page.`);
      }
    }
    setStatus("Writing the minutes…");
    const res = await fetch(`/api/meetings/${meetingId}/minutes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!res.ok) {
      await patch(meetingId, { status: "ready" }).catch((e) => console.warn("[meetings] status save failed", e));
      setError((await res.json().catch(() => ({}))).error ?? "The minutes couldn't be written. You can try again from the meeting's page.");
      setPhase("error");
      return;
    }
    // Stay here when something needs reading (a part went missing, the recording wasn't kept); otherwise straight to the minutes.
    if (failures.current || warned) { setPhase("done"); return; }
    router.push(`/meetings/${meetingId}`);
  }

  const call = parseCallLink(link);

  function joinCall() {
    if (!call) return;
    const w = openCallWindow(call.url);
    if (!w) window.open(call.url, "_blank"); // popup blocked: a normal tab works too
    setJoined(call.url);
  }

  function togglePause() {
    const r = rec.current;
    if (!r) return;
    if (r.paused) r.resume(); else r.pause();
    setPaused(r.paused);
  }

  if (!aiEnabled) return <p className="card p-6 text-sm">Meeting notes need the free Groq key (or the Gemini key). An admin needs to add it to the app on Vercel.</p>;

  if (phase === "setup") {
    return (
      <div className="max-w-3xl space-y-5">
        <label className="block">
          <span className="text-sm font-semibold">Meeting name</span>
          <input className="input mt-1" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </label>
        {groups.length > 1 && (
          <label className="block">
            <span className="text-sm font-semibold">Profile group</span>
            <select className="input mt-1" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <span className="mt-1 block text-xs text-muted">Only people in this group can open the meeting.</span>
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          {MODES.map((m) => {
            const off = (m.id === "online" && !supports.share) || (m.id !== "upload" && !supports.record);
            return (
              <button key={m.id} type="button" disabled={off} onClick={() => setMode(m.id)}
                className={`card p-4 text-left transition disabled:opacity-40 ${mode === m.id ? "ring-2 ring-accent" : "hover:ring-1 hover:ring-lavender"}`}>
                <m.icon className="mb-2 h-6 w-6" />
                <p className="font-extrabold">{m.title}</p>
                <p className="mt-1 text-xs text-muted">{off ? "Not available in this browser. Use Chrome on a laptop." : m.text}</p>
              </button>
            );
          })}
        </div>
        {mode === "online" && (
          <div className="card space-y-3 p-4">
            <label className="block">
              <span className="text-sm font-semibold">Meet or Zoom link</span>
              <div className="mt-1 flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input className="input pl-9" value={link} placeholder="https://meet.google.com/abc-defg-hij or a zoom.us/j/… link" inputMode="url"
                    onChange={(e) => { setLink(e.target.value); setJoined(null); }} />
                </div>
                <button type="button" className={joined ? "btn-ghost" : "btn-lime"} disabled={!call} onClick={joinCall}>
                  <ExternalLink className="h-4 w-4" /> {joined ? "Open again" : "Join the call"}
                </button>
              </div>
              {link.trim() && !call && <span className="mt-1 block text-xs text-accent">That doesn&apos;t look like a Google Meet, Zoom or Teams link.</span>}
              {call && !joined && <span className="mt-1 block text-xs text-muted">{call.service} opens in a window beside this one{call.service === "Zoom" ? ", in the browser rather than the Zoom app" : ""}.</span>}
            </label>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li className={joined ? "text-muted line-through" : ""}>Press <b>Join the call</b> and join it in the window that opens{call?.service === "Google Meet" ? " (wait to be let in if asked)" : ""}.</li>
              <li>Come back to this window and press <b>Start recording</b>.</li>
              <li>Choose the <b>Chrome tab</b> with the call, keep <b>Also share tab audio</b> on, then press Share.</li>
              <li>Use headphones if you can, so your voice isn&apos;t recorded twice. When the meeting ends, press <b>Finish</b> here.</li>
            </ol>
            <p className="text-xs text-muted">No link? Join the call in another Chrome tab yourself, then press Start recording.</p>
          </div>
        )}
        {mode === "upload" && (
          <label className="card flex cursor-pointer items-center gap-3 p-4">
            <FileAudio className="h-6 w-6 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-sm">{file ? file.name : "Choose an audio or video file…"}</span>
            <span className="btn-ghost text-xs">Browse</span>
            <input type="file" accept="audio/*,video/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
        )}
        <p className="text-xs text-muted">Please tell everyone at the start that the meeting is being recorded for the minutes. The recording is kept with the meeting in the church Google Drive, with its transcript and minutes.</p>
        {error && <p className="text-sm text-accent">{error}</p>}
        <button type="button" className={mode === "online" && call && !joined ? "btn-ghost" : "btn-lime"} onClick={begin}>
          {mode === "upload" ? <><Upload className="h-4 w-4" /> Write it out</> : <><Mic className="h-4 w-4" /> Start recording</>}
        </button>
      </div>
    );
  }

  const live = phase === "recording" && mode !== "upload";
  return (
    <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="card h-fit space-y-4 p-5">
        <p className="truncate font-extrabold">{title}</p>
        {live ? (
          <>
            <div className="flex items-center gap-3">
              <span className={`h-3 w-3 rounded-full ${paused ? "bg-muted" : "animate-pulse bg-accent"}`} />
              <span className="font-mono text-3xl tabular-nums">{hms(elapsed)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-lime transition-[width] duration-150" style={{ width: `${Math.round(level * 100)}%` }} /></div>
            <p className="text-xs text-muted">{paused ? "Paused: nothing is being recorded." : "Recording. Keep this tab open; the screen stays on."}</p>
            <div className="flex gap-2">
              <button type="button" className="btn-ghost flex-1" onClick={togglePause}>{paused ? <><Play className="h-4 w-4" /> Resume</> : <><Pause className="h-4 w-4" /> Pause</>}</button>
              <button type="button" className="btn-lime flex-1" onClick={() => void finish()}><Square className="h-4 w-4" /> Finish</button>
            </div>
          </>
        ) : phase === "error" || phase === "done" ? (
          <>
            {phase === "done" && <p className="text-sm font-semibold">The minutes are ready.</p>}
            {phase === "error" && error && <p className="text-sm text-accent">{error}</p>}
            {id.current && <button type="button" className="btn-lime w-full" onClick={() => router.push(`/meetings/${id.current}`)}>{phase === "done" ? "Open the minutes" : "Open the meeting"}</button>}
          </>
        ) : (
          <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> {status || "Working…"}</p>
        )}
        {queue > 0 && <p className="flex items-center gap-2 text-xs text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Writing out {queue} part{queue > 1 ? "s" : ""}…</p>}
        {recording && <a href={recording} download={`${title}.${uploadParts.current.length ? "mp3" : "webm"}`} className="btn-ghost w-full text-sm">Download the recording</a>}
        {error && phase !== "error" && <p className="text-xs text-accent">{error}</p>}
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      <div className="card min-h-64 p-5">
        <h3 className="mb-3 text-sm font-extrabold">Transcript so far</h3>
        {lines.length ? (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-2 text-sm">
            {lines.map((l, i) => <p key={i}><span className="mr-2 font-mono text-xs text-muted">{hms(l.start)}</span>{l.speaker && <b className="mr-1.5">{speakerName(l.speaker, l.speaker === "you" && myName.current ? { you: myName.current } : undefined)}:</b>}{l.text}</p>)}
          </div>
        ) : (
          <p className="text-sm text-muted">{live ? "Words appear here every few minutes as the meeting goes on." : "Words appear here as each part is written out."}</p>
        )}
      </div>
    </div>
  );
}
