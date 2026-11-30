import { platformById } from "@/lib/platforms";
import type { PostStatus } from "@/lib/types";

export function PlatformChip({ id, done }: { id: string; done?: boolean }) {
  const p = platformById(id);
  if (!p) return null;
  return (
    <span
      title={p.name + (done ? " — posted" : "")}
      className={`pill border border-line ${done ? "bg-ok-soft text-ok" : "bg-surface-2 text-ink"}`}
    >
      <span className="h-2 w-2 rounded-full" style={{ background: p.color, outline: "1px solid rgb(0 0 0 / .1)" }} />
      {p.name}
      {done && "✓"}
    </span>
  );
}

const STATUS: Record<PostStatus, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-surface-2 text-muted" },
  pending_approval: { label: "Awaiting approval", cls: "bg-warn-soft text-warn" },
  changes_requested: { label: "Changes requested", cls: "bg-accent-soft text-accent" },
  approved: { label: "Approved", cls: "bg-ok-soft text-ok" },
  published: { label: "Published", cls: "bg-ok text-white" },
};

export function StatusPill({ status }: { status: PostStatus }) {
  const s = STATUS[status];
  return <span className={`pill ${s.cls}`}>{s.label}</span>;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="card px-6 py-10 text-center text-sm text-muted">{children}</div>;
}

export const fmtDate = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "Not scheduled";

export const fmtSize = (n: number) =>
  n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
