import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMembers, listPlanItems, listPosts } from "@/lib/data";
import { listGroups } from "@/lib/groups";
import { PageHeader } from "@/components/ui";
import { GroupsManager } from "@/components/groups-manager";
import { listConnections, strip } from "@/lib/connections";
import { getSetting } from "@/lib/data";
import { metaConfigured, type MetaAccount } from "@/lib/meta";
import { igLoginConfigured } from "@/lib/instagram-login";
import { tiktokConfigured } from "@/lib/tiktok";
import { youtubeConfigured } from "@/lib/youtube";
import { pinterestConfigured } from "@/lib/pinterest";

export default async function GroupsPage({ searchParams }: { searchParams: Promise<{ pick?: string; group?: string; meta?: string; ig?: string; tt?: string; yt?: string; pin?: string }> }) {
  const me = await requireCan((m) => can.manageSettings(m));
  const q = await searchParams;
  const pending = q.pick === "meta" ? await getSetting<{ group: string; accounts: MetaAccount[]; expires: number }>(`meta-pending-${me.id}`) : null;
  const pick = pending && pending.expires > Date.now()
    ? { group: pending.group, accounts: pending.accounts.map((a) => { const o: Partial<MetaAccount> = { ...a }; delete o.token; return o as Omit<MetaAccount, "token">; }) }
    : undefined;
  const connections = (await listConnections()).map(strip);
  const [groups, posts, plans, members] = await Promise.all([listGroups(), listPosts(), listPlanItems(), listMembers()]);
  const fallback = groups.find((g) => g.isDefault)!.id;
  const known = new Set(groups.map((g) => g.id));
  const of = (x: { groupId?: string }) => (x.groupId && known.has(x.groupId) ? x.groupId : fallback);
  const stats = Object.fromEntries(groups.map((g) => [g.id, {
    posts: posts.filter((p) => of(p) === g.id).length,
    plans: plans.filter((p) => of(p) === g.id).length,
    members: members.filter((m) => !m.groups?.length || m.groups.includes(g.id)).length,
  }]));

  return (
    <>
      <PageHeader
        back={{ href: "/settings", label: "Settings" }}
        title="Profile groups"
        doodle="team"
        subtitle="Each group is a ministry or brand with its own channels, such as Meeting God or First Love Conversations. Switch between them from the sidebar."
      />
      {q.meta && <p role="alert" className="mb-4 rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">Facebook: {q.meta}</p>}
      {q.pin && (
        <p role={q.pin === "connected" ? "status" : "alert"} className={`mb-4 rounded-2xl px-4 py-2.5 text-sm ${q.pin === "connected" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
          {q.pin === "connected" ? "Pinterest connected." : `Pinterest: ${q.pin}`}
        </p>
      )}
      {q.yt && (
        <p role={q.yt === "connected" ? "status" : "alert"} className={`mb-4 rounded-2xl px-4 py-2.5 text-sm ${q.yt === "connected" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
          {q.yt === "connected" ? "YouTube connected. Its videos, numbers and comments appear in a few minutes." : `YouTube: ${q.yt}`}
        </p>
      )}
      {q.tt && (
        <p role={q.tt === "connected" ? "status" : "alert"} className={`mb-4 rounded-2xl px-4 py-2.5 text-sm ${q.tt === "connected" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
          {q.tt === "connected" ? "TikTok connected. Its videos and numbers appear in a few minutes." : `TikTok: ${q.tt}`}
        </p>
      )}
      {q.ig && (
        <p role={q.ig === "connected" ? "status" : "alert"} className={`mb-4 rounded-2xl px-4 py-2.5 text-sm ${q.ig === "connected" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
          {q.ig === "connected" ? "Instagram connected." : `Instagram: ${q.ig}`}
        </p>
      )}
      <GroupsManager groups={groups} stats={stats} connections={connections} metaReady={metaConfigured()} igReady={igLoginConfigured()} ttReady={tiktokConfigured()} ytReady={youtubeConfigured()} pinReady={pinterestConfigured()} metaPick={pick} />
    </>
  );
}
