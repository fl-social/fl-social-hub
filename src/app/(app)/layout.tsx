import Link from "next/link";
import { MemberAvatar } from "@/components/member-avatar";
import { displayName } from "@/lib/member-name";
import { Plus, LogOut } from "lucide-react";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listPostsByStatus } from "@/lib/data";
import { ROLES } from "@/lib/types";
import { signOutAction } from "../actions";
import { NavLink, type NavIcon } from "@/components/nav-link";
import { Sparkle } from "@/components/ui";
import { GroupSwitcher } from "@/components/group-switcher";
import { SidebarFrame } from "@/components/sidebar-frame";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";
import { cookies } from "next/headers";
import { after } from "next/server";
import { publishDueSoon } from "@/lib/publisher";
import { syncInboxSoon } from "@/lib/inbox-sync";
import { syncChannelsSoon } from "@/lib/channel-sync";
import { flushUsage } from "@/lib/db";
import { ZazaFloating } from "@/components/zaza-floating";
import { geminiConfigured } from "@/lib/gemini";
import { groupScope } from "@/lib/groups";
import { notificationsFor } from "@/lib/notify";
import { NotificationBell } from "@/components/notification-bell";
import { AssistantNameProvider } from "@/components/assistant-name";
import { assistantName } from "@/lib/assistant";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMember();
  // Scheduled posts go out when their time comes; page visits are the free "clock" on Vercel Hobby.
  after(publishDueSoon);
  after(syncInboxSoon);
  after(syncChannelsSoon);
  after(flushUsage);
  const scope = await groupScope(me);
  const sidebarCollapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "1";
  // Only the posts the sidebar counts need (not every post ever made).
  const [allPosts, notifications, aiName] = await Promise.all([listPostsByStatus("pending_approval", "approved"), notificationsFor(me.id, 20), assistantName()]);
  const posts = allPosts.filter(scope.inScope);
  const switcher = (
    <GroupSwitcher
      groups={scope.groups.map((g) => ({ id: g.id, name: g.name, color: g.color }))}
      active={scope.active}
      canManage={can.manageSettings(me)}
    />
  );
  const pending = posts.filter((p) => p.status === "pending_approval").length;
  const ready = posts.filter((p) => p.status === "approved").length;

  const nav: { href: string; label: string; icon: NavIcon; show: boolean; badge?: number }[] = [
    { href: "/", label: "Home", icon: "dashboard", show: true },
    { href: "/zaza", label: aiName, icon: "zaza", show: true },
    { href: "/calendar", label: "Calendar", icon: "calendar", show: true },
    { href: "/planner", label: "Planner", icon: "planner", show: true },
    { href: "/inbox", label: "Inbox", icon: "inbox", show: true },
    { href: "/approvals", label: "Approvals", icon: "approvals", show: can.approve(me), badge: pending },
    { href: "/checklist", label: "Ready to post", icon: "publish", show: can.approve(me), badge: ready },
    { href: "/analytics", label: "Analytics", icon: "analytics", show: true },
    { href: "/media", label: "Media", icon: "media", show: true },
    { href: "/team", label: "Team", icon: "team", show: true },
    { href: "/settings", label: "Settings", icon: "settings", show: can.manageSettings(me) },
  ];
  const items = nav.filter((n) => n.show);

  return (
    <AssistantNameProvider name={aiName}>
    <div className="min-h-dvh md:flex">
      <SidebarFrame initialCollapsed={sidebarCollapsed}>
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 md:px-5 md:pt-6 md:pb-5 md:group-data-[collapsed=true]/sb:justify-center md:group-data-[collapsed=true]/sb:px-3">
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-lime p-1 transition group-hover:rotate-12">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-mark-bold.png" alt="" className="h-full w-full" />
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight md:group-data-[collapsed=true]/sb:hidden">FL Social Hub</span>
          </Link>
          <span className="flex items-center gap-1 md:group-data-[collapsed=true]/sb:hidden">
            <NotificationBell items={notifications} />
            <Link href="/me" className="md:hidden" title={`${me.email} · My settings`}><MemberAvatar member={me} size={36} /></Link>
          </span>
        </div>

        <div className="px-4 pb-3 md:group-data-[collapsed=true]/sb:px-3">{switcher}</div>

        {can.createPost(me) && (
          <div className="hidden px-4 pb-4 md:block md:group-data-[collapsed=true]/sb:px-3">
            <Link href="/posts/new" title="New post" className="btn-lime w-full md:group-data-[collapsed=true]/sb:px-0">
              <Plus className="h-4 w-4 shrink-0" strokeWidth={3} /> <span className="md:group-data-[collapsed=true]/sb:hidden">New post</span>
            </Link>
          </div>
        )}

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 [scrollbar-width:none] md:min-h-0 md:flex-1 md:flex-col md:overflow-x-visible md:overflow-y-auto md:pb-2">
          {items.map((n) => (
            <NavLink key={n.href} href={n.href} icon={n.icon} badge={n.badge}>{n.label}</NavLink>
          ))}
        </nav>

        <div className="relative mx-4 mt-2 mb-4 hidden shrink-0 overflow-hidden rounded-3xl bg-lavender p-4 text-lavender-ink glass md:block md:group-data-[collapsed=true]/sb:mx-3 md:group-data-[collapsed=true]/sb:p-2">
          <Sparkle className="absolute right-3 top-3 h-4 w-4 animate-twinkle text-accent md:group-data-[collapsed=true]/sb:hidden" />
          <div className="flex items-center gap-3 md:group-data-[collapsed=true]/sb:justify-center" title={displayName(me)}>
            <MemberAvatar member={me} size={40} />
            <div className="min-w-0 md:group-data-[collapsed=true]/sb:hidden">
              <div className="truncate text-sm font-semibold">{displayName(me)}</div>
              <div className="truncate text-xs opacity-80">{ROLES.find((r) => r.id === me.role)?.label}{me.team ? ` · ${me.team}` : ""}</div>
            </div>
          </div>
          <Link href="/me" className="mt-3 block text-xs font-semibold opacity-80 hover:opacity-100 md:group-data-[collapsed=true]/sb:hidden">My profile &amp; settings</Link>
          <form action={signOutAction} className="mt-1.5">
            <button title="Sign out" className="inline-flex items-center gap-1.5 text-xs font-semibold opacity-80 hover:opacity-100 md:group-data-[collapsed=true]/sb:mx-auto md:group-data-[collapsed=true]/sb:flex">
              <LogOut className="h-3.5 w-3.5" /> <span className="md:group-data-[collapsed=true]/sb:hidden">Sign out</span>
            </button>
          </form>
        </div>
      </SidebarFrame>

      <main className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-4 pt-6 pb-28 md:px-10 md:pt-10 md:pb-28">
        {children}
        <form action={signOutAction} className="mt-12 text-center md:hidden">
          <span className="text-xs text-muted">{me.email} · </span>
          <button className="text-xs font-semibold text-accent">Sign out</button>
        </form>
      </main>

      {can.createPost(me) && (
        <Link
          href="/posts/new"
          aria-label="New post"
          className="fixed right-5 bottom-6 z-40 grid h-14 w-14 place-items-center rounded-full bg-lime text-lime-ink shadow-soft transition active:scale-90 animate-pop md:hidden"
        >
          <Plus className="h-6 w-6" strokeWidth={3} />
        </Link>
      )}
      <ZazaFloating enabled={geminiConfigured()} />
    </div>
    </AssistantNameProvider>
  );
}
