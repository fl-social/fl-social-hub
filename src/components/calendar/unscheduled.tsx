import Link from "next/link";
import { Doodle } from "@/components/doodles";
import type { Post } from "@/lib/types";
import { KINDS, postKind } from "./shared";

/** Posts with no date yet, under the calendar. */
export function UnscheduledList({ posts }: { posts: Post[] }) {
  if (!posts.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-extrabold">Not scheduled yet</h2>
      <ul className="space-y-2">
        {posts.map((p) => (
          <li key={p.id}>
            <Link href={`/posts/${p.id}`} className={`flex items-center justify-between gap-3 rounded-2xl p-3 text-sm transition hover:-translate-y-0.5 ${KINDS[postKind(p)].cls}`}>
              <span className="truncate font-semibold"><Doodle name={KINDS[postKind(p)].icon} size={15} tone="none" className="mr-1" /> {p.title}</span>
              <span className="text-xs">{KINDS[postKind(p)].label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
