import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMedia } from "@/lib/data";
import { groupScope, newItemGroup } from "@/lib/groups";
import { geminiConfigured } from "@/lib/gemini";
import { PageHeader } from "@/components/ui";
import { Composer } from "@/components/composer";
import { postingHistory } from "@/lib/channel-sync";

export default async function NewPostPage({ searchParams }: { searchParams: Promise<{ date?: string; mode?: string; media?: string }> }) {
  const q = await searchParams;
  const date = q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : undefined;
  const me = await requireCan((m) => can.createPost(m));
  const [media, scope] = await Promise.all([listMedia(), groupScope(me)]);
  const attach = q.media && media.some((m) => m.id === q.media) ? [q.media] : undefined;
  return (
    <>
      <PageHeader back={{ href: "/calendar", label: "Calendar" }} title="New post" subtitle={date ? `For ${new Date(date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}. Write once, tailor per platform, then send for approval.` : "Write once, tailor per platform, then send for approval."} />
      <Composer media={media} canApprove={can.approve(me)} canUpload={can.uploadMedia(me)} groups={scope.groups.map((g) => ({ id: g.id, name: g.name, color: g.color }))} defaultGroupId={newItemGroup(scope)} zazaEnabled={geminiConfigured()} history={await postingHistory()} initialDate={date} initialMediaIds={attach} initialMode={q.mode === "schedule" ? "schedule" : date ? "draft" : undefined} />
    </>
  );
}
