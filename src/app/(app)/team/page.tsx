import { MemberAvatar } from "@/components/member-avatar";
import { displayName, fullName } from "@/lib/member-name";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMembers } from "@/lib/data";
import { PLATFORMS } from "@/lib/platforms";
import { ROLES } from "@/lib/types";
import { PageHeader, PlatformIcon, fmtDate } from "@/components/ui";
import { listGroups } from "@/lib/groups";
import { inviteMember, removeMemberAction, updateMember } from "../../actions";

export default async function TeamPage() {
  const me = await requireMember();
  const [members, groups] = await Promise.all([listMembers(), listGroups()]);
  const admin = can.manageTeam(me);

  return (
    <>
      <PageHeader
        title="Team" doodle="team"
        subtitle={admin ? "Invite people by email and choose what they can do." : "People with access to FL Social Hub."}
      />

      {admin && (
        <form action={inviteMember} className="card mb-6 grid gap-3 p-4 sm:grid-cols-[1fr_180px_auto] sm:items-end">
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
          <button className="btn-primary">Invite</button>
          <p className="text-xs text-muted sm:col-span-3">
            They sign in with Google using this exact email. Nothing is sent automatically, so let them know the link.
          </p>
        </form>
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
                <form action={updateMember} className="space-y-3">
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
                    <button className="btn-ghost">Save</button>
                  </div>
                </form>
                {m.id !== me.id && (
                  <form action={removeMemberAction} className="mt-2">
                    <input type="hidden" name="id" value={m.id} />
                    <button className="text-xs text-accent hover:underline">Remove {m.email}</button>
                  </form>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
