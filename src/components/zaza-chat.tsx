"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowUp, RotateCcw } from "lucide-react";
import { ZazaAvatar } from "./zaza-avatar";
import { Sparkle } from "./ui";

type Msg = { role: "user" | "assistant"; content: string };

const STORE = "zaza-chat";
export const ZAZA_SUGGESTIONS = [
  "What's happening this week?",
  "What's waiting for approval?",
  "What's overdue or due soon?",
  "Who is working on what?",
  "Write a caption inviting people to Sunday service",
  "Give me 5 content ideas for our next campaign",
];

/** Renders Zaza's light formatting (**bold**, "- " bullets, line breaks) without using raw HTML. */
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

export function ZazaChat({ compact, initialPrompt, enabled }: { compact?: boolean; initialPrompt?: string; enabled: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const bottom = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  // Keep the conversation for this browser tab, so it follows you between pages.
  useEffect(() => {
    try { const saved = sessionStorage.getItem(STORE); if (saved) setMessages(JSON.parse(saved)); } catch { /* storage unavailable */ }
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(STORE, JSON.stringify(messages.slice(-30))); } catch { /* storage unavailable */ }
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setError(undefined);
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/zaza", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Zaza couldn't answer just now.");
      setMessages([...next, { role: "assistant", content: data.reply }]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialPrompt && enabled && !sentInitial.current) { sentInitial.current = true; send(initialPrompt); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, enabled]);

  if (!enabled) {
    return (
      <div className="flex flex-col items-center p-6 text-center">
        <ZazaAvatar size={compact ? 72 : 110} className="animate-float" />
        <h3 className="mt-3 text-xl font-extrabold">Zaza is almost ready!</h3>
        <p className="mt-1 max-w-sm text-sm text-muted">
          She needs the free Google Gemini key to start talking. An admin adds it once, then she can write captions and catch you up on the team.
        </p>
      </div>
    );
  }

  return (
    <div className={`flex min-h-0 flex-col ${compact ? "h-full" : "h-[calc(100dvh-16rem)] min-h-[28rem]"}`}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center py-4 text-center animate-rise">
            <div className="relative">
              <ZazaAvatar size={compact ? 80 : 120} className="animate-float" />
              <Sparkle className="absolute -right-2 top-2 h-5 w-5 text-accent animate-twinkle" />
            </div>
            <h3 className="mt-3 text-2xl font-extrabold">Hi, I&apos;m Zaza!</h3>
            <p className="mt-1 max-w-sm text-sm text-muted">I can catch you up on what the team is doing, or help write captions and content ideas.</p>
            <div className="mt-4 flex max-w-xl flex-wrap justify-center gap-2">
              {ZAZA_SUGGESTIONS.slice(0, compact ? 4 : 6).map((s) => (
                <button key={s} onClick={() => send(s)} className="pill border border-line bg-surface py-1.5 text-left transition hover:-translate-y-0.5 hover:border-accent hover:text-accent">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="ml-auto max-w-[85%] rounded-3xl rounded-br-lg bg-accent px-4 py-2.5 text-sm text-accent-ink animate-pop">{m.content}</div>
          ) : (
            <div key={i} className="flex max-w-[92%] items-start gap-2 animate-pop">
              <ZazaAvatar size={34} animated={false} className="mt-0.5" />
              <div className="rounded-3xl rounded-tl-lg bg-surface-2 px-4 py-2.5 text-sm leading-relaxed"><Rich text={m.content} /></div>
            </div>
          ),
        )}
        {busy && (
          <div className="flex items-center gap-2">
            <ZazaAvatar size={34} />
            <div className="flex gap-1 rounded-3xl bg-surface-2 px-4 py-3" aria-label="Zaza is thinking">
              {[0, 1, 2].map((d) => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${d * 120}ms` }} />)}
            </div>
          </div>
        )}
        {error && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
        <div ref={bottom} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-end gap-2 border-t border-line p-3">
        {messages.length > 0 && (
          <button type="button" onClick={() => { setMessages([]); setError(undefined); }} title="Start a new chat" aria-label="Start a new chat" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink">
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
          rows={1}
          placeholder="Ask Zaza anything…"
          aria-label="Message Zaza"
          className="input max-h-32 min-h-10 flex-1 resize-none py-2.5"
        />
        <button disabled={busy || !input.trim()} aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition hover:-translate-y-0.5 disabled:opacity-40">
          <ArrowUp className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}
