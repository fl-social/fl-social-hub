"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, ExternalLink, RefreshCw, Send, Flag, Layers, Mail, MailOpen, MessageCircle, Sparkles, UserRound } from "lucide-react";
import { PLATFORMS } from "@/lib/platforms";
import { INBOX_CATEGORIES, SENTIMENTS, type InboxCategory, type InboxMessage, type Sentiment } from "@/lib/types";
import { assignMessageAction, replyInboxAction, syncInboxAction, loadSampleInboxAction, relabelAction, setAutoGroupAction, setReadAction, sortNowAction, toggleFlagAction } from "@/app/inbox-actions";
import { Flower, PlatformIcon, Sparkle } from "./ui";
import { Doodle } from "./doodles";
import { clock, dateClock } from "@/lib/clock";
import { useAssistantName } from "./assistant-name";

type Status = "all" | "unread" | "read" | "flagged" | "mine" | "unassigned";
type Kind = "all" | "comment" | "message";
type GroupBy = "none" | "type" | "mood";

const STATUSES: { id: Status; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "unread", label: "Unread" },
  { id: "read", label: "Read" },
  { id: "flagged", label: "Flagged" },
  { id: "mine", label: "Assigned to me" },
  { id: "unassigned", label: "Unassigned" },
];
const KINDS: { id: Kind; label: string; icon: typeof Layers }[] = [
  { id: "all", label: "All", icon: Layers },
  { id: "comment", label: "Comments", icon: MessageCircle },
  { id: "message", label: "Messages", icon: Mail },
];
const MOOD_STYLE: Record<Sentiment, string> = {
  positive: "bg-ok-soft text-ok",
  neutral: "bg-surface-2 text-muted",
  negative: "bg-danger-soft text-danger",
};
const MOOD_DOT: Record<Sentiment, string> = { positive: "bg-ok", neutral: "bg-muted", negative: "bg-danger" };

function ago(iso: string) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

export function InboxView({
  canReply,
  messages,
  members,
  meId,
  autoGroup,
  canToggleAuto,
  aiEnabled,
  sampleAllowed,
  openId,
  groups: profileGroups,
  defaultGroupId,
  lastChecked,
  hasConnections,
  canTriage = true,
}: {
  canReply: boolean;
  /** Creators and up can mark read, flag, assign, relabel, sort and check for new messages; viewers only read. */
  canTriage?: boolean;
  messages: InboxMessage[];
  members: { id: string; name: string }[];
  meId: string;
  autoGroup: boolean;
  canToggleAuto: boolean;
  aiEnabled: boolean;
  sampleAllowed: boolean;
  openId?: string;
  /** Profile groups to filter by (only when "All groups" is selected). */
  groups: { id: string; name: string; color: string }[];
  defaultGroupId?: string;
  lastChecked?: string;
  hasConnections: boolean;
}) {
  const aiName = useAssistantName();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<Status>("all");
  const [kind, setKind] = useState<Kind>("all");
  const [platform, setPlatform] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [category, setCategory] = useState<InboxCategory | "">("");
  const [mood, setMood] = useState<Sentiment | "">("");
  const [groupBy, setGroupBy] = useState<GroupBy>(autoGroup ? "type" : "none");
  const [open, setOpen] = useState<string | undefined>(openId);
  const [note, setNote] = useState<{ ok: boolean; text: string }>();
  const name = (id?: string) => members.find((m) => m.id === id)?.name ?? id;
  const run = (fn: () => Promise<unknown>) => start(async () => {
    const r = await fn();
    const error = r && typeof r === "object" && "error" in r ? (r as { error?: string }).error : undefined;
    if (error) setNote({ ok: false, text: error });
    router.refresh();
  });

  const inbox = PLATFORMS.filter((p) => p.inbox.comments || p.inbox.messages);
  const matchStatus = (m: InboxMessage, s: Status) =>
    s === "all" || (s === "unread" && !m.read) || (s === "read" && m.read) || (s === "flagged" && m.flagged) || (s === "mine" && m.assignee === meId) || (s === "unassigned" && !m.assignee);
  const groupOf = (m: InboxMessage) => (m.groupId && profileGroups.some((g) => g.id === m.groupId) ? m.groupId : defaultGroupId);
  const base = messages.filter((m) => (kind === "all" || m.kind === kind) && (!platform || m.platform === platform) && (!group || groupOf(m) === group));
  const checkNow = () =>
    start(async () => {
      const r = await syncInboxAction();
      setNote(r.error ? { ok: false, text: r.error } : { ok: true, text: r.added ? `${r.added} new message${r.added === 1 ? "" : "s"} arrived.` : "No new messages." });
      router.refresh();
    });
  const shown = base.filter((m) => matchStatus(m, status) && (!category || m.category === category) && (!mood || m.sentiment === mood));
  const unsorted = messages.filter((m) => !m.category).length;

  const groups = useMemo(() => {
    if (groupBy === "none") return [{ key: "all", label: "", items: shown }];
    if (groupBy === "type")
      return [...INBOX_CATEGORIES.map((c) => ({ key: c.id, label: c.label, doodle: c.doodle, items: shown.filter((m) => m.category === c.id) })), { key: "none", label: "Not sorted yet", doodle: undefined, items: shown.filter((m) => !m.category) }].filter((g) => g.items.length);
    return [...SENTIMENTS.map((s) => ({ key: s.id, label: s.label, mood: s.id, items: shown.filter((m) => m.sentiment === s.id) })), { key: "none", label: "Not sorted yet", mood: undefined, items: shown.filter((m) => !m.sentiment) }].filter((g) => g.items.length);
  }, [groupBy, shown]);

  const toggleAuto = () =>
    start(async () => {
      const r = await setAutoGroupAction(!autoGroup);
      if (r.error) setNote({ ok: false, text: r.error });
      else { setNote(!autoGroup ? { ok: true, text: `Automatic grouping is on${r.sorted ? `; ${aiName} sorted ${r.sorted} message${r.sorted === 1 ? "" : "s"}` : ""}.` } : { ok: true, text: "Automatic grouping is off." }); if (!autoGroup) setGroupBy("type"); }
      router.refresh();
    });
  const sortNow = () =>
    start(async () => {
      const r = await sortNowAction();
      setNote(r.error ? { ok: false, text: r.error } : { ok: true, text: `${aiName} sorted ${r.sorted} message${r.sorted === 1 ? "" : "s"}.` });
      router.refresh();
    });

  const openMsg = (m: InboxMessage) => {
    setOpen(open === m.id ? undefined : m.id);
    if (!m.read && canTriage) run(() => setReadAction([m.id], true));
  };

  const Row = ({ m }: { m: InboxMessage }) => {
    const expanded = open === m.id;
    const cat = INBOX_CATEGORIES.find((c) => c.id === m.category);
    return (
      <li className={`rounded-2xl border transition ${expanded ? "border-accent bg-surface shadow-soft" : m.read ? "border-line bg-surface" : "border-accent/30 bg-accent-soft/40"}`}>
        <div className="flex gap-3 p-3">
          <button type="button" onClick={() => openMsg(m)} className="flex min-w-0 flex-1 gap-3 text-left" aria-expanded={expanded}>
            <span className="relative mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-bold">
              {m.author.name.replace(/^Sample:\s*/, "")[0]}
              <span className="absolute -right-1 -bottom-1 grid h-5 w-5 place-items-center rounded-full bg-surface ring-2 ring-surface"><PlatformIcon id={m.platform} size={11} /></span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 text-sm">
                {!m.read && <span className="h-2 w-2 rounded-full bg-accent" aria-label="Unread" />}
                <span className={m.read ? "font-medium" : "font-bold"}>{m.author.name}</span>
                <span className="text-xs text-muted">{m.kind === "comment" ? `commented${m.postTitle ? ` on ${m.postTitle}` : ""}` : "sent a message"} · {ago(m.receivedAt)}</span>
                {m.sample && <span className="pill bg-warn-soft py-0 text-[10px] text-warn">Sample</span>}
              </span>
              <span className={`mt-0.5 block text-sm ${expanded ? "whitespace-pre-wrap" : "line-clamp-2"} ${m.read ? "text-muted" : ""}`}>{m.text}</span>
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                {cat && <span className="pill border border-line bg-surface py-0.5 text-[11px]"><Doodle name={cat.doodle} size={12} tone="none" /> {cat.label}</span>}
                {m.sentiment && <span className={`pill py-0.5 text-[11px] ${MOOD_STYLE[m.sentiment]}`}>{SENTIMENTS.find((s) => s.id === m.sentiment)?.label}</span>}
                {m.assignee && <span className="pill bg-lavender py-0.5 text-[11px] text-lavender-ink"><UserRound className="h-3 w-3" /> {m.assignee === meId ? "You" : name(m.assignee)}</span>}
              </span>
            </span>
          </button>
          {canTriage && <div className="flex shrink-0 flex-col items-center gap-1">
            <button type="button" onClick={() => run(() => toggleFlagAction(m.id))} aria-pressed={m.flagged} title={m.flagged ? "Remove flag" : "Flag for follow-up"} aria-label={m.flagged ? "Remove flag" : "Flag"}
              className={`grid h-8 w-8 place-items-center rounded-full transition hover:bg-surface-2 pointer-coarse:h-10 pointer-coarse:w-10 ${m.flagged ? "text-danger" : "text-muted"}`}>
              <Flag className={`h-4 w-4 ${m.flagged ? "fill-current" : ""}`} />
            </button>
            <button type="button" onClick={() => run(() => setReadAction([m.id], !m.read))} title={m.read ? "Mark as unread" : "Mark as read"} aria-label={m.read ? "Mark as unread" : "Mark as read"}
              className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface-2 pointer-coarse:h-10 pointer-coarse:w-10">
              {m.read ? <Mail className="h-4 w-4" /> : <MailOpen className="h-4 w-4" />}
            </button>
          </div>}
        </div>
        {expanded && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2.5 text-xs animate-rise">
            {canTriage && <>
            <label className="flex items-center gap-1.5">
              <span className="text-muted">Assign to</span>
              <select value={m.assignee ?? ""} onChange={(e) => run(() => assignMessageAction(m.id, e.target.value || null))} className="input w-auto py-1 text-xs">
                <option value="">Nobody</option>
                {members.map((x) => <option key={x.id} value={x.id}>{x.id === meId ? `Me (${x.name})` : x.name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-muted">Type</span>
              <select value={m.category ?? ""} onChange={(e) => run(() => relabelAction(m.id, { category: e.target.value || undefined }))} className="input w-auto py-1 text-xs">
                <option value="">Not sorted</option>
                {INBOX_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-muted">Mood</span>
              <select value={m.sentiment ?? ""} onChange={(e) => run(() => relabelAction(m.id, { sentiment: e.target.value || undefined }))} className="input w-auto py-1 text-xs">
                <option value="">Not sorted</option>
                {SENTIMENTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            </>}
            {m.permalink && <a href={m.permalink} target="_blank" rel="noreferrer" className="pill py-1 text-accent hover:bg-accent-soft"><ExternalLink className="h-3.5 w-3.5" /> Open on {PLATFORMS.find((p) => p.id === m.platform)?.name}</a>}
            {!((m.platform === "telegram" && m.source) || m.ref) && <span className="ml-auto text-muted">{canReply ? "Replying from here arrives with the channel connections." : "Ask an admin for reply access."}</span>}
          </div>
        )}
        {expanded && ((m.platform === "telegram" && m.source) || m.ref) && (
          <ReplyBox m={m} canReply={canReply} nameOf={name} />
        )}
      </li>
    );
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <div className="space-y-5">
        <div className="card p-2">
          {STATUSES.map((s) => {
            const n = base.filter((m) => matchStatus(m, s.id)).length;
            return (
              <button key={s.id} onClick={() => setStatus(s.id)}
                className={`group flex w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-sm font-semibold transition ${status === s.id ? "bg-accent text-accent-ink" : "hover:bg-surface-2"}`}>
                {s.id === "flagged" ? <Flag className="h-4 w-4" /> : s.id === "unread" ? <Mail className="h-4 w-4" /> : s.id === "read" ? <MailOpen className="h-4 w-4" /> : s.id === "mine" || s.id === "unassigned" ? <UserRound className="h-4 w-4" /> : <Layers className="h-4 w-4" />}
                {s.label}
                <span className={`ml-auto rounded-full px-2 text-xs ${status === s.id ? "bg-lime text-lime-ink" : "bg-surface-2 text-muted"}`}>{n}</span>
              </button>
            );
          })}
        </div>

        {hasConnections && canTriage && (
          <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
            <span>{lastChecked ? `Checked ${clock(new Date(lastChecked))}` : "Not checked yet"}</span>
            <button type="button" onClick={checkNow} disabled={pending} className="pill border border-line bg-surface py-1 font-semibold text-ink transition hover:-translate-y-0.5 disabled:opacity-50">
              <RefreshCw className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} /> Check now
            </button>
          </div>
        )}

        {profileGroups.length > 1 && (
          <div>
            <div className="label px-1">Profile group</div>
            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => setGroup(null)} className={`pill border py-1.5 transition ${group === null ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:-translate-y-0.5"}`}>All</button>
              {profileGroups.map((g) => {
                const n = messages.filter((m) => groupOf(m) === g.id && !m.read).length;
                return (
                  <button key={g.id} onClick={() => setGroup(group === g.id ? null : g.id)}
                    className={`pill border py-1.5 transition ${group === g.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:-translate-y-0.5"}`}>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} /> {g.name}
                    {n > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] text-accent-ink">{n}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <div className="label px-1">Kind</div>
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <button key={k.id} onClick={() => setKind(k.id)} className={`pill border py-1.5 transition ${kind === k.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:-translate-y-0.5"}`}>
                <k.icon className="h-3.5 w-3.5" /> {k.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="label px-1">Channels</div>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => setPlatform(null)} className={`pill border py-1.5 transition ${platform === null ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:-translate-y-0.5"}`}>All</button>
            {inbox.map((p) => (
              <button key={p.id} onClick={() => setPlatform(platform === p.id ? null : p.id)} title={p.name}
                className={`pill border py-1.5 transition ${platform === p.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:-translate-y-0.5"}`}>
                <PlatformIcon id={p.id} size={13} /> {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="glass rounded-3xl bg-lavender p-4 text-lavender-ink">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold">Automatic grouping</div>
              <p className="text-xs opacity-85">{aiName} sorts new messages by type of request and mood, so prayer requests and upset people are never missed.</p>
            </div>
            <button type="button" role="switch" aria-checked={autoGroup} aria-label="Automatic grouping" disabled={!canToggleAuto || pending || !aiEnabled} onClick={toggleAuto}
              title={!aiEnabled ? `Needs ${aiName}'s AI key` : !canToggleAuto ? "Publishers and admins can change this" : undefined}
              className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${autoGroup ? "bg-accent" : "bg-surface"}`}>
              <span className={`absolute top-1 h-4 w-4 rounded-full shadow transition-all ${autoGroup ? "left-6 bg-accent-ink" : "left-1 bg-muted"}`} />
            </button>
          </div>
          {aiEnabled && canTriage && unsorted > 0 && (
            <button type="button" onClick={sortNow} disabled={pending} className="mt-3 pill bg-surface py-1 text-xs text-ink hover:-translate-y-0.5 disabled:opacity-50">
              <Sparkles className="h-3.5 w-3.5" /> Sort {unsorted} now
            </button>
          )}
        </div>
        {note && <p role="status" className={`rounded-2xl px-3 py-2 text-xs ${note.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>{note.text}</p>}
      </div>

      {messages.length === 0 ? (
        <div className="card relative min-h-80 overflow-hidden p-6 animate-pop">
          <Flower className="absolute -right-8 -top-8 h-32 w-32 text-lavender animate-spin-slow" />
          <Sparkle className="absolute left-8 bottom-8 h-6 w-6 text-lime animate-twinkle" />
          <div className="relative mx-auto max-w-md py-8 text-center">
            <Doodle name="chat" size={64} className="mx-auto mb-4 animate-float" />
            <h2 className="text-2xl font-extrabold">All quiet for now</h2>
            <p className="mt-2 text-sm text-muted">Once the church&apos;s accounts are connected, new comments and messages will land here, ready to answer.</p>
            {sampleAllowed && canTriage && (
              <button type="button" onClick={() => run(() => loadSampleInboxAction())} disabled={pending} className="btn-ghost mt-4 text-xs">
                Load sample messages (local testing only)
              </button>
            )}
            <ul className="mt-6 grid gap-2 text-left">
              {inbox.map((p) => (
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
      ) : (
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-full border border-line bg-surface p-1 text-xs font-semibold">
              <span className="px-2 text-muted">Group</span>
              {(["none", "type", "mood"] as GroupBy[]).map((g) => (
                <button key={g} type="button" aria-pressed={groupBy === g} onClick={() => setGroupBy(g)}
                  className={`rounded-full px-3 py-1 transition ${groupBy === g ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>
                  {g === "none" ? "Off" : g === "type" ? "By type" : "By mood"}
                </button>
              ))}
            </div>
            <label className="sr-only" htmlFor="ib-cat">Type</label>
            <select id="ib-cat" value={category} onChange={(e) => setCategory(e.target.value as InboxCategory | "")} className="input w-auto py-1.5 text-xs">
              <option value="">All types</option>
              {INBOX_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <label className="sr-only" htmlFor="ib-mood">Mood</label>
            <select id="ib-mood" value={mood} onChange={(e) => setMood(e.target.value as Sentiment | "")} className="input w-auto py-1.5 text-xs">
              <option value="">All moods</option>
              {SENTIMENTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            {canTriage && shown.some((m) => !m.read) && (
              <button type="button" onClick={() => run(() => setReadAction(shown.filter((m) => !m.read).map((m) => m.id), true))} className="pill ml-auto py-1.5 text-xs text-accent hover:bg-accent-soft">
                <CheckCheck className="h-3.5 w-3.5" /> Mark these read
              </button>
            )}
          </div>

          {shown.length === 0 ? (
            <div className="card flex flex-col items-center p-10 text-center text-sm text-muted">
              <Doodle name="sprout" size={48} tone="lavender" className="mb-2" />
              Nothing matches these filters.
            </div>
          ) : (
            <div className={`space-y-6 ${pending ? "opacity-70" : ""}`}>
              {groups.map((g) => (
                <section key={g.key}>
                  {g.label && (
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold">
                      {"doodle" in g && g.doodle && <Doodle name={g.doodle} size={20} tone="lime" />}
                      {"mood" in g && g.mood && <span className={`h-2.5 w-2.5 rounded-full ${MOOD_DOT[g.mood]}`} />}
                      {g.label} <span className="rounded-full bg-surface-2 px-2 text-xs font-semibold text-muted">{g.items.length}</span>
                    </h3>
                  )}
                  <ul className="space-y-2">{g.items.map((m) => <Row key={m.id} m={m} />)}</ul>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Reply through the Telegram bot; earlier replies from the team are shown above the box. */
function ReplyBox({ m, canReply, nameOf }: { m: InboxMessage; canReply: boolean; nameOf: (id: string) => string | undefined }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      setError(undefined);
      const r = await replyInboxAction(m.id, text);
      if (r.error) setError(r.error);
      else { setText(""); router.refresh(); }
    });
  return (
    <div className="space-y-2 border-t border-line px-3 py-3">
      {(m.replies ?? []).map((r, i) => (
        <div key={i} className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3 py-2 text-sm text-accent-ink">
          <div className="whitespace-pre-wrap">{r.text}</div>
          <div className="mt-0.5 text-[11px] opacity-75">{nameOf(r.by)} · {dateClock(r.at, { day: "numeric", month: "short" })}</div>
        </div>
      ))}
      {canReply ? (
        <div className="flex items-end gap-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={`Reply to ${m.author.name} on ${m.platform === "telegram" ? "Telegram" : m.platform === "facebook" ? "Facebook" : m.platform === "youtube" ? "YouTube" : "Instagram"}`} className="input min-h-0 flex-1 resize-y text-sm"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) send(); }} />
          <button type="button" onClick={send} disabled={pending || !text.trim()} className="btn-primary py-2 disabled:opacity-50"><Send className="h-4 w-4" /> {pending ? "Sending…" : "Send"}</button>
        </div>
      ) : (
        <p className="text-xs text-muted">Ask an admin for reply access.</p>
      )}
      {error && <p role="alert" className="rounded-2xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
      <p className="text-[11px] text-muted">
        {m.platform === "telegram" ? `Sent by the church's Telegram bot${m.kind === "comment" ? " as a reply in the discussion" : ""}.` : `Sent from the connected ${m.platform === "facebook" ? "Facebook Page" : m.platform === "youtube" ? "YouTube channel" : "Instagram account"}${m.kind === "comment" ? " as a reply to the comment" : ""}.`}
      </p>
    </div>
  );
}
