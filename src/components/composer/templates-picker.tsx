"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { BookmarkPlus, ChevronDown } from "lucide-react";
import { listTemplatesAction, saveTemplateAction, type TemplateFormState } from "@/app/template-actions";
import { TEMPLATE_KINDS, type TemplateKind, type TemplateView } from "./template-kinds";
import { insertAt } from "./utils";

/** Read fresh each time the menu opens, so templates added elsewhere show up. */
const load = () => listTemplatesAction().catch(() => [] as TemplateView[]);

/**
 * "Templates" menu next to a caption box: insert a saved snippet, hashtag set or caption at the cursor
 * (or add it to the end), or save the current caption as a new template.
 */
export function TemplatesPicker({
  textarea, value, onChange, groupId,
}: {
  textarea: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (next: string) => void;
  groupId: string;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<TemplateView[] | null>(null);
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    load().then((t) => live && setItems(t));
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { live = false; document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const use = (t: TemplateView, how: "cursor" | "append") => {
    const { next, cursor } = insertAt(textarea.current, value, t.text, how);
    onChange(next);
    setOpen(false);
    requestAnimationFrame(() => {
      const el = textarea.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(cursor, cursor);
    });
  };

  const shown = (items ?? []).filter((t) => !t.groupId || t.groupId === groupId);

  return (
    <div ref={box} className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}
        className="pill border-2 border-line bg-surface py-1 transition hover:-translate-y-0.5 hover:border-accent hover:text-accent">
        Templates <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-3xl border border-line bg-surface p-3 shadow-soft animate-pop">
          {items === null ? (
            <p className="p-3 text-sm text-muted">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="p-2 text-sm text-muted">No templates yet. Save the lines you type every week (service times, giving link, ministry hashtags) and add them here in one click.</p>
          ) : (
            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {TEMPLATE_KINDS.map((k) => {
                const list = shown.filter((t) => t.kind === k.id);
                if (!list.length) return null;
                return (
                  <div key={k.id}>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{k.plural}</p>
                    <ul className="space-y-1">
                      {list.map((t) => (
                        <li key={t.id} className="rounded-2xl bg-surface-2 p-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold">{t.name}</span>
                            <span className="flex shrink-0 gap-1">
                              <button type="button" onClick={() => use(t, "cursor")} className="rounded-full px-2 py-1 text-xs font-semibold text-accent hover:bg-accent-soft">Insert</button>
                              <button type="button" onClick={() => use(t, "append")} className="rounded-full px-2 py-1 text-xs font-semibold text-accent hover:bg-accent-soft">Add to end</button>
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-muted">{t.text}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-3 border-t border-line pt-3">
            {saving ? (
              <SaveForm text={value} groupId={groupId} onDone={(t) => { setSaving(false); if (t) { load().then(setItems); } }} />
            ) : (
              <div className="flex items-center justify-between gap-2">
                <button type="button" disabled={!value.trim()} onClick={() => setSaving(true)} className="flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline disabled:opacity-50 disabled:no-underline">
                  <BookmarkPlus className="h-4 w-4" /> Save this caption as a template
                </button>
                <Link href="/templates" target="_blank" className="text-xs text-muted hover:text-ink hover:underline">Manage</Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Not a nested <form> (the composer is one): sends the fields to the server action directly. */
function SaveForm({ text, groupId, onDone }: { text: string; groupId: string; onDone: (saved?: TemplateView) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<TemplateKind>("snippet");
  const [onlyGroup, setOnlyGroup] = useState(false);
  const [state, save, pending] = useActionState<TemplateFormState, FormData>(saveTemplateAction, undefined);

  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => { if (state?.saved) done.current(state.saved); }, [state]);

  const submit = () => {
    const fd = new FormData();
    fd.set("name", name);
    fd.set("kind", kind);
    fd.set("text", text);
    if (onlyGroup) fd.set("groupId", groupId);
    startTransition(() => save(fd));
  };

  return (
    <div className="space-y-2" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); submit(); } }}>
      <label className="label" htmlFor="tpl-name">Template name</label>
      <input id="tpl-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="input" placeholder="e.g. Sunday service times" />
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Template type">
        {TEMPLATE_KINDS.map((k) => (
          <button type="button" key={k.id} role="radio" aria-checked={kind === k.id} title={k.hint} onClick={() => setKind(k.id)}
            className={`rounded-full border-2 px-2.5 py-1 text-xs font-semibold ${kind === k.id ? "border-accent bg-accent-soft text-accent" : "border-line"}`}>{k.label}</button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={onlyGroup} onChange={(e) => setOnlyGroup(e.target.checked)} /> Only for this profile group
      </label>
      {state?.error && <p role="alert" className="text-xs text-danger">{state.error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost py-1.5" onClick={() => onDone()}>Cancel</button>
        <button type="button" className="btn-primary py-1.5" disabled={pending || !name.trim()} onClick={submit}>{pending ? "Saving…" : "Save template"}</button>
      </div>
    </div>
  );
}
