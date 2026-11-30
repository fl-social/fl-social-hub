import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMedia } from "@/lib/data";
import { PageHeader } from "@/components/ui";
import { Composer } from "@/components/composer";

export default async function NewPostPage() {
  const me = await requireCan((m) => can.createPost(m));
  const media = await listMedia();
  return (
    <>
      <PageHeader title="New post" subtitle="Write once, tailor per platform, then send for approval." />
      <Composer media={media} canApprove={can.approve(me)} canUpload={can.uploadMedia(me)} />
    </>
  );
}
