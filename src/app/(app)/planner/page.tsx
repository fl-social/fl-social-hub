import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listCampaigns, listMembers, listPlanItems } from "@/lib/data";
import { PageHeader } from "@/components/ui";
import { Planner } from "@/components/planner/planner";
import { aiConfigured } from "@/lib/ai";
import { groupScope, newItemGroup } from "@/lib/groups";

export default async function PlannerPage({ searchParams }: { searchParams: Promise<{ campaign?: string; new?: string; date?: string }> }) {
  const q = await searchParams;
  const me = await requireMember();
  const [allItems, allCampaigns, members, scope] = await Promise.all([listPlanItems(), listCampaigns(), listMembers(), groupScope(me)]);
  const items = allItems.filter(scope.inScope);
  const campaigns = allCampaigns.filter(scope.inScope);
  return (
    <>
      <PageHeader
        title="Planner"
        doodle="compass"
        subtitle="Campaigns and content plans for every event. Plan in meetings, assign owners, and turn plans into draft posts."
      />
      <Planner
        items={items}
        campaigns={campaigns}
        members={members}
        canPlan={can.plan(me)}
        canDeleteCampaign={can.deleteCampaign(me)}
        aiEnabled={aiConfigured()}
        initialCampaign={q.campaign}
        newOnDate={q.new === "1" && q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : undefined}
        groups={scope.groups.map((g) => ({ id: g.id, name: g.name, color: g.color }))}
        defaultGroupId={newItemGroup(scope)}
      />
    </>
  );
}
