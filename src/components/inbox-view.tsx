"use client";

import { useState } from "react";
import { MessageCircle, Mail, Layers } from "lucide-react";
import { PLATFORMS } from "@/lib/platforms";
import { Flower, PlatformIcon, Sparkle } from "./ui";

type Kind = "all" | "comments" | "messages";

const KINDS: { id: Kind; label: string; icon: typeof Layers }[] = [
  { id: "all", label: "Everything", icon: Layers },
  { id: "comments", label: "Comments", icon: MessageCircle },
  { id: "messages", label: "Messages", icon: Mail },
];

/** Unified inbox. Conversations arrive once platforms are connected (Phase 2); filters work today. */
export function InboxView({ canReply }: { canReply: boolean }) {
  const [kind, setKind] = useState<Kind>("all");
  const [platform, setPlatform] = useState<string | null>(null);

  const supported = PLATFORMS.filter((p) =>
    kind === "all" ? p.inbox.comments || p.inbox.messages : kind === "comments" ? p.inbox.comments : p.inbox.messages,
  );
  const visible = platform ? supported.filter((p) => p.id === platform) : supported;

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <div className="space-y-5">
        <div className="card p-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              onClick={() => setKind(k.id)}
              className={`group flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition ${
                kind === k.id ? "bg-accent text-accent-ink" : "hover:bg-surface-2"
              }`}
            >
              <k.icon className="h-4 w-4 group-hover:animate-wiggle" /> {k.label}
              <span className={`ml-auto rounded-full px-2 text-xs ${kind === k.id ? "bg-lime text-lime-ink" : "bg-surface-2 text-muted"}`}>0</span>
            </button>
          ))}
        </div>

        <div>
          <div className="label px-1">Channels</div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setPlatform(null)} className={`pill border py-1.5 transition ${platform === null ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:-translate-y-0.5"}`}>
              All
            </button>
            {supported.map((p) => (
              <button
                key={p.id}
                onClick={() => setPlatform(platform === p.id ? null : p.id)}
                className={`pill border py-1.5 transition ${platform === p.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:-translate-y-0.5"}`}
              >
                <PlatformIcon id={p.id} size={13} /> {p.name}
              </button>
            ))}
          </div>
        </div>

        <p className="rounded-2xl bg-surface-2 p-3 text-xs text-muted">
          {canReply ? "You can reply to comments and messages." : "You can read the inbox. An admin can give you permission to reply on the Team page."}
        </p>
      </div>

      <div className="card relative min-h-80 overflow-hidden p-6 animate-pop">
        <Flower className="absolute -right-8 -top-8 h-32 w-32 text-lavender animate-spin-slow" />
        <Sparkle className="absolute left-8 bottom-8 h-6 w-6 text-lime animate-twinkle" />
        <div className="relative mx-auto max-w-md py-8 text-center">
          <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-3xl bg-lime text-3xl animate-float">💬</div>
          <h2 className="text-2xl font-extrabold">All quiet for now</h2>
          <p className="mt-2 text-sm text-muted">
            Once the church&apos;s accounts are connected, new {kind === "all" ? "comments and messages" : kind} will land here, ready to answer.
          </p>
          <ul className="mt-6 grid gap-2 text-left">
            {visible.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3">
                <span className="flex items-center gap-2 text-sm font-semibold"><PlatformIcon id={p.id} size={18} /> {p.name}</span>
                <span className="flex gap-1.5">
                  {p.inbox.comments && <span className="pill bg-lavender text-lavender-ink">Comments</span>}
                  {p.inbox.messages && <span className="pill bg-accent-soft text-accent">Messages</span>}
                  <span className="pill bg-surface-2 text-muted">Not connected</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
