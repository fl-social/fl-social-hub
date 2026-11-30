import Link from "next/link";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listPosts } from "@/lib/data";
import { platformById } from "@/lib/platforms";
import { Empty, PageHeader, fmtDate } from "@/components/ui";

export default async function ChecklistPage() {
  const me = await requireCan((m) => can.approve(m));
  const posts = (await listPosts()).filter((p) => p.status === "approved");
  const rows = posts.flatMap((p) =>
    p.targets.filter((t) => t.state !== "posted" && can.publishTo(me, t.platform)).map((t) => ({ post: p, target: t })),
  );
  const now = new Date().toISOString();

  return (
    <>
      <PageHeader
        title="To post"
        subtitle="Approved posts waiting to go out. Until platforms are connected for automatic publishing, post these by hand and mark them done."
      />
      {rows.length === 0 ? (
        <Empty>Nothing waiting to be posted.</Empty>
      ) : (
        <ul className="card divide-y divide-line">
          {rows.map(({ post, target }) => {
            const p = platformById(target.platform)!;
            const overdue = post.scheduledAt && post.scheduledAt < now;
            return (
              <li key={post.id + target.platform}>
                <Link href={`/posts/${post.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-surface-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color, outline: "1px solid rgb(0 0 0 / .15)" }} />
                    <span className="w-28 shrink-0 text-sm text-muted">{p.name}</span>
                    <span className="truncate text-sm font-medium">{post.title}</span>
                  </div>
                  <span className={`text-xs ${overdue ? "font-semibold text-accent" : "text-muted"}`}>
                    {overdue ? "Due " : ""}{fmtDate(post.scheduledAt)}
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
