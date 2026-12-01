import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMedia } from "@/lib/data";
import { groupScope, newItemGroup } from "@/lib/groups";
import { geminiConfigured } from "@/lib/gemini";
import { PageHeader } from "@/components/ui";
import { Composer } from "@/components/composer";

export default async function NewPostPage() {
  const me = await requireCan((m) => can.createPost(m));
  const [media, scope] = await Promise.all([listMedia(), groupScope(me)]);
  return (
    <>
      <PageHeader back={{ href: "/calendar", label: "Calendar" }} title="New post" subtitle="Write once, tailor per platform, then send for approval." />
      <Composer media={media} canApprove={can.approve(me)} canUpload={can.uploadMedia(me)} groups={scope.groups.map((g) => ({ id: g.id, name: g.name, color: g.color }))} defaultGroupId={newItemGroup(scope)} zazaEnabled={geminiConfigured()} />
    </>
  );
}
