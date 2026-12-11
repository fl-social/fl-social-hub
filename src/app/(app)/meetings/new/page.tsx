import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { speechConfigured } from "@/lib/speech";
import { speakersConfigured } from "@/lib/meetings/split";
import { PageHeader } from "@/components/ui";
import { groupScope, newItemGroup } from "@/lib/groups";
import { MeetingRecorderPanel } from "@/components/meetings/meeting-recorder";

export const metadata = { title: "Record a meeting · Tables" };

export default async function NewMeetingPage() {
  const me = await requireCan((m) => can.plan(m));
  const scope = await groupScope(me);
  return (
    <>
      <PageHeader back={{ href: "/meetings", label: "Meetings" }} title="Record a meeting" subtitle="Works best in Chrome on a laptop. Keep this tab open until you press Finish." />
      <MeetingRecorderPanel aiEnabled={speechConfigured()} speakersEnabled={speakersConfigured()}
        groups={scope.groups.map((g) => ({ id: g.id, name: g.name }))} defaultGroup={newItemGroup(scope)} />
    </>
  );
}
