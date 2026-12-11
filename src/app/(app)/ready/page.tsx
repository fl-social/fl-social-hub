import { autoPlatforms } from "@/lib/publisher";
import Link from "next/link";
import { groupScope } from "@/lib/groups";
import { ArrowUpRight } from "lucide-react";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listPostsByStatus } from "@/lib/data";
import { platformById } from "@/lib/platforms";
import { Empty, PageHeader, PlatformIcon, fmtDate } from "@/components/ui";

export default async function ReadyPage() {
  const me = await requireCan((m) => can.approve(m));
  const scope = await groupScope(me);
  const posts = (await listPostsByStatus("approved")).filter((p) => scope.inScope(p));
  const autoByGroup = new Map<string, Set<string>>();
  for (const p of posts) if (!autoByGroup.has(p.groupId ?? "")) autoByGroup.set(p.groupId ?? "", await autoPlatforms(p.groupId));
  const rows = posts.flatMap((p) =>
    p.targets
      .filter((t) => platformById(t.platform) && t.state !== "posted" && (!autoByGroup.get(p.groupId ?? "")!.has(t.platform) || t.state === "failed") && can.publishTo(me, t.platform))
      .map((t) => ({ post: p, target: t, platform: platformById(t.platform)! })),
  );
  const now = new Date().toISOString();

  return (
    <>
      <PageHeader
        title="Ready to post"
        doodle="rocket"
        subtitle="Approved posts waiting to go out. Until automatic publishing is switched on, post these and tick them off."
      />
      {rows.length === 0 ? (
        <Empty title="All caught up!" doodle="party">Nothing is waiting to be posted.</Empty>
      ) : (
        <ul className="stagger space-y-3">
          {rows.map(({ post, target, platform: p }) => {
            const overdue = post.scheduledAt && post.scheduledAt < now;
            return (
              <li key={post.id + target.platform}>
                <Link href={`/posts/${post.id}`} className="card card-hover group flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-surface-2 transition group-hover:rotate-6">
                      <PlatformIcon id={p.id} size={20} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{post.title}</div>
                      <div className="text-xs text-muted">
                        {p.name}
                        {target.state === "failed" && <span className="ml-1.5 font-semibold text-danger">· Couldn&apos;t publish</span>}
                        {target.state === "sending" && <span className="ml-1.5 font-semibold">· Sending…</span>}
                      </div>
                    </div>
                  </div>
                  <span className="flex items-center gap-2">
                    <span className={`pill ${overdue ? "bg-danger-soft text-danger" : "bg-surface-2 text-muted"}`}>
                      {overdue ? "Due " : ""}{fmtDate(post.scheduledAt)}
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-muted transition group-hover:rotate-45 group-hover:text-accent" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
