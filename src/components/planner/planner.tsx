"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarDays, GanttChartSquare, KanbanSquare, List, Plus, Sparkles, Pencil } from "lucide-react";
import type { Campaign, Member, PlanItem, PlanStatus } from "@/lib/types";
import { createDraftFromItemAction, movePlanItemAction } from "@/app/planner-actions";
import { Empty } from "../ui";
import { CampaignDialog, ItemDialog } from "./dialogs";
import { BoardView, CalendarView, ListView, TimelineView } from "./views";
import { NO_CAMPAIGN_COLOR, SORTS, sortItems, type SortKey, type View } from "./shared";

const VIEWS: { id: View; label: string; icon: typeof List }[] = [
  { id: "board", label: "Board", icon: KanbanSquare },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "timeline", label: "Timeline", icon: GanttChartSquare },
  { id: "list", label: "List", icon: List },
];

export function Planner({
  items: initialItems, campaigns, members, canPlan, canDeleteCampaign, aiEnabled, groups, defaultGroupId, initialCampaign, newOnDate,
}: {
  /** Open "new plan item" straight away for this publish date (from the calendar). */
  newOnDate?: string;
  initialCampaign?: string;
  groups: { id: string; name: string; color: string }[];
  defaultGroupId: string;
  items: PlanItem[];
  campaigns: Campaign[];
  members: Member[];
  canPlan: boolean;
  canDeleteCampaign: boolean;
  aiEnabled: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [items, setItems] = useState(initialItems);
  const [syncedFrom, setSyncedFrom] = useState(initialItems);
  if (syncedFrom !== initialItems) { setSyncedFrom(initialItems); setItems(initialItems); }

  const [view, setView] = useState<View>("board");
  const [sort, setSort] = useState<SortKey>("publishDate");
  const [campaignFilter, setCampaignFilter] = useState<string | "all" | "none">(
    initialCampaign && campaigns.some((c) => c.id === initialCampaign) ? initialCampaign : "all",
  );
  const [editing, setEditing] = useState<{ item?: PlanItem; defaults?: Partial<PlanItem> } | null>(
    newOnDate && canPlan ? { defaults: { publishDate: newOnDate } } : null,
  );
  const [editingCampaign, setEditingCampaign] = useState<{ campaign?: Campaign } | null>(null);

  const visible = useMemo(() => {
    const filtered = items.filter((i) =>
      campaignFilter === "all" ? true : campaignFilter === "none" ? !i.campaignId : i.campaignId === campaignFilter,
    );
    return sortItems(filtered, sort, members);
  }, [items, campaignFilter, sort, members]);

  const refresh = () => router.refresh();
  const open = (item: PlanItem) => setEditing({ item });
  const add = (defaults?: Partial<PlanItem>) =>
    setEditing({ defaults: { campaignId: campaignFilter !== "all" && campaignFilter !== "none" ? campaignFilter : undefined, ...defaults } });
  const makePost = (item: PlanItem) => startTransition(async () => { await createDraftFromItemAction(item.id); });
  const move = (id: string, status: PlanStatus) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, status } : i)));
    startTransition(async () => { await movePlanItemAction(id, status); refresh(); });
  };

  const counts = (id: string | "none") => items.filter((i) => (id === "none" ? !i.campaignId : i.campaignId === id)).length;

  return (
    <div className="space-y-5">
      {/* Campaigns */}
      <aside className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 pr-1">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-muted">Campaigns</h2>
          {canPlan && (
            <button onClick={() => setEditingCampaign({})} className="grid h-8 w-8 place-items-center rounded-full bg-lime text-lime-ink transition hover:rotate-90" aria-label="New campaign">
              <Plus className="h-4 w-4" strokeWidth={3} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {[{ id: "all", name: "All content", color: "conic-gradient(#6c63ff, #ddf24c, #c79bf2, #ff7a59, #6c63ff)", count: items.length }, ...campaigns.map((c) => ({ id: c.id, name: c.name, color: c.color, count: counts(c.id) })), { id: "none", name: "No campaign", color: NO_CAMPAIGN_COLOR, count: counts("none") }].map((c) => {
            const active = campaignFilter === c.id;
            const camp = campaigns.find((x) => x.id === c.id);
            return (
              <div key={c.id} className={`group flex shrink-0 items-center gap-1 rounded-full border-2 py-1.5 pr-1.5 pl-3 transition ${active ? "border-accent bg-accent-soft" : "border-transparent bg-surface hover:-translate-y-0.5 hover:border-line"}`}>
                <button onClick={() => setCampaignFilter(c.id)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left text-sm font-semibold">
                  <span className="h-4 w-4 shrink-0 rounded-full ring-2 ring-surface" style={{ background: c.color }} />
                  <span className="max-w-48 truncate">{c.name}</span>
                  <span className="ml-auto rounded-full bg-surface-2 px-2 text-xs text-muted">{c.count}</span>
                </button>
                {camp && canPlan && (
                  <button onClick={() => setEditingCampaign({ campaign: camp })} aria-label={`Edit ${camp.name}`} className="grid h-7 w-7 place-items-center rounded-full text-muted opacity-0 transition hover:bg-surface-2 group-hover:opacity-100 focus:opacity-100 pointer-coarse:h-10 pointer-coarse:w-10 pointer-coarse:opacity-100">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {canPlan && (
          <Link href="/planner/import" title={aiEnabled ? "Upload meeting minutes and get dated content placeholders" : "Set up the free AI key to turn minutes into plans"} className="group ml-auto hidden items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:-translate-y-0.5 sm:flex">
            <Sparkles className="h-4 w-4 group-hover:animate-wiggle" /> Plan from minutes
          </Link>
        )}
      </aside>

      {/* Main */}
      <section className="min-w-0">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="flex rounded-full border border-line bg-surface p-1 shadow-soft" role="tablist" aria-label="View">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                role="tab"
                aria-selected={view === v.id}
                onClick={() => setView(v.id)}
                className={`group flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition ${view === v.id ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}
              >
                <v.icon className="h-4 w-4 group-hover:animate-wiggle" /> <span className="hidden sm:inline">{v.label}</span>
              </button>
            ))}
          </div>
          {(view === "board" || view === "list") && (
            <label className="flex items-center gap-2 text-sm text-muted">
              Sort by
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="input w-auto py-1.5">
                {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          )}
          <div className="ml-auto flex gap-2">
            {canPlan && (
              <Link href="/planner/import" className="btn-ghost sm:hidden"><Sparkles className="h-4 w-4" /> From minutes</Link>
            )}
            {canPlan && <button onClick={() => add()} className="btn-primary"><Plus className="h-4 w-4" strokeWidth={3} /> Add item</button>}
          </div>
        </div>

        {items.length === 0 ? (
          <Empty title="Let's plan some content" doodle="compass">
            Create a campaign for an upcoming event, then add plan items manually during your meeting, or upload the meeting minutes and let the planner draft them for you.
          </Empty>
        ) : (
          <div key={view} className="animate-rise">
            {view === "board" && <BoardView items={visible} campaigns={campaigns} members={members} onOpen={open} onMakePost={makePost} onMove={move} />}
            {view === "calendar" && <CalendarView items={visible} campaigns={campaigns} onOpen={open} onAddOn={(d) => canPlan && add({ publishDate: d })} />}
            {view === "timeline" && <TimelineView items={visible} campaigns={campaigns} members={members} onOpen={open} />}
            {view === "list" && (visible.length ? <ListView items={visible} campaigns={campaigns} members={members} onOpen={open} onMakePost={makePost} /> : <Empty doodle="search">Nothing in this campaign yet.</Empty>)}
          </div>
        )}
      </section>

      {editing && (
        <ItemDialog
          item={editing.item}
          defaults={editing.defaults}
          campaigns={campaigns}
          members={members}
          canDelete={canPlan}
          groups={groups}
          defaultGroupId={defaultGroupId}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
      {editingCampaign && (
        <CampaignDialog
          campaign={editingCampaign.campaign}
          campaigns={campaigns}
          itemCount={editingCampaign.campaign ? counts(editingCampaign.campaign.id) : 0}
          canDelete={canDeleteCampaign}
          groups={groups}
          defaultGroupId={defaultGroupId}
          onClose={() => setEditingCampaign(null)}
          onSaved={(id) => { refresh(); if (id) setCampaignFilter(id); else setCampaignFilter("all"); }}
        />
      )}
    </div>
  );
}
