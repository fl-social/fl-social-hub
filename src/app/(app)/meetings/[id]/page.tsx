import { notFound } from "next/navigation";
import { requireCan } from "@/lib/session";
import { atLeast, can } from "@/lib/permissions";
import { getMeeting } from "@/lib/data";
import { speechConfigured } from "@/lib/speech";
import { speakersConfigured } from "@/lib/meetings/split";
import { PageHeader } from "@/components/ui";
import { MeetingView } from "@/components/meetings/meeting-view";
import { hms } from "@/lib/meetings/types";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const m = await getMeeting((await params).id);
  return { title: `${m?.title ?? "Meeting"} · Tables` };
}

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireCan((m) => can.plan(m));
  const meeting = await getMeeting((await params).id);
  if (!meeting) notFound();
  const when = new Date(meeting.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <PageHeader back={{ href: "/meetings", label: "Meetings" }} title={meeting.title} subtitle={`${when} · ${hms(meeting.duration)} recorded`} />
      <MeetingView key={meeting.updatedAt} meeting={meeting} speakersEnabled={speakersConfigured()} canEdit={can.plan(me)} canDelete={atLeast(me, "admin") || meeting.createdBy === me.id} aiEnabled={speechConfigured()} />
    </>
  );
}
