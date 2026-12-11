"use client";

import { useActionState, useEffect, useState } from "react";
import { saveTemplateAction, deleteTemplateAction, type TemplateFormState } from "@/app/template-actions";
import { ConfirmButton } from "@/components/confirm-button";
import { TEMPLATE_KINDS, type TemplateView } from "@/components/composer/template-kinds";

type Group = { id: string; name: string };

/** Add a template (no `template`) or edit one. */
export function TemplateForm({ template, groups, onDone }: { template?: TemplateView; groups: Group[]; onDone?: () => void }) {
  const [state, action, pending] = useActionState<TemplateFormState, FormData>(saveTemplateAction, undefined);
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (!state?.saved) return;
    if (template) onDone?.();
    else setKey((k) => k + 1); // clear the "new" form
  }, [state, template, onDone]);

  return (
    <form key={key} action={action} className="space-y-3">
      {template && <input type="hidden" name="id" value={template.id} />}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div>
          <label className="label" htmlFor={`name-${template?.id ?? "new"}`}>Name</label>
          <input id={`name-${template?.id ?? "new"}`} name="name" required maxLength={80} defaultValue={template?.name} className="input" placeholder="e.g. Sunday service times" />
        </div>
        <div>
          <label className="label" htmlFor={`kind-${template?.id ?? "new"}`}>Type</label>
          <select id={`kind-${template?.id ?? "new"}`} name="kind" defaultValue={template?.kind ?? "snippet"} className="input">
            {TEMPLATE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`text-${template?.id ?? "new"}`}>Text</label>
        <textarea id={`text-${template?.id ?? "new"}`} name="text" required rows={4} maxLength={5000} defaultValue={template?.text} className="input resize-y"
          placeholder={"Join us this Sunday at 7am, 9am and 11am.\nFirst Love Center, Accra · Everyone welcome"} />
      </div>
      {groups.length > 1 && (
        <div>
          <label className="label" htmlFor={`group-${template?.id ?? "new"}`}>Offer it in</label>
          <select id={`group-${template?.id ?? "new"}`} name="groupId" defaultValue={template?.groupId ?? ""} className="input">
            <option value="">Every profile group</option>
            {groups.map((g) => <option key={g.id} value={g.id}>Only {g.name}</option>)}
          </select>
        </div>
      )}
      {state?.error && <p role="alert" className="rounded-2xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.saved && !template && <p role="status" className="text-sm text-ok">Saved. It&apos;s in the Templates menu in the composer now.</p>}
      <div className="flex justify-end gap-2">
        {onDone && <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>}
        <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : template ? "Save changes" : "Add template"}</button>
      </div>
    </form>
  );
}

export function TemplateRow({ template, groups, groupName, author }: { template: TemplateView; groups: Group[]; groupName?: string; author: string }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <li className="card p-4"><TemplateForm template={template} groups={groups} onDone={() => setEditing(false)} /></li>;
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{template.name}</p>
          <p className="text-xs text-muted">{groupName ? `Only ${groupName}` : "Every group"} · by {author}</p>
        </div>
        {template.canEdit && (
          <div className="flex gap-2">
            <button type="button" className="btn-ghost py-1.5" onClick={() => setEditing(true)}>Edit</button>
            <form action={deleteTemplateAction}>
              <input type="hidden" name="id" value={template.id} />
              <ConfirmButton className="btn-ghost py-1.5 text-danger" danger title="Delete this template?" confirmLabel="Delete"
                message={<>&ldquo;{template.name}&rdquo; will be removed for everyone. Posts that already use the text keep it.</>}>
                Delete
              </ConfirmButton>
            </form>
          </div>
        )}
      </div>
      <p className="mt-2 whitespace-pre-line break-words rounded-2xl bg-surface-2 p-3 text-sm">{template.text}</p>
    </li>
  );
}
