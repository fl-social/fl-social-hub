"use client";

import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { checkTelegramAction } from "@/app/telegram-actions";

export function TelegramCheck({ label }: { label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <>
      <button type="button" disabled={pending} onClick={() => start(async () => setError((await checkTelegramAction()).error))} className="btn-primary disabled:opacity-60">
        <RefreshCw className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} /> {pending ? "Checking…" : label}
      </button>
      {error && <p role="alert" className="w-full rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
    </>
  );
}
