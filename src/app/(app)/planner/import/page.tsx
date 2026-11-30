import Link from "next/link";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listCampaigns, listMembers } from "@/lib/data";
import { aiConfigured } from "@/lib/ai";
import { PageHeader } from "@/components/ui";
import { MinutesImport } from "@/components/planner/minutes-import";

export default async function MinutesImportPage() {
  await requireCan((m) => can.plan(m));
  const [campaigns, members] = await Promise.all([listCampaigns(), listMembers()]);
  return (
    <>
      <PageHeader
        title="Plan from minutes"
        doodle="memo"
        subtitle="Upload or paste meeting minutes. The planner suggests dated content placeholders for you to review before anything is added."
        action={<Link href="/planner" className="btn-ghost">← Back to planner</Link>}
      />
      <MinutesImport campaigns={campaigns} members={members} aiEnabled={aiConfigured()} />
    </>
  );
}
