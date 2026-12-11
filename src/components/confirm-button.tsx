"use client";

import { useRef, useState } from "react";
import { Modal } from "./modal";

type FormAction = string | ((formData: FormData) => void | Promise<void>);

/**
 * A button that asks "Are you sure?" first.
 * - Inside a <form> (server actions too): on confirm it submits that form, optionally with its own
 *   `formAction`, `name` and `value`, exactly as if the button itself had been pressed.
 * - Outside a form: pass `onConfirm`.
 */
export function ConfirmButton({
  children, className = "btn", title = "Are you sure?", message, confirmLabel = "Yes, continue", cancelLabel = "Cancel",
  danger, onConfirm, formAction, name, value, disabled, ariaLabel, buttonTitle,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for deletes and other things that can't be undone. */
  danger?: boolean;
  onConfirm?: () => void;
  formAction?: FormAction;
  name?: string;
  value?: string;
  disabled?: boolean;
  ariaLabel?: string;
  buttonTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const submitter = useRef<HTMLButtonElement>(null);

  const confirm = () => {
    setOpen(false);
    if (onConfirm) { onConfirm(); return; }
    const form = trigger.current?.closest("form");
    if (!form) return;
    // Let the dialog close (and hand focus back) before the form goes.
    requestAnimationFrame(() => form.requestSubmit(submitter.current ?? undefined));
  };

  return (
    <>
      <button ref={trigger} type="button" className={className} disabled={disabled} aria-label={ariaLabel} title={buttonTitle} onClick={() => setOpen(true)}>
        {children}
      </button>
      {!onConfirm && (
        // The real submitter: hidden, so only the confirm step can press it.
        <button ref={submitter} type="submit" hidden tabIndex={-1} aria-hidden name={name} value={value} formAction={formAction} />
      )}
      {open && (
        <Modal title={title} onClose={() => setOpen(false)} size="sm">
          {message && <div className="text-sm text-muted">{message}</div>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" data-autofocus className="btn-ghost" onClick={() => setOpen(false)}>{cancelLabel}</button>
            <button type="button" className={danger ? "btn-danger" : "btn-primary"} onClick={confirm}>{confirmLabel}</button>
          </div>
        </Modal>
      )}
    </>
  );
}
