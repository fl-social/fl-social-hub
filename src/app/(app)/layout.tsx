import Link from "next/link";
import { MemberAvatar } from "@/components/member-avatar";
import { TablesMark, TablesWord } from "@/components/brand";
import { displayName } from "@/lib/member-name";
import { Plus, LogOut } from "lucide-react";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listPostsByStatus } from "@/lib/data";
import { ROLES } from "@/lib/types";
import { signOutAction } from "../actions";
import { NavLink, type NavIcon } from "@/components/nav-link";
import { GroupSwitcher } from "@/components/group-switcher";
import { SidebarFrame } from "@/components/sidebar-frame";
import { BottomNav } from "@/components/bottom-nav";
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
    { href: "/meetings", label: "Meetings", icon: "meetings", show: can.plan(me) },
    { href: "/inbox", label: "Inbox", icon: "inbox", show: true },
    { href: "/approvals", label: "Approvals", icon: "approvals", show: can.approve(me), badge: pending },
    { href: "/ready", label: "Ready to post", icon: "publish", show: can.approve(me), badge: ready },
    { href: "/analytics", label: "Analytics", icon: "analytics", show: true },
    { href: "/media", label: "Media", icon: "media", show: true },
    { href: "/studio", label: "Studio", icon: "studio", show: can.createPost(me) },
    { href: "/templates", label: "Templates", icon: "templates", show: can.createPost(me) },
    { href: "/team", label: "Team", icon: "team", show: true },
    { href: "/settings", label: "Settings", icon: "settings", show: can.manageSettings(me) },
  ];
  const items = nav.filter((n) => n.show);

  const tabHrefs = new Set(["/", "/calendar", "/inbox", ...(can.createPost(me) ? [] : ["/planner"])]);
  const more = items.filter((n) => !tabHrefs.has(n.href)).map(({ href, label, icon, badge }) => ({ href, label, icon, badge }));

  return (
    <AssistantNameProvider name={aiName}>
    <a href="#main" className="skip-link">Skip to content</a>
    <div className="min-h-dvh md:flex">
      <SidebarFrame initialCollapsed={sidebarCollapsed}>
        <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 md:px-5 md:pt-6 md:pb-5 short:pt-4 short:pb-3 md:group-data-[collapsed=true]/sb:justify-center md:group-data-[collapsed=true]/sb:px-3">
          <Link href="/" aria-label="Tables home" className="group flex items-center gap-2.5">
            <TablesMark className="h-9 w-9 shrink-0 transition group-hover:-rotate-6 md:h-10 md:w-10" />
            <TablesWord className="text-xl md:group-data-[collapsed=true]/sb:hidden" />
          </Link>
          <span className="flex items-center gap-1 md:group-data-[collapsed=true]/sb:hidden">
            <NotificationBell items={notifications} />
            <Link href="/me" className="md:hidden" aria-label="My profile & settings" title={`${me.email} · My settings`}><MemberAvatar member={me} size={36} /></Link>
          </span>
        </div>

        {/* On phones the group switcher lives in the More sheet of the tab bar. */}
        <div className="hidden shrink-0 px-4 pb-3 md:block md:group-data-[collapsed=true]/sb:px-3">{switcher}</div>

        {can.createPost(me) && (
          <div className="hidden shrink-0 px-4 pb-4 md:block short:pb-2 md:group-data-[collapsed=true]/sb:px-3">
            <Link href="/posts/new" title="New post" aria-label="New post" className="btn-lime w-full md:group-data-[collapsed=true]/sb:px-0">
              <Plus className="h-4 w-4 shrink-0" strokeWidth={3} /> <span className="md:group-data-[collapsed=true]/sb:hidden">New post</span>
            </Link>
          </div>
        )}

        {/* Desktop: the list scrolls on its own above the fixed profile card, so nothing hides behind it. */}
        <nav aria-label="Main" className="hidden gap-1 px-3 pb-2 [scrollbar-width:thin] md:flex md:min-h-0 md:flex-1 md:flex-col md:overflow-y-auto short:gap-0.5">
          {items.map((n) => (
            <NavLink key={n.href} href={n.href} icon={n.icon} badge={n.badge}>{n.label}</NavLink>
          ))}
        </nav>

        <div className="relative mx-4 mt-2 mb-4 hidden shrink-0 overflow-hidden rounded-3xl bg-lavender p-3 text-lavender-ink glass md:block short:mb-3 md:group-data-[collapsed=true]/sb:mx-3 md:group-data-[collapsed=true]/sb:p-2">
          <div className="flex items-center gap-3 md:group-data-[collapsed=true]/sb:flex-col md:group-data-[collapsed=true]/sb:gap-2">
            <Link href="/me" aria-label={`${displayName(me)}: my profile & settings`} title="My profile & settings" className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl md:group-data-[collapsed=true]/sb:flex-none">
              <MemberAvatar member={me} size={36} />
              <span className="min-w-0 md:group-data-[collapsed=true]/sb:hidden">
                <span className="block truncate text-sm font-semibold">{displayName(me)}</span>
                <span className="block truncate text-xs opacity-80">{ROLES.find((r) => r.id === me.role)?.label}{me.team ? ` · ${me.team}` : ""}</span>
              </span>
            </Link>
            <form action={signOutAction}>
              <button title="Sign out" aria-label="Sign out" className="grid h-9 w-9 place-items-center rounded-full opacity-80 transition hover:bg-surface/60 hover:opacity-100 pointer-coarse:h-10 pointer-coarse:w-10">
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </SidebarFrame>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-4 pt-6 pb-[calc(10.5rem+env(safe-area-inset-bottom))] outline-none md:px-10 md:pt-10 md:pb-28">
        {children}
      </main>

      <BottomNav
        more={more}
        canPost={can.createPost(me)}
        switcher={switcher}
        profile={
          <Link href="/me" className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
            <MemberAvatar member={me} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{displayName(me)}</span>
              <span className="block truncate text-xs text-muted">My profile &amp; settings</span>
            </span>
          </Link>
        }
        signOut={
          <form action={signOutAction} className="flex items-center justify-between gap-3 px-1">
            <span className="min-w-0 truncate text-xs text-muted">{me.email}</span>
            <button className="btn-ghost shrink-0 py-2 text-xs"><LogOut className="h-3.5 w-3.5" /> Sign out</button>
          </form>
        }
      />
      <ZazaFloating enabled={geminiConfigured()} />
    </div>
    </AssistantNameProvider>
  );
}
