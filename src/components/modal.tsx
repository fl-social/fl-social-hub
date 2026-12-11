"use client";

import { useEffect, useId, useRef } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

const SIZES = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl" } as const;

/**
 * One shared dialog on the native <dialog> element: showModal() keeps keyboard focus inside,
 * Esc and a click on the backdrop close it, and focus goes back to whatever opened it.
 * On phones it slides up from the bottom like a sheet.
 */
export function Modal({
  open = true, title, label, onClose, children, size = "md", className = "", bare,
}: {
  open?: boolean;
  /** Shown as the heading; also names the dialog for screen readers. */
  title: React.ReactNode;
  /** Accessible name when the title isn't plain text. */
  label?: string;
  onClose: () => void;
  children: React.ReactNode;
  size?: keyof typeof SIZES;
  className?: string;
  /** No heading row or padding: the children bring their own (give `label` then). */
  bare?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const pressedBackdrop = useRef(false);
  const generatedId = useId();
  // A plain-text title names the dialog directly, so server and browser never disagree on a generated id.
  const textTitle = typeof title === "string" ? title : undefined;
  const titleId = label || textTitle ? undefined : generatedId;
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!d.open) {
      d.showModal();
      // showModal() would focus the close button; start on the first field (or a [data-autofocus] element) instead.
      const first = d.querySelector<HTMLElement>("[data-autofocus]")
        ?? d.querySelector<HTMLElement>("[data-modal-body] :is(input:not([type=hidden]):not([type=color]):not([disabled]), textarea, select)");
      first?.focus();
    }
    // Runs when `open` turns false and when unmounted while open (the usual `{x && <Modal/>}` pattern).
    return () => {
      if (d.open) d.close();
      const el = returnTo.current;
      returnTo.current = null;
      if (el && el.isConnected) el.focus();
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-label={label ?? textTitle}
      onCancel={(e) => { e.preventDefault(); closeRef.current(); }}
      onMouseDown={(e) => { pressedBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (pressedBackdrop.current && e.target === e.currentTarget) closeRef.current(); pressedBackdrop.current = false; }}
      className={`mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-full overflow-visible border-0 bg-transparent p-0 text-ink backdrop:bg-ink/40 backdrop:backdrop-blur-sm sm:my-auto ${SIZES[size]}`}
    >
      {bare ? (
        <div data-modal-body className={`max-h-[92dvh] overflow-y-auto rounded-t-[2rem] bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl animate-pop sm:rounded-[2rem] sm:pb-0 ${className}`}>
          {children}
        </div>
      ) : (
        <div className={`max-h-[92dvh] overflow-y-auto rounded-t-[2rem] bg-surface p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl animate-pop sm:rounded-[2rem] sm:pb-6 ${className}`}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id={titleId} className="flex min-w-0 items-center gap-2 text-2xl font-extrabold">{title}</h2>
            <button type="button" onClick={() => closeRef.current()} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2 transition hover:rotate-90">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div data-modal-body>{children}</div>
        </div>
      )}
    </dialog>
  );
}

/** A Modal whose open state lives in the URL (server pages): closing goes to `closeHref`. */
export function RouteModal({ closeHref, label, children, size = "md", className }: { closeHref: string; label: string; children: React.ReactNode; size?: keyof typeof SIZES; className?: string }) {
  const router = useRouter();
  return (
    <Modal bare title={label} label={label} size={size} className={className} onClose={() => router.push(closeHref, { scroll: false })}>
      {children}
    </Modal>
  );
}
