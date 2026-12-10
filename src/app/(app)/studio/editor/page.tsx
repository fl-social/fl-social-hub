import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { speechConfigured } from "@/lib/speech";
import { PageHeader } from "@/components/ui";
import { StudioTabs } from "@/components/studio/studio-tabs";
import { VideoEditor } from "@/components/studio/video-editor";
import { pickerConfig, studioLibrary } from "@/lib/studio/server";

export const metadata = { title: "Video editor · Tables" };

export default async function EditorPage() {
  const me = await requireCan((m) => can.createPost(m));
  return (
    <>
      <PageHeader back={{ href: "/studio", label: "Studio" }} title="Video editor" doodle="clapper" subtitle="Videos and photos in order, trims and splits, text, captions, logo and music." />
      <StudioTabs />
      <VideoEditor library={await studioLibrary()} picker={pickerConfig()} aiEnabled={speechConfigured()} canUpload={can.uploadMedia(me)} />
    </>
  );
}
