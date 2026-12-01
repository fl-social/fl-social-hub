import Link from "next/link";
import { anyPlatformById, platformById } from "@/lib/platforms";
import { Doodle, type DoodleName } from "./doodles";
import type { PostStatus } from "@/lib/types";

/* ---------- decorations ---------- */

export function Sparkle({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} style={style}>
      <path fill="currentColor" d="M12 0c.6 5.6 3.4 9 9 10.1v1.8C15.4 13 12.6 16.4 12 22h-.1c-.6-5.6-3.4-9-9-10.1v-1.8C8.5 9 11.3 5.6 11.9 0z" transform="translate(0 1)" />
    </svg>
  );
}

export function Flower({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={className}>
      <g fill="currentColor">
        {[0, 72, 144, 216, 288].map((r) => (
          <ellipse key={r} cx="50" cy="27" rx="17" ry="25" transform={`rotate(${r} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="14" />
      </g>
    </svg>
  );
}

export function Burst({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={className}>
      <path fill="currentColor" d="M50 0l7 33 30-18-18 30 31 5-31 7 18 30-30-18-7 31-7-31-30 18 18-30L0 50l31-5L13 15l30 18z" />
    </svg>
  );
}

/* ---------- platforms ---------- */

export function PlatformIcon({ id, size = 16, className = "", mono }: { id: string; size?: number; className?: string; mono?: boolean }) {
  const p = anyPlatformById(id);
  if (!p) return null;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-label={p.name} role="img" className={className}>
      <path d={p.icon} fill={mono || p.color === "#111111" || p.color === "#000000" ? "currentColor" : p.color} stroke={p.color === "#FFFC00" && !mono ? "#1e1b2e" : undefined} strokeWidth={p.color === "#FFFC00" ? 0.8 : undefined} />
    </svg>
  );
}

export function PlatformChip({ id, done }: { id: string; done?: boolean }) {
  const p = platformById(id);
  if (!p) return null;
  return (
    <span title={p.name + (done ? " — posted" : "")} className={`pill border border-line ${done ? "bg-ok-soft text-ok" : "bg-surface text-ink"}`}>
      <PlatformIcon id={id} size={13} />
      {p.name}
      {done && <Doodle name="tick" size={12} tone="none" />}
    </span>
  );
}

/* ---------- status ---------- */

const STATUS: Record<PostStatus, { label: string; cls: string; dot: string }> = {
  draft: { label: "Draft", cls: "bg-surface-2 text-muted", dot: "bg-muted" },
  pending_approval: { label: "Awaiting approval", cls: "bg-warn-soft text-warn", dot: "bg-warn" },
  changes_requested: { label: "Changes requested", cls: "bg-danger-soft text-danger", dot: "bg-danger" },
  approved: { label: "Approved", cls: "bg-lime text-lime-ink", dot: "bg-lime-ink" },
  published: { label: "Published", cls: "bg-accent text-accent-ink", dot: "bg-accent-ink" },
};

export function StatusPill({ status }: { status: PostStatus }) {
  const s = STATUS[status];
  return (
    <span className={`pill ${s.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

/* ---------- layout ---------- */

/** back: the parent page for sub-pages, shown as "← Back to …" above the title. */
export function PageHeader({ title, subtitle, action, doodle, back }: { title: string; subtitle?: string; action?: React.ReactNode; doodle?: DoodleName; back?: { href: string; label: string } }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 animate-rise">
      <div>
        {back && (
          <Link href={back.href} className="group mb-3 inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted transition hover:bg-accent-soft hover:text-accent">
            <span aria-hidden className="transition group-hover:-translate-x-0.5">←</span> Back to {back.label}
          </Link>
        )}
        <h1 className="flex items-center gap-3 text-3xl font-bold sm:text-4xl">
          {title}
          {doodle && <Doodle name={doodle} size={40} className="animate-float" />}
          <Sparkle className="h-5 w-5 animate-twinkle text-accent" />
        </h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm text-muted sm:text-base">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ title, children, doodle = "sprout" }: { title?: string; children: React.ReactNode; doodle?: DoodleName }) {
  return (
    <div className="card relative overflow-hidden px-6 py-12 text-center animate-pop">
      <Flower className="absolute -left-6 -top-6 h-24 w-24 text-lavender opacity-70 animate-spin-slow" />
      <Sparkle className="absolute right-8 top-6 h-6 w-6 text-lime animate-twinkle" />
      <div className="relative">
        <Doodle name={doodle} size={56} tone="lavender" className="mx-auto mb-3 animate-float" />
        {title && <div className="font-display text-lg font-bold">{title}</div>}
        <div className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</div>
      </div>
    </div>
  );
}

export const fmtDate = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "Not scheduled";

export const fmtSize = (n: number) =>
  n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
