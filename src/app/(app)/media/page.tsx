import Link from "next/link";
import { FilePlus2 } from "lucide-react";
import { displayName } from "@/lib/member-name";
import { requireMember } from "@/lib/session";
import { atLeast, can } from "@/lib/permissions";
import { listMedia, listMembers } from "@/lib/data";
import { driveSettings } from "@/lib/drive";
import { Empty, PageHeader, fmtDate, fmtSize } from "@/components/ui";
import { Uploader } from "@/components/uploader";
import { MediaThumb } from "@/components/media-thumb";
import { MediaFilters, type MediaQuery } from "@/components/media/media-filters";
import { DeleteMediaButton } from "@/components/media/delete-media-button";

const PER_PAGE = 24;
const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

type Params = { q?: string; type?: string; from?: string; to?: string; page?: string };

export default async function MediaPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const query: MediaQuery = {
    q: (sp.q ?? "").trim().slice(0, 100),
    type: sp.type === "photo" || sp.type === "video" ? sp.type : "",
    from: isDay(sp.from) ? sp.from! : "",
    to: isDay(sp.to) ? sp.to! : "",
  };
  const me = await requireMember();
  const [media, members, drive] = await Promise.all([listMedia(), listMembers(), driveSettings()]);
  const names = new Map(members.map((m) => [m.id, displayName(m)]));

  const needle = query.q.toLowerCase();
  const matches = media.filter((m) => {
    if (needle && !m.name.toLowerCase().includes(needle)) return false;
    if (query.type === "photo" && !m.mimeType.startsWith("image/")) return false;
    if (query.type === "video" && !m.mimeType.startsWith("video/")) return false;
    const day = m.createdAt.slice(0, 10);
    if (query.from && day < query.from) return false;
    if (query.to && day > query.to) return false;
    return true;
  });
  const pages = Math.max(1, Math.ceil(matches.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1));
  const shown = matches.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const filtered = !!(query.q || query.type || query.from || query.to);

  const pageHref = (n: number) => {
    const p = new URLSearchParams();
    if (query.q) p.set("q", query.q);
    if (query.type) p.set("type", query.type);
    if (query.from) p.set("from", query.from);
    if (query.to) p.set("to", query.to);
    if (n > 1) p.set("page", String(n));
    return `/media${p.size ? `?${p}` : ""}`;
  };
  const canPost = can.createPost(me);
  const canDelete = (uploadedBy: string) => atLeast(me, "publisher") || (can.uploadMedia(me) && uploadedBy === me.id);

  return (
    <>
      <PageHeader title="Media" doodle="clapper" subtitle="Photos and videos for upcoming posts, stored in Google Drive." />
      {!drive.refreshToken && (
        <p className="mb-4 rounded-2xl bg-warn-soft px-4 py-2.5 text-sm text-warn">
          Google Drive isn&apos;t connected yet{can.manageSettings(me) ? " — connect it in Settings" : ". Ask an admin to connect it"}.
          {process.env.NODE_ENV === "development" && " (Running locally, so uploads are saved on this computer for now.)"}
        </p>
      )}
      {can.uploadMedia(me) && <div className="mb-8"><Uploader /></div>}

      {media.length === 0 ? (
        <Empty title="No media yet" doodle="camera">Drop photos or videos above to start your library.</Empty>
      ) : (
        <>
          <MediaFilters query={query} />
          {filtered && (
            <p className="mb-3 text-sm text-muted" role="status">
              {matches.length === 0 ? "Nothing matches those filters." : `${matches.length} of ${media.length} file${media.length === 1 ? "" : "s"} match.`}
            </p>
          )}
          {shown.length === 0 ? (
            <Empty doodle="search">Try a different name, type or date range.</Empty>
          ) : (
            <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {shown.map((m) => (
                <li key={m.id} className="card card-hover flex flex-col p-2.5">
                  <MediaThumb item={m} />
                  <div className="mt-2 truncate text-sm" title={m.name}>{m.name}</div>
                  <div className="text-xs text-muted">{fmtSize(m.size)} · {names.get(m.uploadedBy) ?? m.uploadedBy}</div>
                  <div className="text-xs text-muted">{fmtDate(m.createdAt)}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {canPost && (
                      <Link href={`/posts/new?media=${encodeURIComponent(m.id)}`} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline pointer-coarse:py-1.5">
                        <FilePlus2 className="h-3.5 w-3.5" /> New post with this
                      </Link>
                    )}
                    {m.driveFileId && (
                      <a href={`https://drive.google.com/file/d/${m.driveFileId}/view`} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline pointer-coarse:py-1.5">
                        Open in Drive
                      </a>
                    )}
                  </div>
                  {canDelete(m.uploadedBy) && (
                    <div className="mt-auto pt-1">
                      <DeleteMediaButton id={m.id} name={m.name} inDrive={m.storage === "drive" && !!m.driveFileId} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <nav aria-label="Media pages" className="mt-6 flex items-center justify-center gap-3 text-sm">
              {page > 1 ? <Link href={pageHref(page - 1)} className="btn-ghost" rel="prev">← Newer</Link> : <span className="btn-ghost pointer-events-none opacity-40" aria-hidden>← Newer</span>}
              <span className="text-muted">Page {page} of {pages}</span>
              {page < pages ? <Link href={pageHref(page + 1)} className="btn-ghost" rel="next">Older →</Link> : <span className="btn-ghost pointer-events-none opacity-40" aria-hidden>Older →</span>}
            </nav>
          )}
        </>
      )}
    </>
  );
}
