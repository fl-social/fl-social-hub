import { displayName } from "@/lib/member-name";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMedia, listMembers } from "@/lib/data";
import { driveSettings } from "@/lib/drive";
import { Empty, PageHeader, fmtDate, fmtSize } from "@/components/ui";
import { Uploader } from "@/components/uploader";
import { MediaThumb } from "@/components/media-thumb";

export default async function MediaPage() {
  const me = await requireMember();
  const [media, members, drive] = await Promise.all([listMedia(), listMembers(), driveSettings()]);
  const names = new Map(members.map((m) => [m.id, displayName(m)]));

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
        <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {media.map((m) => (
            <li key={m.id} className="card card-hover p-2.5">
              <MediaThumb item={m} />
              <div className="mt-2 truncate text-sm" title={m.name}>{m.name}</div>
              <div className="text-xs text-muted">{fmtSize(m.size)} · {names.get(m.uploadedBy) ?? m.uploadedBy}</div>
              <div className="text-xs text-muted">{fmtDate(m.createdAt)}</div>
              {m.driveFileId && (
                <a href={`https://drive.google.com/file/d/${m.driveFileId}/view`} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">
                  Open in Drive
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
