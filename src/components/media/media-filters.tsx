import Link from "next/link";
import { Search } from "lucide-react";

export type MediaQuery = { q: string; type: "" | "photo" | "video"; from: string; to: string };

/** A plain GET form, so the filters live in the URL and work without JavaScript. */
export function MediaFilters({ query }: { query: MediaQuery }) {
  const active = !!(query.q || query.type || query.from || query.to);
  return (
    <form method="get" role="search" aria-label="Search media" className="mb-5 flex flex-wrap items-end gap-3">
      <div className="min-w-48 flex-1">
        <label className="label" htmlFor="media-q">Search by name</label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input id="media-q" name="q" type="search" defaultValue={query.q} placeholder="e.g. baptism" className="input pl-10" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="media-type">Type</label>
        <select id="media-type" name="type" defaultValue={query.type} className="input w-auto">
          <option value="">Photos &amp; videos</option>
          <option value="photo">Photos</option>
          <option value="video">Videos</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="media-from">Uploaded from</label>
        <input id="media-from" name="from" type="date" defaultValue={query.from} className="input w-auto" />
      </div>
      <div>
        <label className="label" htmlFor="media-to">to</label>
        <input id="media-to" name="to" type="date" defaultValue={query.to} className="input w-auto" />
      </div>
      <div className="flex gap-2">
        <button className="btn-primary">Show</button>
        {active && <Link href="/media" className="btn-ghost">Clear</Link>}
      </div>
    </form>
  );
}
