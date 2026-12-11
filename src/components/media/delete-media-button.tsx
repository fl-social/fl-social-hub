"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmButton } from "../confirm-button";
import { deleteMediaAction } from "@/app/media-actions";

/** Delete for one library item. The server refuses if a scheduled or waiting post still uses it. */
export function DeleteMediaButton({ id, name, inDrive }: { id: string; name: string; inDrive: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ error?: string; info?: string }>();

  const remove = () => start(async () => {
    const r = await deleteMediaAction(id);
    if (r.error) { setNote({ error: r.error }); return; }
    if (r.driveNote) setNote({ info: r.driveNote });
    router.refresh();
  });

  return (
    <>
      <ConfirmButton
        danger
        disabled={pending}
        onConfirm={remove}
        title="Delete this file?"
        message={
          <>
            &ldquo;{name}&rdquo; comes out of the media library for everyone, and drafts using it lose it.
            {inDrive ? " The file goes to the Google Drive bin, where an admin can restore it for 30 days." : ""}
          </>
        }
        confirmLabel="Delete file"
        ariaLabel={`Delete ${name}`}
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-danger pointer-coarse:py-1.5"
      >
        <Trash2 className="h-3.5 w-3.5" /> {pending ? "Deleting…" : "Delete"}
      </ConfirmButton>
      {note?.error && <p role="alert" className="mt-1 rounded-xl bg-danger-soft px-2 py-1 text-xs text-danger">{note.error}</p>}
      {note?.info && <p role="status" className="mt-1 rounded-xl bg-warn-soft px-2 py-1 text-xs text-warn">{note.info}</p>}
    </>
  );
}
