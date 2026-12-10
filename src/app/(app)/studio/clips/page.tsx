import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { speechConfigured } from "@/lib/speech";
import { PageHeader } from "@/components/ui";
import { StudioTabs } from "@/components/studio/studio-tabs";
import { ClipCutter } from "@/components/studio/clip-finder";
import { pickerConfig, studioLibrary } from "@/lib/studio/server";

export const metadata = { title: "AI clip cutter · Tables" };

export default async function ClipsPage() {
  const me = await requireCan((m) => can.createPost(m));
  return (
    <>
      <PageHeader back={{ href: "/studio", label: "Studio" }} title="AI clip cutter" doodle="clapper" subtitle="Turn a full service or sermon into short clips for Reels, TikTok and Shorts." />
      <StudioTabs />
      <ClipCutter library={(await studioLibrary()).filter((m) => m.mimeType.startsWith("video/"))} picker={pickerConfig()} aiEnabled={speechConfigured()} canUpload={can.uploadMedia(me)} />
    </>
  );
}
