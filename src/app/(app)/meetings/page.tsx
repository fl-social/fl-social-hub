import Link from "next/link";
import { ClipboardList, Mic, MonitorUp, Upload } from "lucide-react";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMeetings } from "@/lib/data";
import { Empty, PageHeader } from "@/components/ui";
import { hms } from "@/lib/meetings/types";

export const metadata = { title: "Meetings · Tables" };

const KIND = { room: Mic, online: MonitorUp, upload: Upload } as const;

export default async function MeetingsPage() {
  await requireCan((m) => can.plan(m));
  const meetings = await listMeetings();
  return (
    <>
      <PageHeader title="Meetings" doodle="clapper" subtitle="Record a meeting in the room or on Google Meet or Zoom, and get a transcript and the minutes."
        action={<Link href="/meetings/new" className="btn-lime"><Mic className="h-4 w-4" /> Record a meeting</Link>} />
      {meetings.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {meetings.map((m) => {
            const Icon = KIND[m.kind];
            const open = m.minutes?.actions.filter((a) => !a.done).length ?? 0;
            return (
              <Link key={m.id} href={`/meetings/${m.id}`} className="card card-hover block p-5">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-lavender text-lavender-ink"><Icon className="h-5 w-5" /></span>
                  <div className="min-w-0">
                    <p className="truncate font-extrabold">{m.title}</p>
                    <p className="text-xs text-muted">{new Date(m.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {hms(m.duration)}</p>
                  </div>
                </div>
                {m.minutes?.summary && <p className="mt-3 line-clamp-3 text-sm text-muted">{m.minutes.summary}</p>}
                <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold">
                  {m.minutes ? <><ClipboardList className="h-3.5 w-3.5" /> {open ? `${open} action point${open > 1 ? "s" : ""} open` : "Minutes ready"}</> : m.status === "recording" ? "Recording or unfinished" : "No minutes yet"}
                </p>
              </Link>
            );
          })}
        </div>
      ) : (
        <Empty title="No meetings yet">Press <b>Record a meeting</b> at the start of your next meeting. Tables writes out what&apos;s said and turns it into minutes with decisions and action points.</Empty>
      )}
    </>
  );
}
