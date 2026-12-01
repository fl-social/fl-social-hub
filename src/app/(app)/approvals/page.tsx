import { displayName } from "@/lib/member-name";
import Link from "next/link";
import { groupScope } from "@/lib/groups";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMembers, listPostsByStatus } from "@/lib/data";
import { Empty, PageHeader, PlatformChip, fmtDate } from "@/components/ui";

export default async function ApprovalsPage() {
  const me = await requireCan((m) => can.approve(m));
  const scope = await groupScope(me);
  const [allPosts, members] = await Promise.all([listPostsByStatus("pending_approval"), listMembers()]);
  const posts = allPosts.filter(scope.inScope);
  const names = new Map(members.map((m) => [m.id, displayName(m)]));
  const pending = posts.filter((p) => p.status === "pending_approval");

  return (
    <>
      <PageHeader title="Approvals" doodle="check" subtitle="Posts waiting for a publisher to review." />
      {pending.length === 0 ? (
        <Empty title="All caught up!" doodle="party">Nothing is waiting for approval.</Empty>
      ) : (
        <ul className="stagger space-y-3">
          {pending.map((p) => (
            <li key={p.id}>
              <Link href={`/posts/${p.id}`} className="card card-hover block p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{p.title}</span>
                  <span className="text-xs text-muted">{fmtDate(p.scheduledAt)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-muted">{p.caption}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted">by {names.get(p.createdBy) ?? p.createdBy} ·</span>
                  {p.targets.map((t) => <PlatformChip key={t.platform} id={t.platform} />)}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
