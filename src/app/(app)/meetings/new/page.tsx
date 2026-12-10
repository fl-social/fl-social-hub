import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { speechConfigured } from "@/lib/speech";
import { deepgramConfigured } from "@/lib/deepgram";
import { gladiaConfigured } from "@/lib/gladia";
import { PageHeader } from "@/components/ui";
import { MeetingRecorderPanel } from "@/components/meetings/meeting-recorder";

export const metadata = { title: "Record a meeting · Tables" };

export default async function NewMeetingPage() {
  await requireCan((m) => can.plan(m));
  return (
    <>
      <PageHeader back={{ href: "/meetings", label: "Meetings" }} title="Record a meeting" subtitle="Works best in Chrome on a laptop. Keep this tab open until you press Finish." />
      <MeetingRecorderPanel aiEnabled={speechConfigured()} speakersEnabled={gladiaConfigured() || deepgramConfigured()} />
    </>
  );
}
