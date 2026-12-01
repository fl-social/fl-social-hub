import { requireMember } from "@/lib/session";
import { atLeast } from "@/lib/permissions";
import { listGroups } from "@/lib/groups";
import { mailerSettings } from "@/lib/mailer";
import { prefFor } from "@/lib/notify";
import { NOTIFICATION_TYPES, ROLES } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import { NotificationPrefs } from "@/components/notification-prefs";
import { ProfileForm } from "@/components/profile-form";
import { listMembers } from "@/lib/data";
import { displayName } from "@/lib/member-name";

export default async function MySettingsPage() {
  const me = await requireMember();
  const [groups, mailer, members] = await Promise.all([listGroups(), mailerSettings(), listMembers()]);
  const teams = [...new Set(members.map((m) => m.team?.trim()).filter((t): t is string => !!t))].sort();
  // Prefill from the Google name the first time.
  const [gFirst, ...gRest] = (me.name && !me.name.includes("@") ? me.name : "").split(" ");
  const rows = NOTIFICATION_TYPES
    .filter((t) => t.for === "everyone" || (t.for === "approvers" && atLeast(me, "publisher")) || (t.for === "admins" && me.role === "admin"))
    .map((t) => ({ id: t.id, label: t.label, description: t.description, comingSoon: t.comingSoon, ...prefFor(me, t.id) }));
  const myGroups = me.groups?.length ? groups.filter((g) => me.groups!.includes(g.id)) : groups;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back={{ href: "/", label: "Home" }} title="My settings" doodle="gear" subtitle="Your profile, and how FL Social Hub keeps you in the loop." />
      <ProfileForm
        initial={{ firstName: me.firstName ?? gFirst, lastName: me.lastName ?? gRest.join(" "), nickname: me.nickname, team: me.team, photo: me.photo }}
        googleImage={me.image}
        email={me.email}
        teams={teams}
      />
      <section className="mb-8 grid gap-3 sm:grid-cols-3">
        <div className="glass rounded-3xl bg-lavender p-4 text-lavender-ink">
          <div className="text-xs font-semibold uppercase tracking-wide opacity-80">You</div>
          <div className="truncate font-display text-lg font-bold">{displayName(me)}</div>
          {me.team && <div className="truncate text-sm font-semibold opacity-90">{me.team} team</div>}
          <div className="truncate text-sm opacity-90">{me.email}</div>
        </div>
        <div className="glass rounded-3xl bg-lime p-4 text-lime-ink">
          <div className="text-xs font-semibold uppercase tracking-wide opacity-80">Role</div>
          <div className="font-display text-lg font-bold">{ROLES.find((r) => r.id === me.role)?.label}</div>
          <div className="text-sm opacity-90">{ROLES.find((r) => r.id === me.role)?.description}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Profile groups</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {myGroups.map((g) => <span key={g.id} className="pill border border-line bg-surface"><span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />{g.name}</span>)}
          </div>
        </div>
      </section>
      <h2 className="mb-3 text-xl font-extrabold">Notifications</h2>
      <NotificationPrefs rows={rows} emailReady={!!mailer.refreshToken} email={me.email} />
    </div>
  );
}
