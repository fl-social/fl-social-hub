import Link from "next/link";
import { requireCan } from "@/lib/session";
import { Doodle } from "@/components/doodles";
import { can } from "@/lib/permissions";
import { driveConfigured, driveSettings } from "@/lib/drive";
import { mailerSettings } from "@/lib/mailer";
import { PLATFORMS } from "@/lib/platforms";
import { PageHeader, PlatformIcon, fmtDate } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { SubmitButton } from "@/components/action-form";
import { lastPublishSweep } from "@/lib/publisher";
import { disconnectDriveAction, setAssistantNameAction } from "../../actions";
import { assistantName, ASSISTANT_NAME_MAX } from "@/lib/assistant";
import { ZazaAvatar } from "@/components/zaza-avatar";
import { checkTelegramAction, linkTelegramChatAction } from "../../telegram-actions";
import { telegramConfigured, telegramSettings } from "@/lib/telegram";
import { listGroups } from "@/lib/groups";
import { TelegramCheckButton } from "@/components/telegram-check";
import { listConnections, strip } from "@/lib/connections";
import { metaConfigured } from "@/lib/meta";
import { igLoginConfigured } from "@/lib/instagram-login";
import { tiktokConfigured } from "@/lib/tiktok";
import { youtubeConfigured } from "@/lib/youtube";
import { pinterestConfigured } from "@/lib/pinterest";
import { checkConnectionsAction } from "../../connection-actions";
import { UsageMeter } from "@/components/usage-meter";
import { dataBackend, usageDayKey, usageKey } from "@/lib/db";
import { getSetting } from "@/lib/data";

const AUTO_READY = ["facebook", "instagram"];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ drive?: string; mailer?: string; telegram?: string; checked?: string; assistant?: string }> }) {
  const me = await requireCan((m) => can.manageSettings(m));
  // The database meter is for the app owner only (OWNER_EMAIL, else the first bootstrap admin).
  const owner = (process.env.OWNER_EMAIL ?? (process.env.ADMIN_EMAILS ?? "").split(",")[0] ?? "").trim().toLowerCase();
  const isOwner = !!owner && me.email.toLowerCase() === owner;
  const { drive: driveMsg, mailer: mailerMsg, telegram: tgMsg, checked, assistant: assistantMsg } = await searchParams;
  const [drive, mailer, telegram, groups, conns, aiName, sweep] = await Promise.all([driveSettings(), mailerSettings(), telegramSettings(), listGroups(), listConnections(), assistantName(), lastPublishSweep()]);
  type Usage = { reads?: number; writes?: number; deletes?: number };
  const turso = dataBackend() === "turso";
  const dayKey = turso ? usageDayKey : usageKey;
  // Owner only: today and yesterday (and on Turso the last 7 days and this month too).
  const [usageToday, usageYesterday, usageMonth, ...usageDays] = isOwner
    ? await Promise.all([
        getSetting<Usage>(dayKey()),
        getSetting<Usage>(dayKey(new Date(Date.now() - 86_400_000))),
        turso ? getSetting<Usage>(usageKey()) : Promise.resolve(null),
        ...(turso ? [2, 3, 4, 5, 6].map((n) => getSetting<Usage>(usageDayKey(new Date(Date.now() - n * 86_400_000)))) : []),
      ])
    : [null, null, null];
  const usageWeek = [usageToday, usageYesterday, ...usageDays].reduce<Required<Usage>>(
    (a, u) => ({ reads: a.reads + (u?.reads ?? 0), writes: a.writes + (u?.writes ?? 0), deletes: a.deletes + (u?.deletes ?? 0) }),
    { reads: 0, writes: 0, deletes: 0 },
  );
  const tgOn = telegramConfigured();
  const metaOn = metaConfigured();
  const connections = conns.map(strip);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const defaultGroupName = groups.find((g) => g.isDefault)?.name ?? "main group";

  return (
    <>
      <PageHeader title="Settings" doodle="gear" subtitle="Connections for storage and publishing." />
      {driveMsg && (
        <p className={`mb-4 rounded-2xl px-4 py-2.5 text-sm ${driveMsg === "connected" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
          {driveMsg === "connected" ? "Google Drive connected." : driveMsg}
        </p>
      )}

      <Link href="/groups" className="group mb-6 flex items-center justify-between gap-4 glass rounded-3xl bg-lavender p-5 text-lavender-ink transition hover:-translate-y-1">
        <span className="flex items-center gap-4">
          <Doodle name="team" size={48} tone="lime" className="group-hover:animate-wiggle" />
          <span>
            <span className="block font-display text-xl font-bold">Profile groups</span>
            <span className="text-sm opacity-90">Meeting God, First Love Conversations and other channel families, each with its own accounts.</span>
          </span>
        </span>
        <span aria-hidden className="text-2xl transition group-hover:translate-x-1">→</span>
      </Link>

      <section id="assistant" className="card mb-6 scroll-mt-6 p-5">
        <h2 className="flex items-center gap-2 font-semibold"><ZazaAvatar size={22} animated={false} /> AI assistant</h2>
        <p className="mt-1 text-sm text-muted">
          Give the team&apos;s assistant a name. It appears in the sidebar, the chat, captions and reports, and the assistant introduces itself by it.
        </p>
        {assistantMsg === "saved" && <p className="mt-3 rounded-2xl bg-ok-soft px-4 py-2.5 text-sm text-ok">Saved. The assistant is now called {aiName}.</p>}
        <form action={setAssistantNameAction} className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="assistant-name">Name</label>
            <input id="assistant-name" name="name" className="input" defaultValue={aiName} maxLength={ASSISTANT_NAME_MAX} placeholder="Assistant" />
          </div>
          <SubmitButton pendingLabel="Saving…">Save name</SubmitButton>
        </form>
      </section>

      <section className="card mb-6 p-5">
        <h2 className="font-semibold">Google Drive (media storage)</h2>
        <p className="mt-1 text-sm text-muted">
          Uploads are stored in an &ldquo;FL Social Hub&rdquo; folder (its name from before the app became Tables), organised by year and month. Connect the church&apos;s Google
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
              <form action={disconnectDriveAction}>
                <ConfirmButton danger className="btn-ghost" title="Disconnect Google Drive?" message="New uploads will stop until Drive is connected again. Files already in Drive stay there." confirmLabel="Disconnect">
                  Disconnect
                </ConfirmButton>
              </form>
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

      <section id="connections" className="card scroll-mt-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Publishing connections</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Every account Tables can publish to, and the profile groups using it. Connect accounts on each group in{" "}
              <Link href="/groups" className="font-semibold text-accent hover:underline">Profile groups</Link>. Platforms without a connection stay on the &ldquo;Ready to post&rdquo; checklist.
            </p>
          </div>
          {connections.some((c) => c.platform === "facebook" || c.platform === "instagram") && (
            <form action={checkConnectionsAction}><TelegramCheckButton label="Check connections" /></form>
          )}
        </div>
        {checked && (
          <p className={`mt-3 rounded-2xl px-4 py-2.5 text-sm ${checked === "ok" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
            {checked === "ok" ? "All connected accounts are working." : `${parseInt(checked)} account${parseInt(checked) === 1 ? " needs" : "s need"} attention. See below.`}
          </p>
        )}
        {(() => {
          // When the publisher last looked for due posts, and whether the 5-minute scheduler is running.
          const VIA = { scheduler: "the 5-minute scheduler", cron: "the daily check", page: "someone opening Tables" } as const;
          const stale = !sweep?.schedulerAt || Date.now() - Date.parse(sweep.schedulerAt) > 30 * 60_000;
          return (
            <div className={`mt-3 rounded-2xl px-4 py-2.5 text-sm ${stale ? "bg-warn-soft text-warn" : "bg-surface-2 text-muted"}`}>
              {sweep ? <>Last publish check: <strong>{fmtDate(sweep.at)}</strong> (via {VIA[sweep.via ?? "scheduler"] ?? sweep.via}).</> : <>No publish check has run yet.</>}
              {stale && (
                <span className="mt-1 block text-xs">
                  {sweep?.schedulerAt ? `The 5-minute scheduler last ran ${fmtDate(sweep.schedulerAt)}.` : "The 5-minute scheduler hasn't run yet."}{" "}
                  Scheduled posts only go out on time when an outside scheduler calls <code>/api/publish</code> every 5 minutes (see DEPLOY.md). Until then they go out when someone opens Tables.
                </span>
              )}
            </div>
          );
        })()}
        <ul className="mt-4 grid gap-3 lg:grid-cols-2">
          {PLATFORMS.map((p) => {
            const accounts = p.id === "telegram"
              ? (tgOn ? (telegram.chats ?? []).filter((c) => c.type === "channel").map((c) => ({ id: c.id, name: c.title, url: c.username ? `https://t.me/${c.username}` : undefined, groups: c.groupId ? [c.groupId] : [], error: c.canPost ? undefined : "The bot can't post here yet.", checkedAt: telegram.checkedAt })) : [])
              : connections.filter((c) => c.platform === p.id);
            const live = p.id === "telegram" ? tgOn : p.id === "tiktok" ? tiktokConfigured() : p.id === "youtube" ? youtubeConfigured() : p.id === "pinterest" ? pinterestConfigured() : p.id === "instagram" ? metaOn || igLoginConfigured() : AUTO_READY.includes(p.id) ? metaOn : false;
            const status = accounts.some((a) => a.error) ? { t: "Needs attention", c: "bg-danger-soft text-danger" }
              : accounts.length ? { t: "Publishing automatically", c: "bg-ok-soft text-ok" }
              : live ? { t: "Ready to connect", c: "bg-warn-soft text-warn" }
              : { t: "Manual for now", c: "bg-surface-2 text-muted" };
            return (
              <li key={p.id} className="rounded-2xl border border-line p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold"><PlatformIcon id={p.id} size={18} /> {p.name}</div>
                    {p.note && <div className="mt-0.5 text-xs text-muted">{p.note}</div>}
                  </div>
                  <span className={`pill shrink-0 ${status.c}`}>{status.t}</span>
                </div>
                {accounts.length > 0 ? (
                  <ul className="mt-3 space-y-1.5">
                    {accounts.map((a) => {
                      const used = a.groups.map((id) => groupName.get(id)).filter(Boolean);
                      return (
                        <li key={a.id} className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            {a.url ? <a href={a.url} target="_blank" rel="noreferrer" className="truncate font-medium hover:text-accent">{a.name}</a> : <span className="truncate font-medium">{a.name}</span>}
                            {a.checkedAt && <span className="shrink-0 text-[11px] text-muted">checked {fmtDate(a.checkedAt)}</span>}
                          </div>
                          <div className="mt-0.5 text-xs text-muted">{used.length ? `Used by ${used.join(", ")}` : p.id === "telegram" ? `Used by ${defaultGroupName} (default)` : "Not used by any group"}</div>
                          {a.error && <div className="mt-1 text-xs text-danger">{a.error} {p.id !== "telegram" && <Link href="/groups" className="font-semibold underline">Reconnect</Link>}</div>}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-muted">
                    {p.id === "telegram"
                      ? tgOn ? "The bot is connected. Make it an admin of your channel and the channel appears here." : "Add the bot token to connect."
                      : live ? <>No account yet. <Link href="/groups" className="font-semibold text-accent hover:underline">Connect one on a profile group</Link>.</>
                      : "Automatic publishing isn't built for this platform yet. Posts appear on the \u201cReady to post\u201d checklist."}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {isOwner && (
        <div className="mt-10">
          <UsageMeter today={usageToday ?? {}} yesterday={usageYesterday ?? {}} turso={turso ? { week: usageWeek, month: usageMonth ?? {} } : undefined} />
        </div>
      )}
    </>
  );
}
