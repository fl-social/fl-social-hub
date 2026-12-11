import { MemberAvatar } from "@/components/member-avatar";
import { displayName, fullName } from "@/lib/member-name";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMembers } from "@/lib/data";
import { PLATFORMS } from "@/lib/platforms";
import { ROLES } from "@/lib/types";
import { PageHeader, PlatformIcon, fmtDate } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { listGroups } from "@/lib/groups";
import { inviteMember, removeMemberAction, resendInviteAction, updateMember } from "../../actions";
import { mailerSettings } from "@/lib/mailer";

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ invite?: string; to?: string }> }) {
  const me = await requireMember();
  const q = await searchParams;
  const [members, groups, mailer] = await Promise.all([listMembers(), listGroups(), mailerSettings()]);
  const admin = can.manageTeam(me);

  return (
    <>
      <PageHeader
        title="Team" doodle="team"
        subtitle={admin ? "Invite people by email and choose what they can do." : "People with access to Tables."}
      />

      {q.invite && q.to && (
        <p role="status" className={`mb-4 rounded-2xl px-4 py-2.5 text-sm ${q.invite === "sent" ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>
          {q.invite === "sent"
            ? `Invitation emailed to ${q.to}.`
            : `${q.to} can now sign in, but the invitation email couldn't be sent${mailer.refreshToken ? "" : " because no email sender is connected (Settings → Email notifications)"}. Let them know to sign in at ${process.env.APP_URL ?? "the Tables address"} with that Google account.`}
        </p>
      )}

      {/* The invite redirects back here; a new key per invite starts the form empty again. */}
      {admin && (
        <ActionForm key={q.to ?? "invite"} action={inviteMember} resetOnSuccess className="card mb-6 grid gap-3 p-4 sm:grid-cols-[1fr_180px_auto] sm:items-end" messageClassName="text-sm sm:col-span-3">
          <div>
            <label className="label" htmlFor="invite-email">Email</label>
            <input id="invite-email" name="email" type="email" required placeholder="teammate@gmail.com" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="invite-role">Role</label>
            <select id="invite-role" name="role" defaultValue="creator" className="input">
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </div>
          <SubmitButton pendingLabel="Inviting…">Invite</SubmitButton>
          <p className="text-xs text-muted sm:col-span-3">
            They get an invitation email{mailer.refreshToken ? ` from ${mailer.email}` : ""} and sign in with Google using this exact email.
            {!mailer.refreshToken && " Connect an email sender in Settings so invitations can be emailed."}
          </p>
        </ActionForm>
      )}

      <div className="mb-6 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.map((r) => (
          <div key={r.id} className={`rounded-3xl p-4 transition hover:-translate-y-1 ${({ admin: "bg-accent text-accent-ink", publisher: "bg-lime text-lime-ink", creator: "bg-lavender text-lavender-ink", viewer: "bg-surface-2 text-ink" } as const)[r.id]}`}>
            <div className="font-medium">{r.label}</div>
            <div className="text-xs opacity-85">{r.description}</div>
          </div>
        ))}
      </div>

      <ul className="space-y-3">
        {members.map((m) => (
          <li key={m.id} className="card p-5 animate-rise">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-3">
                <MemberAvatar member={m} size={44} />
                <div className="min-w-0">
                <div className="truncate font-medium">{displayName(m)}{m.nickname && <span className="font-normal text-muted"> · {fullName(m)}</span>}{m.team && <span className="pill ml-2 bg-lime py-0.5 text-[11px] text-lime-ink">{m.team}</span>}</div>
                <div className="truncate text-xs text-muted">
                  {m.email} · {m.lastSeenAt ? `last seen ${fmtDate(m.lastSeenAt)}` : "hasn't signed in yet"}
                </div>
                </div>
              </div>
              {!admin && <span className="pill bg-surface-2">{ROLES.find((r) => r.id === m.role)?.label}</span>}
            </div>

            {admin && (
              <div className="mt-3 border-t border-line pt-3">
                <ActionForm action={updateMember} className="space-y-3">
                  <input type="hidden" name="id" value={m.id} />
                  <div className="flex flex-wrap items-center gap-3">
                    <select name="role" defaultValue={m.role} className="input w-40" aria-label={`Role for ${m.email}`}>
                      {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </select>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="canReply" defaultChecked={m.canReply} /> Can reply to comments &amp; DMs
                    </label>
                  </div>
                  {groups.length > 1 && (
                    <fieldset>
                      <legend className="label">Profile groups (leave all unticked for every group)</legend>
                      <div className="flex flex-wrap gap-2">
                        {groups.map((g) => (
                          <label key={g.id} className="pill cursor-pointer border border-line bg-surface py-1.5 transition hover:-translate-y-0.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
                            <input type="checkbox" name="groups" value={g.id} defaultChecked={!!m.groups?.includes(g.id)} className="sr-only" />
                            <span className="h-3 w-3 rounded-full" style={{ background: g.color }} /> {g.name}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <fieldset>
                    <legend className="label">Publishing limited to (leave all unticked for every platform)</legend>
                    <div className="flex flex-wrap gap-2">
                      {PLATFORMS.map((p) => (
                        <label key={p.id} className="pill cursor-pointer border border-line bg-surface py-1.5 transition hover:-translate-y-0.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
                          <input type="checkbox" name="platforms" value={p.id} defaultChecked={m.platforms.includes(p.id)} className="sr-only" />
                          <PlatformIcon id={p.id} size={13} /> {p.name}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="flex gap-2">
                    <SubmitButton className="btn-ghost" pendingLabel="Saving…">Save</SubmitButton>
                  </div>
                </ActionForm>
                {m.id !== me.id && (
                  <div className="mt-2 flex flex-wrap gap-4">
                    {!m.lastSeenAt && (
                      <ActionForm action={resendInviteAction} messageClassName="text-xs">
                        <input type="hidden" name="id" value={m.id} />
                        <SubmitButton className="text-xs font-semibold text-accent hover:underline pointer-coarse:min-h-10" pendingLabel="Sending…">Resend invitation email</SubmitButton>
                      </ActionForm>
                    )}
                    <ActionForm action={removeMemberAction} messageClassName="text-xs">
                      <input type="hidden" name="id" value={m.id} />
                      <ConfirmButton danger className="text-xs font-semibold text-danger hover:underline pointer-coarse:min-h-10" title={`Remove ${displayName(m)}?`} message={`${m.email} will lose access to Tables. Their posts and plans stay.`} confirmLabel="Remove member">
                        Remove {m.email}
                      </ConfirmButton>
                    </ActionForm>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
