"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { PLAN_PLATFORMS, PLANNING_ONLY } from "@/lib/platforms";
import type { ProfileGroup } from "@/lib/types";
import { deleteGroupAction, saveGroupAction, setDefaultGroupAction } from "@/app/group-actions";
import { PlatformIcon } from "./ui";
import { Doodle } from "./doodles";
import { PRESET_COLORS } from "./planner/shared";

type Stats = Record<string, { posts: number; plans: number; members: number }>;

export function GroupsManager({ groups, stats }: { groups: ProfileGroup[]; stats: Stats }) {
  const router = useRouter();
  const [editing, setEditing] = useState<ProfileGroup | "new" | null>(null);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();

  return (
    <>
      {error && <p role="alert" className="mb-4 rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
      <div className="stagger grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => {
          const s = stats[g.id] ?? { posts: 0, plans: 0, members: 0 };
          return (
            <article key={g.id} className="card card-hover relative overflow-hidden p-5">
              <div className="absolute inset-x-0 top-0 h-2" style={{ background: g.color }} />
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl font-display text-lg font-extrabold" style={{ background: `${g.color}33`, color: g.color }}>
                    {g.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-xl font-extrabold">{g.name}</h2>
                    {g.isDefault ? (
                      <span className="pill mt-0.5 bg-lime py-0.5 text-lime-ink"><Star className="h-3 w-3" /> Main group</span>
                    ) : (
                      g.description && <p className="truncate text-sm text-muted">{g.description}</p>
                    )}
                  </div>
                </div>
                <button onClick={() => setEditing(g)} aria-label={`Edit ${g.name}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 transition hover:rotate-12 hover:bg-accent hover:text-accent-ink">
                  <Pencil className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[["posts", s.posts], ["plan items", s.plans], ["members", s.members]].map(([l, n]) => (
                  <div key={l} className="rounded-2xl bg-surface-2 py-2">
                    <div className="font-display text-xl font-extrabold">{n}</div>
                    <div className="text-[11px] text-muted">{l}</div>
                  </div>
                ))}
              </div>

              <div className="mt-4">
                <div className="label">Accounts</div>
                {g.accounts.length === 0 ? (
                  <button onClick={() => setEditing(g)} className="text-sm font-semibold text-accent hover:underline">+ Add this group&apos;s accounts</button>
                ) : (
                  <ul className="space-y-1.5">
                    {g.accounts.map((a) => (
                      <li key={a.platform} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-1.5 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <PlatformIcon id={a.platform} size={15} />
                          <span className="truncate font-medium">{a.handle}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {PLANNING_ONLY.some((p) => p.id === a.platform) ? (
                            <span className="pill bg-surface py-0 text-muted">manual</span>
                          ) : (
                            <span className={`pill py-0 ${a.connected ? "bg-ok-soft text-ok" : "bg-surface text-muted"}`}>{a.connected ? "connected" : "not connected"}</span>
                          )}
                          {a.url && <a href={a.url} target="_blank" rel="noreferrer" aria-label={`Open ${a.handle}`} className="text-muted hover:text-accent"><ExternalLink className="h-3.5 w-3.5" /></a>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {!g.isDefault && (
                <button
                  onClick={() => start(async () => { const r = await setDefaultGroupAction(g.id); if (r.error) setError(r.error); router.refresh(); })}
                  className="mt-4 text-xs font-semibold text-muted hover:text-accent"
                >
                  Make this the main group
                </button>
              )}
            </article>
          );
        })}

        <button onClick={() => setEditing("new")} className="group grid min-h-64 place-items-center rounded-3xl border-2 border-dashed border-line bg-surface/50 p-6 text-center transition hover:-translate-y-1 hover:border-accent hover:bg-accent-soft">
          <span>
            <Doodle name="team" size={56} className="mx-auto mb-2 group-hover:animate-wiggle" />
            <span className="block font-display text-lg font-bold">New profile group</span>
            <span className="text-sm text-muted">For a new ministry, event brand or channel family</span>
          </span>
        </button>
      </div>

      {editing && (
        <GroupDialog
          group={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}
    </>
  );
}

function GroupDialog({ group, onClose, onSaved }: { group?: ProfileGroup; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(group?.name ?? "");
  const [color, setColor] = useState(group?.color ?? PRESET_COLORS[2]);
  const [description, setDescription] = useState(group?.description ?? "");
  const [accounts, setAccounts] = useState<Record<string, { handle: string; url: string }>>(
    Object.fromEntries(PLAN_PLATFORMS.map((p) => {
      const a = group?.accounts.find((x) => x.platform === p.id);
      return [p.id, { handle: a?.handle ?? "", url: a?.url ?? "" }];
    })),
  );
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const res = await saveGroupAction({
        id: group?.id, name, color, description,
        accounts: Object.entries(accounts).filter(([, a]) => a.handle.trim()).map(([platform, a]) => ({ platform, handle: a.handle, url: a.url })),
      });
      if (res.error) setError(res.error);
      else onSaved();
    });

  const remove = () =>
    start(async () => {
      if (!group) return;
      const res = await deleteGroupAction(group.id);
      if (res.error) setError(res.error);
      else onSaved();
    });

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-ink/40 backdrop-blur-sm sm:place-items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={group ? "Edit profile group" : "New profile group"} onClick={(e) => e.stopPropagation()} className="max-h-[92dvh] w-full overflow-y-auto rounded-t-[2rem] bg-surface p-6 shadow-2xl animate-pop sm:max-w-2xl sm:rounded-[2rem]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">{group ? "Edit profile group" : "New profile group"}</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-surface-2 transition hover:rotate-90"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-4">
          {error && <p className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="g-name">Name</label>
              <input id="g-name" autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meeting God" />
            </div>
            <div>
              <label className="label" htmlFor="g-desc">Description</label>
              <input id="g-desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Prayer & worship channels" />
            </div>
          </div>
          <div>
            <span className="label">Colour</span>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_COLORS.map((c) => (
                <button type="button" key={c} aria-label={`Use colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
                  className={`h-9 w-9 rounded-full border-2 transition hover:scale-110 ${color === c ? "scale-110 border-ink" : "border-transparent"}`} style={{ background: c }} />
              ))}
              <label className="relative grid h-9 w-9 cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-dashed border-line text-xs font-bold text-muted" title="Custom colour">
                +<input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Custom colour" />
              </label>
            </div>
          </div>

          <div>
            <span className="label">This group&apos;s accounts</span>
            <p className="mb-2 text-xs text-muted">Add the handle or page name for each platform this group uses. Leave the rest blank. Accounts are connected for automatic posting in the next phase.</p>
            <div className="space-y-2">
              {PLAN_PLATFORMS.map((p) => (
                <div key={p.id} className="grid items-center gap-2 sm:grid-cols-[150px_1fr_1fr]">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <PlatformIcon id={p.id} size={16} /> {p.name}
                    {PLANNING_ONLY.includes(p) && <span className="rounded-full bg-surface-2 px-1.5 text-[10px] font-normal text-muted">manual</span>}
                  </span>
                  <input className="input py-2" placeholder="@handle or page name" value={accounts[p.id].handle} aria-label={`${p.name} handle`}
                    onChange={(e) => setAccounts((a) => ({ ...a, [p.id]: { ...a[p.id], handle: e.target.value } }))} />
                  <input className="input py-2" placeholder="https://… (optional)" value={accounts[p.id].url} aria-label={`${p.name} link`}
                    onChange={(e) => setAccounts((a) => ({ ...a, [p.id]: { ...a[p.id], url: e.target.value } }))} />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button onClick={save} disabled={pending} className="btn-primary"><Plus className="h-4 w-4" /> {pending ? "Saving…" : group ? "Save group" : "Create group"}</button>
            {group && !group.isDefault && (
              <button onClick={remove} disabled={pending} className="btn ml-auto text-danger hover:bg-danger-soft"><Trash2 className="h-4 w-4" /> Delete group</button>
            )}
          </div>
          {group && !group.isDefault && <p className="text-xs text-muted">Deleting a group moves its posts and plans to the main group.</p>}
        </div>
      </div>
    </div>
  );
}
