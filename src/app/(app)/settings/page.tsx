import Link from "next/link";
import { requireCan } from "@/lib/session";
import { Doodle } from "@/components/doodles";
import { can } from "@/lib/permissions";
import { driveConfigured, driveSettings } from "@/lib/drive";
import { mailerSettings } from "@/lib/mailer";
import { PLATFORMS } from "@/lib/platforms";
import { PageHeader, PlatformIcon, fmtDate } from "@/components/ui";
import { disconnectDriveAction } from "../../actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ drive?: string; mailer?: string }> }) {
  await requireCan((m) => can.manageSettings(m));
  const { drive: driveMsg, mailer: mailerMsg } = await searchParams;
  const [drive, mailer] = await Promise.all([driveSettings(), mailerSettings()]);

  return (
    <>
      <PageHeader title="Settings" doodle="gear" subtitle="Connections for storage and publishing." />
      {driveMsg && (
        <p className={`mb-4 rounded-2xl px-4 py-2.5 text-sm ${driveMsg === "connected" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
          {driveMsg === "connected" ? "Google Drive connected." : driveMsg}
        </p>
      )}

      <Link href="/groups" className="group mb-6 flex items-center justify-between gap-4 rounded-3xl bg-lavender p-5 text-lavender-ink transition hover:-translate-y-1">
        <span className="flex items-center gap-4">
          <Doodle name="team" size={48} tone="lime" className="group-hover:animate-wiggle" />
          <span>
            <span className="block font-display text-xl font-bold">Profile groups</span>
            <span className="text-sm opacity-90">Meeting God, First Love Conversations and other channel families, each with its own accounts.</span>
          </span>
        </span>
        <span aria-hidden className="text-2xl transition group-hover:translate-x-1">→</span>
      </Link>

      <section className="card mb-6 p-5">
        <h2 className="font-semibold">Google Drive (media storage)</h2>
        <p className="mt-1 text-sm text-muted">
          Uploads are stored in a &ldquo;FL Social Hub&rdquo; folder, organised by year and month. Connect the church&apos;s Google
          account. The app can only see files it creates.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {drive.refreshToken ? (
            <>
              <span className="pill bg-ok-soft text-ok">Connected as {drive.connectedEmail}</span>
              <span className="text-xs text-muted">since {fmtDate(drive.connectedAt)}</span>
              {drive.rootFolderId && (
                <a className="text-sm text-accent hover:underline" target="_blank" rel="noreferrer"
                   href={`https://drive.google.com/drive/folders/${drive.rootFolderId}`}>Open folder</a>
              )}
              <form action={disconnectDriveAction}><button className="btn-ghost">Disconnect</button></form>
            </>
          ) : driveConfigured() ? (
            <a href="/api/drive/connect" className="btn-primary">Connect Google Drive</a>
          ) : (
            <span className="text-sm text-warn">Google OAuth isn&apos;t configured on the server yet.</span>
          )}
        </div>
      </section>

      <section className="card mb-6 p-5">
        <h2 className="font-semibold">Email notifications</h2>
        <p className="mt-1 text-sm text-muted">
          Notification emails are sent from the church&apos;s Google account through Gmail (free). The app can only send mail; it can&apos;t read your inbox.
        </p>
        {mailerMsg && (
          <p className={`mt-3 rounded-2xl px-4 py-2.5 text-sm ${mailerMsg === "connected" || mailerMsg === "test-sent" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
            {mailerMsg === "connected" ? "Email connected." : mailerMsg === "test-sent" ? "Test email sent. Check your inbox (and spam, the first time)." : mailerMsg}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {mailer.refreshToken ? (
            <>
              <span className="pill bg-ok-soft text-ok">Sending as {mailer.email}</span>
              <form action="/api/mailer/test" method="post"><button className="btn-primary">Send me a test email</button></form>
              <a href="/api/mailer/connect" className="btn-ghost">Reconnect</a>
            </>
          ) : (
            <a href="/api/mailer/connect" className="btn-primary">Connect email sender</a>
          )}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Publishing connections</h2>
        <p className="mt-1 text-sm text-muted">Automatic publishing, the shared inbox and analytics are the next phase.</p>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {PLATFORMS.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-3 rounded-lg border border-line p-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <PlatformIcon id={p.id} size={18} />
                  {p.name}
                </div>
                {p.note && <div className="mt-0.5 text-xs text-muted">{p.note}</div>}
              </div>
              <span className="pill shrink-0 bg-lavender text-lavender-ink">Coming next</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
