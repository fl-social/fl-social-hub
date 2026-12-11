import Link from "next/link";
import { requireCan } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMembers } from "@/lib/data";
import { groupScope } from "@/lib/groups";
import { displayName } from "@/lib/member-name";
import { canApproveSeries, listSeries } from "@/lib/recurring";
import { listTemplatesAction } from "@/app/template-actions";
import { approveSeriesAction, stopSeriesAction } from "@/app/recurring-actions";
import { PageHeader, PlatformIcon } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { TEMPLATE_KINDS } from "@/components/composer/template-kinds";
import { describeRepeat, safeZone } from "@/components/composer/repeat-rule";
import { TemplateForm, TemplateRow } from "./template-editor";

const EXAMPLES = [
  { kind: "Snippet", name: "Service times footer", text: "Join us this Sunday · 7am, 9am & 11am\nFirst Love Center, Accra. Everyone is welcome." },
  { kind: "Snippet", name: "Giving link", text: "Partner with us: give online at firstlovecenter.com/give" },
  { kind: "Hashtags", name: "Youth ministry", text: "#FirstLoveYouth #YouthOnFire #Accra" },
];

export default async function TemplatesPage() {
  const me = await requireCan((m) => can.createPost(m));
  const [templates, scope, series, members] = await Promise.all([listTemplatesAction(), groupScope(me), listSeries(), listMembers()]);
  const groups = scope.groups.map((g) => ({ id: g.id, name: g.name }));
  const groupName = (id?: string) => (id ? scope.groups.find((g) => g.id === id)?.name : undefined);
  const who = (id: string) => { const m = members.find((x) => x.id === id); return m ? displayName(m) : id; };
  const visibleSeries = series.filter((s) => scope.groups.some((g) => g.id === scope.groupOf(s).id));
  const fmt = (iso: string, tz: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: safeZone(tz), timeZoneName: "short" });

  return (
    <>
      <PageHeader
        back={{ href: "/posts/new", label: "New post" }}
        title="Templates"
        doodle="memo"
        subtitle="Lines you type every week, saved once. Add them to any caption from the Templates menu in the composer."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          {templates.length === 0 ? (
            <section className="card p-5">
              <h2 className="font-display text-lg font-bold">Nothing saved yet</h2>
              <p className="mt-1 text-sm text-muted">Good things to save, so nobody has to retype them:</p>
              <ul className="mt-3 grid gap-2 sm:grid-cols-3">
                {EXAMPLES.map((e) => (
                  <li key={e.name} className="rounded-2xl bg-surface-2 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{e.kind}</p>
                    <p className="text-sm font-semibold">{e.name}</p>
                    <p className="mt-1 whitespace-pre-line text-xs text-muted">{e.text}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted">You can also save a caption straight from the composer: Templates → Save this caption as a template.</p>
            </section>
          ) : (
            TEMPLATE_KINDS.map((k) => {
              const list = templates.filter((t) => t.kind === k.id);
              if (!list.length) return null;
              return (
                <section key={k.id}>
                  <h2 className="mb-2 font-display text-lg font-bold">{k.plural}</h2>
                  <ul className="space-y-3">
                    {list.map((t) => <TemplateRow key={t.id} template={t} groups={groups} groupName={groupName(t.groupId)} author={who(t.createdBy)} />)}
                  </ul>
                </section>
              );
            })
          )}

          <section id="repeating">
            <h2 className="mb-1 font-display text-lg font-bold">Repeating posts</h2>
            <p className="mb-3 text-sm text-muted">Set a post to repeat from the composer (Schedule → Repeat). The next two weeks of repeats are added to the calendar automatically.</p>
            {visibleSeries.length === 0 ? (
              <p className="card p-4 text-sm text-muted">No repeating posts yet. The weekly Sunday service post is a good first one.</p>
            ) : (
              <ul className="space-y-3">
                {visibleSeries.map((s) => {
                  const platforms = s.template.targets.map((t) => t.platform);
                  const mayStop = can.approve(me) || s.createdBy === me.id;
                  const mayApprove = !s.approvedBy && canApproveSeries(me, platforms, s.groupId);
                  return (
                    <li key={s.id} className="card p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link href={`/posts/${s.sourcePostId}`} className="font-semibold hover:underline">{s.template.title}</Link>
                          <p className="text-xs text-muted">
                            {describeRepeat(s.rule.freq, s.anchorAt, s.rule.timeZone, s.endDate)}
                            {groupName(s.groupId) && scope.groups.length > 1 ? ` · ${groupName(s.groupId)}` : ""} · set up by {who(s.createdBy)}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                            {platforms.map((p) => <PlatformIcon key={p} id={p} size={13} />)}
                            <span>{s.nextAt ? `Next one to add: ${fmt(s.nextAt, s.rule.timeZone)}` : "All repeats are on the calendar"}</span>
                            <span>· {s.approvedBy ? `Approved by ${who(s.approvedBy)}` : "Each repeat needs approval"}</span>
                          </p>
                        </div>
                        <div className="flex gap-2">
                          {mayApprove && (
                            <form action={approveSeriesAction}>
                              <input type="hidden" name="id" value={s.id} />
                              <ConfirmButton className="btn-ghost py-1.5" title="Approve every repeat?" confirmLabel="Approve all"
                                message="Future repeats will be scheduled to post without asking each time. Repeats already waiting still need approving.">
                                Approve all
                              </ConfirmButton>
                            </form>
                          )}
                          {mayStop && (
                            <form action={stopSeriesAction}>
                              <input type="hidden" name="id" value={s.id} />
                              <ConfirmButton className="btn-ghost py-1.5 text-danger" danger title="Stop repeating?" confirmLabel="Stop repeating"
                                message="No new repeats will be added. Repeats already on the calendar stay there; delete them from the calendar if you don't want them.">
                                Stop
                              </ConfirmButton>
                            </form>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <aside>
          <section className="card p-4">
            <h2 className="mb-3 font-display text-lg font-bold">Add a template</h2>
            <TemplateForm groups={groups} />
          </section>
        </aside>
      </div>
    </>
  );
}
