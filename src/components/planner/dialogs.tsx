"use client";

import { displayName } from "@/lib/member-name";
import { useState, useTransition } from "react";
import { Trash2, FilePlus2, ExternalLink, GitMerge as Merge } from "lucide-react";
import { Modal } from "../modal";
import { ConfirmButton } from "../confirm-button";
import Link from "next/link";
import { PLATFORMS, PLANNING_ONLY } from "@/lib/platforms";
import { PLAN_STATUSES, type Campaign, type Member, type PlanItem, type PlanStatus } from "@/lib/types";
import {
  createDraftFromItemAction, deleteCampaignAction, deletePlanItemAction, mergeCampaignAction, saveCampaignAction, savePlanItemAction,
} from "@/app/planner-actions";
import { PlatformIcon } from "../ui";
import { PRESET_COLORS } from "./shared";

type GroupOpt = { id: string; name: string; color: string };

function GroupSelect({ groups, value, onChange, id }: { groups: GroupOpt[]; value: string; onChange: (v: string) => void; id: string }) {
  if (groups.length < 2) return null;
  return (
    <div>
      <label className="label" htmlFor={id}>Profile group</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </div>
  );
}

export function ItemDialog({
  item, campaigns, members, defaults, canDelete, onClose, onSaved, groups, defaultGroupId,
}: {
  groups: GroupOpt[];
  defaultGroupId: string;
  item?: PlanItem;
  campaigns: Campaign[];
  members: Member[];
  defaults?: Partial<PlanItem>;
  canDelete: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const base = { ...defaults, ...item };
  const [title, setTitle] = useState(base.title ?? "");
  const [notes, setNotes] = useState(base.notes ?? "");
  const [campaignId, setCampaignId] = useState(base.campaignId ?? "");
  const [platforms, setPlatforms] = useState<string[]>(base.platforms ?? []);
  const [publishDate, setPublishDate] = useState(base.publishDate ?? "");
  const [dueDate, setDueDate] = useState(base.dueDate ?? "");
  const [assignee, setAssignee] = useState(base.assignee ?? "");
  const [status, setStatus] = useState<PlanStatus>(base.status ?? "planned");
  const [groupId, setGroupId] = useState(base.groupId ?? defaultGroupId);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const res = await savePlanItemAction({ id: item?.id, title, notes, campaignId, platforms, publishDate, dueDate, assignee, status, groupId });
      if (res.error) setError(res.error);
      else { onSaved(); onClose(); }
    });

  return (
    <Modal title={item ? "Edit plan item" : "New plan item"} onClose={onClose}>
      <div className="space-y-4">
        {error && <p className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
        <div>
          <label className="label" htmlFor="pi-title">What&apos;s the content?</label>
          <input id="pi-title" autoFocus className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Testimony reel from Sunday" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="pi-campaign">Campaign</label>
            <select id="pi-campaign" className="input" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
              <option value="">No campaign</option>
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="pi-status">Status</label>
            <select id="pi-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as PlanStatus)}>
              {PLAN_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="pi-publish">Publish date {item && <span className="font-normal normal-case tracking-normal">(move to…)</span>}</label>
            <input id="pi-publish" type="date" className="input" value={publishDate} onChange={(e) => setPublishDate(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="pi-due">Ready by (due)</label>
            <input id="pi-due" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        </div>
        {!campaignId && <GroupSelect id="pi-group" groups={groups} value={groupId} onChange={setGroupId} />}
        <div>
          <label className="label" htmlFor="pi-assignee">Assignee</label>
          <select id="pi-assignee" className="input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Unassigned</option>
            {members.map((m) => <option key={m.id} value={m.id}>{displayName(m)}{m.team ? ` · ${m.team}` : ""}</option>)}
          </select>
        </div>
        <div>
          <span className="label">Platforms</span>
          <div className="flex flex-wrap gap-2">
            {[...PLATFORMS, ...PLANNING_ONLY].map((p) => {
              const on = platforms.includes(p.id);
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setPlatforms((ps) => (on ? ps.filter((x) => x !== p.id) : [...ps, p.id]))}
                  aria-pressed={on}
                  className={`pill border-2 py-1.5 transition hover:-translate-y-0.5 ${on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface"}`}
                >
                  <PlatformIcon id={p.id} size={13} /> {p.name}
                  {PLANNING_ONLY.includes(p) && <span className="rounded-full bg-surface-2 px-1.5 text-[10px] text-muted">manual</span>}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-muted">&ldquo;Manual&rdquo; platforms are for planning only; the team posts on them by hand.</p>
        </div>
        <div>
          <label className="label" htmlFor="pi-notes">Notes / brief</label>
          <textarea id="pi-notes" rows={3} className="input resize-y" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Key message, scripture, who to feature…" />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button onClick={save} disabled={pending} className="btn-primary">{pending ? "Saving…" : "Save"}</button>
          {item && !item.postId && (
            <form action={createDraftFromItemAction.bind(null, item.id)}>
              <button className="btn-lime"><FilePlus2 className="h-4 w-4" /> Make post from this</button>
            </form>
          )}
          {item?.postId && (
            <Link href={`/posts/${item.postId}`} className="btn-lime"><ExternalLink className="h-4 w-4" /> Open draft post</Link>
          )}
          {item && canDelete && (
            <ConfirmButton
              danger
              disabled={pending}
              title="Delete this plan item?"
              message={`"${item.title}" will be removed from the plan. A post already made from it stays.`}
              confirmLabel="Delete item"
              onConfirm={() => start(async () => { await deletePlanItemAction(item.id); onSaved(); onClose(); })}
              className="btn ml-auto text-danger hover:bg-danger-soft"
            >
              <Trash2 className="h-4 w-4" /> Delete
            </ConfirmButton>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function CampaignDialog({
  campaign, campaigns = [], itemCount = 0, canDelete, onClose, onSaved, groups, defaultGroupId,
}: {
  campaign?: Campaign;
  /** All campaigns, for "Merge into…". */
  campaigns?: Campaign[];
  /** Plan items in this campaign. */
  itemCount?: number;
  canDelete: boolean;
  onClose: () => void;
  onSaved: (id?: string) => void;
  groups: GroupOpt[];
  defaultGroupId: string;
}) {
  const [groupId, setGroupId] = useState(campaign?.groupId ?? defaultGroupId);
  const [name, setName] = useState(campaign?.name ?? "");
  const [color, setColor] = useState(campaign?.color ?? PRESET_COLORS[0]);
  const [description, setDescription] = useState(campaign?.description ?? "");
  const [startDate, setStartDate] = useState(campaign?.startDate ?? "");
  const [endDate, setEndDate] = useState(campaign?.endDate ?? "");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const res = await saveCampaignAction({ id: campaign?.id, name, color, description, startDate, endDate, groupId });
      if (res.error) setError(res.error);
      else { onSaved(res.id); onClose(); }
    });

  return (
    <Modal title={campaign ? "Edit campaign" : "New campaign"} onClose={onClose}>
      <div className="space-y-4">
        {error && <p className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
        <div>
          <label className="label" htmlFor="c-name">Campaign / event name</label>
          <input id="c-name" autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Christmas Convention 2026" />
        </div>
        <GroupSelect id="c-group" groups={groups} value={groupId} onChange={setGroupId} />
        <div>
          <span className="label">Colour</span>
          <div className="flex flex-wrap items-center gap-2">
            {PRESET_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                aria-label={`Use colour ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={`h-9 w-9 rounded-full border-2 transition hover:scale-110 ${color === c ? "scale-110 border-ink" : "border-transparent"}`}
                style={{ background: c }}
              />
            ))}
            <label className="relative grid h-9 w-9 cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-dashed border-line text-xs font-bold text-muted" title="Custom colour">
              +
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Custom colour" />
            </label>
            <span className="pill ml-1 font-mono" style={{ background: color, color: "#fff", textShadow: "0 0 2px rgb(0 0 0 / .5)" }}>{color}</span>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="c-start">Starts</label>
            <input id="c-start" type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="c-end">Ends</label>
            <input id="c-end" type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="c-desc">Description</label>
          <textarea id="c-desc" rows={2} className="input resize-y" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="flex items-center gap-2 pt-1">
          <button onClick={save} disabled={pending} className="btn-primary">{pending ? "Saving…" : "Save campaign"}</button>
          {campaign && canDelete && (
            <ConfirmButton
              danger
              disabled={pending}
              title="Delete this campaign?"
              message={`"${campaign.name}" will be deleted. Its plan items stay, just without a campaign.`}
              confirmLabel="Delete campaign"
              onConfirm={() => start(async () => { await deleteCampaignAction(campaign.id); onSaved(); onClose(); })}
              className="btn ml-auto text-danger hover:bg-danger-soft"
            >
              <Trash2 className="h-4 w-4" /> Delete campaign
            </ConfirmButton>
          )}
        </div>
        {campaign && <p className="text-xs text-muted">Deleting a campaign keeps its plan items; they just won&apos;t belong to a campaign any more.</p>}
        {campaign && canDelete && (
          <MergeCampaign
            campaign={campaign}
            itemCount={itemCount}
            // Merging only works within one profile group.
            targets={campaigns.filter((c) => c.id !== campaign.id && (!c.groupId || !campaign.groupId || c.groupId === campaign.groupId))}
            disabled={pending}
            onMerged={(id) => { onSaved(id); onClose(); }}
          />
        )}
      </div>
    </Modal>
  );
}

/** "Merge into…": moves this campaign's plan items (and their posts) and linked events to another, then deletes this one. */
function MergeCampaign({ campaign, itemCount, targets, disabled, onMerged }: { campaign: Campaign; itemCount: number; targets: Campaign[]; disabled: boolean; onMerged: (id: string) => void }) {
  const [into, setInto] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (!targets.length) return null;
  const target = targets.find((c) => c.id === into);
  const merge = () => start(async () => {
    const r = await mergeCampaignAction(campaign.id, into);
    if (r.error) setError(r.error); else onMerged(into);
  });
  return (
    <div className="rounded-2xl border border-line p-3">
      <label className="label" htmlFor="c-merge">Merge into another campaign</label>
      {error && <p role="alert" className="mb-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <select id="c-merge" className="input w-auto min-w-0 flex-1" value={into} onChange={(e) => { setInto(e.target.value); setError(undefined); }}>
          <option value="">Choose a campaign…</option>
          {targets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <ConfirmButton
          danger
          disabled={disabled || pending || !target}
          title={target ? `Merge into ${target.name}?` : "Merge campaigns?"}
          message={target && `${itemCount} plan item${itemCount === 1 ? "" : "s"} (and the posts made from them) and any linked event move to "${target.name}". Then "${campaign.name}" is deleted. This can't be undone.`}
          confirmLabel="Merge"
          onConfirm={merge}
          className="btn-ghost"
        >
          <Merge className="h-4 w-4" /> {pending ? "Merging…" : "Merge"}
        </ConfirmButton>
      </div>
      <p className="mt-1.5 text-xs text-muted">Handy when the same event ended up with two campaigns.</p>
    </div>
  );
}
