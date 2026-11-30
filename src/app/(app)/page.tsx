import Link from "next/link";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMembers, listPosts, recentActivity } from "@/lib/data";
import { Empty, PageHeader, PlatformChip, StatusPill, fmtDate } from "@/components/ui";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const me = await requireMember();
  const { denied } = await searchParams;
  const [posts, activity, members] = await Promise.all([listPosts(), recentActivity(12), listMembers()]);
  const names = new Map(members.map((m) => [m.id, m.name ?? m.email]));
  const now = new Date().toISOString();

  const upcoming = posts.filter((p) => p.status !== "published" && p.scheduledAt && p.scheduledAt >= now).slice(0, 6);
  const mine = posts.filter((p) => p.createdBy === me.id && (p.status === "draft" || p.status === "changes_requested"));
  const stats = [
    { label: "Scheduled ahead", value: upcoming.length, href: "/calendar" },
    { label: "Awaiting approval", value: posts.filter((p) => p.status === "pending_approval").length, href: "/approvals" },
    { label: "Ready to post", value: posts.filter((p) => p.status === "approved").length, href: "/checklist" },
    { label: "Published", value: posts.filter((p) => p.status === "published").length, href: "/calendar" },
  ];

  return (
    <>
      <PageHeader
        title={`Welcome${me.name && !me.name.includes("@") ? ", " + me.name.split(" ")[0] : ""}`}
        subtitle="Here's what's happening across First Love's channels."
        action={can.createPost(me) && <Link href="/posts/new" className="btn-primary">New post</Link>}
      />
      {denied && <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">You don&apos;t have access to that page.</p>}

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="card p-4 transition hover:border-accent/40">
            <div className="text-2xl font-semibold tabular-nums">{s.value}</div>
            <div className="text-sm text-muted">{s.label}</div>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold">Coming up</h2>
          {upcoming.length === 0 ? (
            <Empty>Nothing scheduled yet.</Empty>
          ) : (
            <ul className="card divide-y divide-line">
              {upcoming.map((p) => (
                <li key={p.id}>
                  <Link href={`/posts/${p.id}`} className="flex flex-col gap-2 p-4 hover:bg-surface-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{p.title}</div>
                      <div className="text-xs text-muted">{fmtDate(p.scheduledAt)}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill status={p.status} />
                      {p.targets.map((t) => <PlatformChip key={t.platform} id={t.platform} done={t.state === "posted"} />)}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {mine.length > 0 && (
            <>
              <h2 className="mb-3 mt-8 text-sm font-semibold">Your drafts</h2>
              <ul className="card divide-y divide-line">
                {mine.map((p) => (
                  <li key={p.id}>
                    <Link href={`/posts/${p.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-surface-2">
                      <span className="truncate">{p.title}</span>
                      <StatusPill status={p.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold">Recent activity</h2>
          {activity.length === 0 ? (
            <Empty>No activity yet.</Empty>
          ) : (
            <ul className="card divide-y divide-line text-sm">
              {activity.map((a) => (
                <li key={a.id} className="p-3">
                  <span className="font-medium">{names.get(a.actor) ?? a.actor}</span>{" "}
                  <span className="text-muted">{a.action}</span> {a.target && <span>{a.target}</span>}
                  <div className="text-xs text-muted">{fmtDate(a.at)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
