import Link from "next/link";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listPosts } from "@/lib/data";
import { ROLES } from "@/lib/types";
import { signOutAction } from "../actions";
import { NavLink } from "@/components/nav-link";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMember();
  const posts = await listPosts();
  const pending = posts.filter((p) => p.status === "pending_approval").length;
  const manualQueue = posts.filter((p) => p.status === "approved").length;

  const nav = [
    { href: "/", label: "Dashboard", show: true },
    { href: "/calendar", label: "Calendar", show: true },
    { href: "/posts/new", label: "New post", show: can.createPost(me) },
    { href: "/approvals", label: "Approvals", show: can.approve(me), badge: pending },
    { href: "/checklist", label: "To post", show: can.approve(me), badge: manualQueue },
    { href: "/media", label: "Media", show: true },
    { href: "/team", label: "Team", show: true },
    { href: "/settings", label: "Settings", show: can.manageSettings(me) },
  ].filter((n) => n.show);

  return (
    <div className="min-h-dvh md:flex">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-3 px-4 py-4 md:block md:px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-accent-ink">♥</span>
            <span className="font-semibold">FL Social Hub</span>
          </Link>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible md:pb-0">
          {nav.map((n) => (
            <NavLink key={n.href} href={n.href} badge={n.badge}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden border-t border-line px-5 py-4 md:mt-auto md:block">
          <div className="truncate text-sm font-medium">{me.name ?? me.email}</div>
          <div className="truncate text-xs text-muted">{ROLES.find((r) => r.id === me.role)?.label} · {me.email}</div>
          <form action={signOutAction} className="mt-2">
            <button className="text-xs text-muted underline-offset-2 hover:underline">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
        {children}
        <form action={signOutAction} className="mt-10 text-center md:hidden">
          <span className="text-xs text-muted">{me.email} · </span>
          <button className="text-xs text-muted underline">Sign out</button>
        </form>
      </main>
    </div>
  );
}
