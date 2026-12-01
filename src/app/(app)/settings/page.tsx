import Link from "next/link";
import { requireCan } from "@/lib/session";
import { Doodle } from "@/components/doodles";
import { can } from "@/lib/permissions";
import { driveConfigured, driveSettings } from "@/lib/drive";
import { mailerSettings } from "@/lib/mailer";
import { PLATFORMS } from "@/lib/platforms";
import { PageHeader, PlatformIcon, fmtDate } from "@/components/ui";
import { disconnectDriveAction } from "../../actions";
import { checkTelegramAction, linkTelegramChatAction } from "../../telegram-actions";
import { telegramConfigured, telegramSettings } from "@/lib/telegram";
import { listGroups } from "@/lib/groups";
import { TelegramCheckButton } from "@/components/telegram-check";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ drive?: string; mailer?: string; telegram?: string }> }) {
  await requireCan((m) => can.manageSettings(m));
  const { drive: driveMsg, mailer: mailerMsg, telegram: tgMsg } = await searchParams;
  const [drive, mailer, telegram, groups] = await Promise.all([driveSettings(), mailerSettings(), telegramSettings(), listGroups()]);
  const tgOn = telegramConfigured();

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

      <section id="telegram" className="card mb-6 scroll-mt-6 p-5">
        <h2 className="flex items-center gap-2 font-semibold"><PlatformIcon id="telegram" size={18} /> Telegram</h2>
        {tgMsg && (
          <p className={`mt-3 rounded-2xl px-4 py-2.5 text-sm ${tgMsg === "connected" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
            {tgMsg === "connected" ? "Telegram bot connected." : tgMsg}
          </p>
        )}
        <p className="mt-1 text-sm text-muted">
          The church&apos;s bot publishes approved posts to your channels and brings private messages and comments into the Inbox. Free, with no review.
        </p>
        {!tgOn ? (
          <p className="mt-4 rounded-2xl bg-warn-soft px-4 py-2.5 text-sm text-warn">The bot token from @BotFather hasn&apos;t been added to the server yet.</p>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {telegram.botUsername ? (
                <>
                  <a href={`https://t.me/${telegram.botUsername}`} target="_blank" rel="noreferrer" className="pill bg-ok-soft text-ok">Connected: @{telegram.botUsername}</a>
                  <span className="text-xs text-muted">checked {fmtDate(telegram.checkedAt)}</span>
                </>
              ) : (
                <span className="pill bg-surface-2 text-muted">Not connected yet</span>
              )}
              <form action={checkTelegramAction}><TelegramCheckButton label={telegram.botUsername ? "Check again" : "Connect the bot"} /></form>
            </div>
            {telegram.botUsername && (
              <>
                <h3 className="mt-5 text-sm font-semibold">Channels and groups</h3>
                {(telegram.chats ?? []).length === 0 ? (
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
                    <li>In Telegram, open the channel, then Administrators → Add admin, and search for <strong className="text-ink">@{telegram.botUsername}</strong>.</li>
                    <li>Leave &ldquo;Post messages&rdquo; switched on and save. The channel appears here by itself.</li>
                    <li>For comments: do the same in the channel&apos;s discussion group.</li>
                  </ol>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {(telegram.chats ?? []).map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">{c.title}</span>{" "}
                          <span className="text-xs text-muted">{c.type === "channel" ? "Channel" : "Discussion group"}{c.username ? ` · @${c.username}` : ""}</span>
                          {!c.canPost && <span className="mt-1 block text-xs text-danger">The bot isn&apos;t allowed to post here yet. Give it the &ldquo;Post messages&rdquo; admin right.</span>}
                        </span>
                        <form action={linkTelegramChatAction} className="flex items-center gap-2">
                          <input type="hidden" name="chatId" value={c.id} />
                          <select name="groupId" defaultValue={c.groupId ?? ""} className="input w-auto py-1 text-xs" aria-label={`Profile group for ${c.title}`}>
                            <option value="">Any group (default)</option>
                            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                          </select>
                          <button className="btn-ghost py-1 text-xs">Save</button>
                        </form>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </>
        )}
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Publishing connections</h2>
        <p className="mt-1 text-sm text-muted">Telegram publishes automatically. The other channels come next; until then they stay on the &ldquo;Ready to post&rdquo; checklist.</p>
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
              {p.id === "telegram" && tgOn && telegram.chats?.some((c) => c.type === "channel") ? (
                <span className="pill shrink-0 bg-ok-soft text-ok">Connected</span>
              ) : (
                <span className="pill shrink-0 bg-lavender text-lavender-ink">Coming next</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
