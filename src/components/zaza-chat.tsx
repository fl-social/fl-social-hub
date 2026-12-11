"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowUp, FileText, Mic, Paperclip, RotateCcw, Square, X } from "lucide-react";
import { prepareFile, toWav, type OutgoingFile } from "@/lib/client-files";
import { ProposalList, splitProposals, type Proposal } from "./zaza-proposals";
import { ZazaAvatar } from "./zaza-avatar";
import { Sparkle } from "./ui";
import { useAssistantName } from "./assistant-name";

type Shown = { name: string; kind: OutgoingFile["kind"]; preview?: string };
type Msg = { role: "user" | "assistant"; content: string; files?: Shown[]; proposals?: Proposal[] };

const MAX_BYTES = 3_000_000;
const MAX_VOICE_S = 80;

const STORE = "zaza-chat";
export const ZAZA_SUGGESTIONS = [
  "What's happening this week?",
  "What's waiting for approval?",
  "What's overdue or due soon?",
  "Who is working on what?",
  "Write a caption inviting people to Sunday service",
  "Give me 5 content ideas for our next campaign",
];

/** Renders the assistant's light formatting (**bold**, "- " bullets, line breaks) without using raw HTML. */
function Rich({ text }: { text: string }) {
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
    );
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) blocks.push(<ul key={blocks.length} className="my-1.5 list-disc space-y-1 pl-5">{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    list = [];
  };
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*[-*•]\s+(.*)/);
    if (m) { list.push(m[1]); continue; }
    flush();
    if (line.trim()) blocks.push(<p key={blocks.length} className="my-1">{inline(line)}</p>);
  }
  flush();
  return <>{blocks}</>;
}

export function ZazaChat({
  compact,
  initialPrompt,
  enabled,
  context,
  storageKey = STORE,
  suggestions = ZAZA_SUGGESTIONS,
  intro = "I can catch you up on the team, write captions, listen to voice notes, read files, and set up plans and posts for you to approve.",
  heightClass,
}: {
  compact?: boolean;
  initialPrompt?: string;
  enabled: boolean;
  /** Extra page context the assistant should answer from, e.g. { kind: "analytics", from, to, platform }. */
  context?: Record<string, string>;
  storageKey?: string;
  suggestions?: string[];
  intro?: string;
  heightClass?: string;
}) {
  const aiName = useAssistantName();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<OutgoingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  /** The chat just cleared by "New chat", kept for a few seconds so it can be undone. */
  const [cleared, setCleared] = useState<Msg[] | null>(null);
  const [recording, setRecording] = useState<{ started: number; secs: number } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);

  // Keep the conversation for this browser tab, so it follows you between pages (file contents aren't kept).
  useEffect(() => {
    try { const saved = sessionStorage.getItem(storageKey); if (saved) setMessages(JSON.parse(saved)); } catch { /* storage unavailable */ }
  }, [storageKey]);
  useEffect(() => {
    try {
      const slim = messages.slice(-30).map((m) => ({ ...m, files: m.files?.map((f) => ({ name: f.name, kind: f.kind })) }));
      sessionStorage.setItem(storageKey, JSON.stringify(slim));
    } catch { /* storage unavailable */ }
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy, storageKey]);
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((t) => t.stop()), []);
  useEffect(() => {
    if (!cleared) return;
    const t = setTimeout(() => setCleared(null), 8000);
    return () => clearTimeout(t);
  }, [cleared]);
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      const secs = Math.floor((Date.now() - recording.started) / 1000);
      setRecording((r) => (r ? { ...r, secs } : r));
      if (secs >= MAX_VOICE_S) recorder.current?.stop();
    }, 250);
    return () => clearInterval(t);
  }, [recording]);

  async function send(text: string, extra: OutgoingFile[] = files) {
    const content = text.trim();
    if ((!content && !extra.length) || busy) return;
    setError(undefined);
    const mine: Msg = { role: "user", content, files: extra.map((f) => ({ name: f.name, kind: f.kind, preview: f.preview })) };
    const next = [...messages, mine];
    setMessages(next);
    setInput("");
    setFiles([]);
    setBusy(true);
    try {
      const payload = next.map((m, i) => ({
        role: m.role,
        content: m.role === "assistant" && m.proposals?.length ? `${m.content}\n\n[Proposed: ${m.proposals.map((p) => `${p.type} "${p.title}"${p.state ? ` (${p.state})` : ""}`).join("; ")}]` : m.content,
        ...(i === next.length - 1 && extra.length
          ? { attachments: extra.map(({ name, mimeType, data }) => ({ name, mimeType, data })) }
          : m.files?.length ? { attachmentNames: m.files.map((f) => f.name) } : {}),
      }));
      const res = await fetch("/api/zaza", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: payload, context }) });
      const data = await res.json().catch(() => ({ error: res.status === 413 ? `Those files are too big for ${aiName}.` : `${aiName} couldn't answer just now.` }));
      if (!res.ok) throw new Error(data.error ?? `${aiName} couldn't answer just now.`);
      const { text: reply, proposals } = splitProposals(data.reply);
      setMessages([...next, { role: "assistant", content: reply, proposals: proposals.length ? proposals : undefined }]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setError(undefined);
    try {
      const prepared = await Promise.all([...list].slice(0, 4 - files.length).map(prepareFile));
      const all = [...files, ...prepared];
      if (all.reduce((s, f) => s + f.size, 0) > MAX_BYTES) return setError(`That's a bit big for ${aiName}. Keep attachments under 3 MB in total.`);
      setFiles(all);
    } catch {
      setError("Couldn't read that file.");
    }
  }

  async function toggleRecording() {
    if (recording) { recorder.current?.stop(); return; }
    setError(undefined);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setError(`${aiName} needs microphone access to hear voice notes. Allow it in your browser and try again.`);
    }
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setRecording(null);
      recorder.current = null;
      try {
        const wav = await toWav(new Blob(chunks, { type: rec.mimeType }));
        if (wav.seconds < 0.6) return;
        const note: OutgoingFile = { name: `Voice note (${Math.round(wav.seconds)}s)`, mimeType: "audio/wav", data: wav.data, kind: "audio", preview: wav.url, size: Math.round(wav.data.length * 0.75) };
        await send(input, [...files, note]);
      } catch {
        setError("Couldn't process that recording. Please try again.");
      }
    };
    recorder.current = rec;
    rec.start();
    setRecording({ started: Date.now(), secs: 0 });
  }

  useEffect(() => {
    if (initialPrompt && enabled && !sentInitial.current) { sentInitial.current = true; send(initialPrompt, []); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, enabled]);

  if (!enabled) {
    return (
      <div className="flex flex-col items-center p-6 text-center">
        <ZazaAvatar size={compact ? 72 : 110} className="animate-float" />
        <h3 className="mt-3 text-xl font-extrabold">{aiName} is almost ready!</h3>
        <p className="mt-1 max-w-sm text-sm text-muted">
          She needs the free Google Gemini key to start talking. An admin adds it once, then she can write captions and catch you up on the team.
        </p>
      </div>
    );
  }

  const FileChip = ({ f, onRemove }: { f: Shown; onRemove?: () => void }) =>
    f.kind === "audio" && f.preview ? (
      <span className="flex items-center gap-1">
        <audio controls src={f.preview} className="h-8 max-w-[14rem]" />
        {onRemove && <button type="button" onClick={onRemove} aria-label={`Remove ${f.name}`} className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10"><X className="h-3.5 w-3.5" /></button>}
      </span>
    ) : (
      <span className="inline-flex max-w-[14rem] items-center gap-1.5 rounded-xl bg-surface/80 py-1 pr-1.5 pl-1 text-xs text-ink">
        {f.kind === "image" && f.preview
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={f.preview} alt="" className="h-8 w-8 rounded-lg object-cover" />
          : f.kind === "audio" ? <Mic className="ml-1 h-3.5 w-3.5 shrink-0 text-accent" /> : <FileText className="ml-1 h-3.5 w-3.5 shrink-0 text-accent" />}
        <span className="truncate">{f.name}</span>
        {onRemove && <button type="button" onClick={onRemove} aria-label={`Remove ${f.name}`} className="grid h-5 w-5 shrink-0 place-items-center rounded-full hover:bg-black/10"><X className="h-3 w-3" /></button>}
      </span>
    );

  return (
    <div className={`flex min-h-0 flex-col ${heightClass ?? (compact ? "h-full" : "h-[calc(100dvh-16rem)] min-h-[28rem]")}`}>
      <div role="log" aria-live="polite" aria-label={`Conversation with ${aiName}`} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center py-4 text-center animate-rise">
            <div className="relative">
              <ZazaAvatar size={compact ? 80 : 120} className="animate-float" />
              <Sparkle className="absolute -right-2 top-2 h-5 w-5 text-accent animate-twinkle" />
            </div>
            <h3 className="mt-3 text-2xl font-extrabold">Hi, I&apos;m {aiName}!</h3>
            <p className="mt-1 max-w-sm text-sm text-muted">{intro}</p>
            <div className="mt-4 flex max-w-xl flex-wrap justify-center gap-2">
              {suggestions.slice(0, compact ? 4 : 6).map((s) => (
                <button key={s} onClick={() => send(s, [])} className="pill border border-line bg-surface py-1.5 text-left transition hover:-translate-y-0.5 hover:border-accent hover:text-accent">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="ml-auto flex max-w-[85%] flex-col items-end gap-1.5 animate-pop">
              {m.files?.length ? <div className="flex flex-wrap justify-end gap-1.5">{m.files.map((f, j) => <FileChip key={j} f={f} />)}</div> : null}
              {m.content && <div className="rounded-3xl rounded-br-lg bg-accent px-4 py-2.5 text-sm text-accent-ink">{m.content}</div>}
            </div>
          ) : (
            <div key={i} className="flex max-w-[92%] items-start gap-2 animate-pop">
              <ZazaAvatar size={34} animated={false} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                {m.content && <div className="rounded-3xl rounded-tl-lg bg-surface-2 px-4 py-2.5 text-sm leading-relaxed"><Rich text={m.content} /></div>}
                {m.proposals && (
                  <ProposalList
                    proposals={m.proposals}
                    onChange={(proposals) => setMessages((all) => all.map((x, j) => (j === i ? { ...x, proposals } : x)))}
                  />
                )}
              </div>
            </div>
          ),
        )}
        {busy && (
          <div className="flex items-center gap-2">
            <ZazaAvatar size={34} />
            <div className="flex gap-1 rounded-3xl bg-surface-2 px-4 py-3" aria-label={`${aiName} is thinking`}>
              {[0, 1, 2].map((d) => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${d * 120}ms` }} />)}
            </div>
          </div>
        )}
        {error && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
        <div ref={bottom} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="border-t border-line p-3">
        {cleared && (
          <div role="status" className="mb-2 flex items-center gap-3 rounded-2xl bg-ink px-4 py-2 text-sm text-bg animate-pop">
            <span className="flex-1">Started a new chat.</span>
            <button type="button" onClick={() => { setMessages(cleared); setCleared(null); }} className="rounded-full px-2 py-1 font-bold underline underline-offset-2">Undo</button>
          </div>
        )}
        {files.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5 rounded-2xl bg-surface-2 p-1.5">
            {files.map((f, i) => <FileChip key={i} f={f} onRemove={() => setFiles((all) => all.filter((_, j) => j !== i))} />)}
          </div>
        )}
        {recording ? (
          <div className="flex items-center gap-3 rounded-full bg-danger-soft py-1.5 pr-1.5 pl-4 text-sm text-danger animate-pop">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />
            <span className="flex-1 font-semibold tabular-nums">Listening… {Math.floor(recording.secs / 60)}:{String(recording.secs % 60).padStart(2, "0")} <span className="font-normal opacity-75">(up to {Math.floor(MAX_VOICE_S / 60)}:{String(MAX_VOICE_S % 60).padStart(2, "0")})</span></span>
            <button type="button" onClick={toggleRecording} className="btn-primary py-1.5 text-xs"><Square className="h-3.5 w-3.5 fill-current" /> Send voice note</button>
          </div>
        ) : (
          <div className="flex items-end gap-1.5">
            {messages.length > 0 && (
              <button type="button" onClick={() => { setCleared(messages); setMessages([]); setError(undefined); }} title="Start a new chat" aria-label="Start a new chat" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink">
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            <button type="button" onClick={() => fileInput.current?.click()} disabled={busy || files.length >= 4} title="Attach images, PDFs or documents" aria-label="Attach files" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-40">
              <Paperclip className="h-4 w-4" />
            </button>
            <input ref={fileInput} type="file" multiple hidden accept="image/*,application/pdf,.docx,.txt,.md,.csv,audio/*" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
              onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } }}
              rows={1}
              placeholder={files.length ? "Add a message (optional)…" : `Ask ${aiName} anything…`}
              aria-label={`Message ${aiName}`}
              className="input max-h-32 min-h-10 flex-1 resize-none py-2.5"
            />
            {input.trim() || files.length ? (
              <button disabled={busy} aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition hover:-translate-y-0.5 disabled:opacity-40">
                <ArrowUp className="h-5 w-5" />
              </button>
            ) : (
              <button type="button" onClick={toggleRecording} disabled={busy} title="Record a voice note" aria-label="Record a voice note" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lime text-lime-ink transition hover:-translate-y-0.5 disabled:opacity-40">
                <Mic className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
