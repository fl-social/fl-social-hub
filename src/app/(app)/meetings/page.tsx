import Link from "next/link";
import { AudioLines, ClipboardList, Mic, MonitorUp, Search, Upload } from "lucide-react";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getMeeting, listMeetingSummaries } from "@/lib/data";
import { Empty, PageHeader } from "@/components/ui";
import { hms } from "@/lib/meetings/types";
import { visibleMeetings } from "@/lib/meetings/access";

export const metadata = { title: "Meetings · Tables" };

const KIND = { room: Mic, online: MonitorUp, upload: Upload } as const;

const monthKey = (iso: string) => iso.slice(0, 7);
const monthLabel = (key: string) => new Date(`${key}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ q?: string; month?: string; kind?: string }> }) {
  const me = await requireCan((m) => can.plan(m));
  const { q = "", month = "", kind = "" } = await searchParams;
  // The list reads meetings without their transcripts (they can be long); a search reads the transcripts too.
  const all = await visibleMeetings(me, await listMeetingSummaries());
  const months = [...new Set(all.map((m) => monthKey(m.date)))];
  const words = q.trim().toLowerCase();
  const candidates = all.filter((m) => (!month || monthKey(m.date) === month) && (!kind || m.kind === kind));
  // What matched in what was said, to show under the meeting.
  const said = new Map<string, string>();
  if (words) {
    const full = await Promise.all(candidates.map((m) => getMeeting(m.id).catch(() => null)));
    for (const f of full) {
      const line = f?.transcript.find((l) => l.text.toLowerCase().includes(words));
      if (f && line) said.set(f.id, `${hms(line.start)} · “${line.text.length > 140 ? `${line.text.slice(0, 140)}…` : line.text}”`);
    }
  }
  const meetings = candidates.filter((m) => {
    if (!words) return true;
    const mins = m.minutes;
    const inText = [m.title, mins?.summary, ...(mins?.attendees ?? []), ...(mins?.decisions ?? []), ...(mins?.actions.map((a) => `${a.task} ${a.owner}`) ?? []), ...(mins?.discussion.map((d) => `${d.topic} ${d.notes}`) ?? []), ...Object.values(m.speakers ?? {})]
      .some((t) => t?.toLowerCase().includes(words));
    return inText || said.has(m.id);
  });
  const filtering = !!(words || month || kind);
  return (
    <>
      <PageHeader title="Meetings" doodle="clapper" subtitle="Record a meeting in the room or on Google Meet or Zoom, and get a transcript and the minutes."
        action={<Link href="/meetings/new" className="btn-lime"><Mic className="h-4 w-4" /> Record a meeting</Link>} />
      {all.length > 0 && (
        <form className="mb-4 flex flex-wrap items-center gap-2" action="/meetings">
          <label className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input name="q" defaultValue={q} className="input pl-9 text-sm" placeholder="Search names, minutes or what was said" />
          </label>
          <select name="month" defaultValue={month} className="input w-auto text-sm">
            <option value="">Any month</option>
            {months.map((k) => <option key={k} value={k}>{monthLabel(k)}</option>)}
          </select>
          <select name="kind" defaultValue={kind} className="input w-auto text-sm">
            <option value="">All kinds</option>
            <option value="room">In the room</option>
            <option value="online">Meet or Zoom</option>
            <option value="upload">Uploaded</option>
          </select>
          <button className="btn-ghost text-sm">Search</button>
          {filtering && <Link href="/meetings" className="text-sm font-semibold text-accent">Clear</Link>}
        </form>
      )}
      {filtering && <p className="mb-3 text-sm text-muted">{meetings.length} of {all.length} meeting{all.length === 1 ? "" : "s"}</p>}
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
                {said.get(m.id) ? <p className="mt-3 line-clamp-3 text-sm text-muted">{said.get(m.id)}</p>
                  : m.minutes?.summary && <p className="mt-3 line-clamp-3 text-sm text-muted">{m.minutes.summary}</p>}
                <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                  {m.recording && <span className="mr-2 inline-flex items-center gap-1 text-muted"><AudioLines className="h-3.5 w-3.5" /> Recording</span>}
                  {m.minutes ? <><ClipboardList className="h-3.5 w-3.5" /> {open ? `${open} action point${open > 1 ? "s" : ""} open` : "Minutes ready"}</> : m.status === "recording" ? "Recording or unfinished" : "No minutes yet"}
                </p>
              </Link>
            );
          })}
        </div>
      ) : filtering ? (
        <Empty title="Nothing found">No meetings match. Try other words or <Link href="/meetings" className="font-semibold text-accent">clear the search</Link>.</Empty>
      ) : (
        <Empty title="No meetings yet">Press <b>Record a meeting</b> at the start of your next meeting. Tables writes out what&apos;s said and turns it into minutes with decisions and action points.</Empty>
      )}
    </>
  );
}
