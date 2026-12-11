"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

/** What a form's server action returns: an error to show next to the form, or a short success note. */
export type ActionResult = { error?: string; ok?: string } | undefined;
type Action = (prev: ActionResult, formData: FormData) => Promise<ActionResult>;

/** Our submits go through startTransition (not the form's action), so useFormStatus can't see them. */
const Pending = createContext(false);

/**
 * A form for a server action that returns `{ error }` / `{ ok }` instead of throwing: the message
 * shows inline under the form. Put a <SubmitButton> inside for a "Saving…" label while it runs.
 *
 * React resets a form after its `action` runs, which would wipe what someone typed when the action
 * comes back with an error. So the submit is caught here and sent without the reset; the fields are
 * only cleared after a success when `resetOnSuccess` is set (e.g. an invite or comment box).
 */
export function ActionForm({
  action, children, className, messageClassName = "text-sm", id, resetOnSuccess,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  messageClassName?: string;
  id?: string;
  /** Clear the fields after a submit that didn't return an error. */
  resetOnSuccess?: boolean;
}) {
  // `n` changes on every finished submit, so "succeeded again with the same (empty) result" is still noticed.
  const [state, dispatch, pending] = useActionState(
    async (prev: { result: ActionResult; n: number }, formData: FormData) => ({ result: await action(prev.result, formData), n: prev.n + 1 }),
    { result: undefined, n: 0 },
  );
  const form = useRef<HTMLFormElement>(null);
  const result = state.result;

  useEffect(() => {
    if (resetOnSuccess && state.n > 0 && !state.result?.error) form.current?.reset();
  }, [state, resetOnSuccess]);

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | HTMLInputElement | null;
    // A button with its own formAction runs that action instead: leave it to React.
    if (submitter?.hasAttribute("formaction")) return;
    e.preventDefault();
    const data = new FormData(e.currentTarget, submitter);
    startTransition(() => dispatch(data));
  };

  return (
    <form ref={form} action={dispatch} onSubmit={onSubmit} className={className} id={id} aria-busy={pending || undefined}>
      <Pending.Provider value={pending}>{children}</Pending.Provider>
      {result?.error && <p role="alert" className={`basis-full text-danger ${messageClassName}`}>{result.error}</p>}
      {result?.ok && <p role="status" className={`basis-full text-ok ${messageClassName}`}>{result.ok}</p>}
    </form>
  );
}

/** A submit button that says what it's doing while its form is being sent. */
export function SubmitButton({
  children, pendingLabel, className = "btn-primary", name, value, formAction, disabled,
}: {
  children: React.ReactNode;
  /** Shown while the form is being sent, e.g. "Saving…". */
  pendingLabel?: React.ReactNode;
  className?: string;
  name?: string;
  value?: string;
  formAction?: (formData: FormData) => void | Promise<void>;
  disabled?: boolean;
}) {
  const status = useFormStatus();
  const sending = useContext(Pending);
  const pending = status.pending || sending;
  return (
    <button type="submit" className={className} name={name} value={value} formAction={formAction} disabled={disabled || pending} aria-busy={pending || undefined}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
