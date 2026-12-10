import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMedia } from "@/lib/data";
import { geminiConfigured } from "@/lib/gemini";
import { PageHeader } from "@/components/ui";
import { Studio } from "@/components/studio/studio";

export const metadata = { title: "Studio · Tables" };

export default async function StudioPage() {
  const me = await requireCan((m) => can.createPost(m));
  const media = await listMedia();
  const videos = media.filter((m) => m.mimeType.startsWith("video/")).map((m) => ({ id: m.id, name: m.name, size: m.size }));
  return (
    <>
      <PageHeader title="Studio" doodle="clapper" subtitle="Cut a service into short clips with AI, or edit a video: trim, reshape for Reels and TikTok, captions, text, logo and music." />
      <Studio library={videos} aiEnabled={geminiConfigured()} canUpload={can.uploadMedia(me)} />
    </>
  );
}
