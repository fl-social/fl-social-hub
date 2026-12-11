"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Draft } from "./utils";

type Stored = { savedAt: string; draft: Draft };

/**
 * Keeps an unsaved copy of the composer in this browser (localStorage) every few seconds while there are
 * changes, offers it back next time, and warns before leaving the page with unsaved changes.
 * The copy is cleared once the post saves.
 */
export function useDraftAutosave({
  key, draft, serverUpdatedAt, pending, error, ready = true,
}: {
  key: string;
  draft: Draft;
  /** When the post was last saved on the server; an older local copy is thrown away. */
  serverUpdatedAt?: string;
  pending: boolean;
  error?: string;
  /** False while the form is still filling itself in from the server; those changes aren't "unsaved". */
  ready?: boolean;
}) {
  const json = JSON.stringify(draft);
  const [baseline, setBaseline] = useState(json);
  const initial = useRef(json);
  const submitted = useRef(false);
  const wasPending = useRef(false);
  const [offer, setOffer] = useState<Stored | null>(null);
  const dirty = ready && json !== baseline;
  useEffect(() => { if (!ready) setBaseline(json); }, [ready, json]);

  const clear = useCallback(() => { try { localStorage.removeItem(key); } catch { /* private mode */ } }, [key]);

  // A copy left from last time?
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const s = JSON.parse(raw) as Stored;
      const stale = serverUpdatedAt && s.savedAt <= serverUpdatedAt;
      if (!s?.draft || stale || JSON.stringify(s.draft) === initial.current) { localStorage.removeItem(key); return; }
      setOffer(s);
    } catch { /* unreadable: ignore */ }
  }, [key, serverUpdatedAt]);

  // Save a copy a couple of seconds after each change (not while the restore question is open).
  useEffect(() => {
    if (!dirty || offer || submitted.current) return;
    const t = setTimeout(() => {
      try { localStorage.setItem(key, JSON.stringify({ savedAt: new Date().toISOString(), draft: JSON.parse(json) })); } catch { /* full or private */ }
    }, 2500);
    return () => clearTimeout(t);
  }, [json, dirty, offer, key]);

  // Warn before closing or reloading with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (submitted.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Save finished: an error keeps the copy; success clears it.
  useEffect(() => {
    if (wasPending.current && !pending) {
      if (error) submitted.current = false;
      else { clear(); setBaseline(json); }
    }
    wasPending.current = pending;
  }, [pending, error, clear, json]);

  // Left the page after a successful submit (the save redirects to the post).
  useEffect(() => () => { if (submitted.current) clear(); }, [clear]);

  return {
    dirty,
    offer,
    markSubmitted: () => { submitted.current = true; },
    restore: (apply: (d: Draft) => void) => { if (offer) apply(offer.draft); setOffer(null); },
    discard: () => { clear(); setOffer(null); },
  };
}
