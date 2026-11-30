import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMembers, listPlanItems, listPosts } from "@/lib/data";
import { listGroups } from "@/lib/groups";
import { PageHeader } from "@/components/ui";
import { GroupsManager } from "@/components/groups-manager";

export default async function GroupsPage() {
  await requireCan((m) => can.manageSettings(m));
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
        title="Profile groups"
        doodle="team"
        subtitle="Each group is a ministry or brand with its own channels, such as Meeting God or First Love Conversations. Switch between them from the sidebar."
      />
      <GroupsManager groups={groups} stats={stats} />
    </>
  );
}
